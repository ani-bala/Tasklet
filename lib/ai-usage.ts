import { createHmac } from "node:crypto";
import { isIP } from "node:net";

export const providerTimeoutMs = 48_000;
export const maxOutputTokens = 1_400;
export const maxProviderBytes = 48_000;

const dailyBudget = 20_000;
const dailyRequests = 40;
const visitorSpacingMs = 10_000;

export const aiLifetimeQuotaMigration = `
CREATE TABLE IF NOT EXISTS tasklet_ai_visitor_quota (
  visitor TEXT PRIMARY KEY NOT NULL,
  requests INTEGER NOT NULL CHECK (requests BETWEEN 1 AND 2),
  last_request INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS tasklet_ai_visitor_insert
AFTER INSERT ON tasklet_ai_quota WHEN NEW.visitor LIKE 'v2:%'
BEGIN
  INSERT INTO tasklet_ai_visitor_quota (visitor, requests, last_request) VALUES (NEW.visitor, 1, NEW.last_request)
  ON CONFLICT (visitor) DO UPDATE SET requests = requests + 1, last_request = excluded.last_request;
END;
CREATE TRIGGER IF NOT EXISTS tasklet_ai_visitor_update
AFTER UPDATE OF requests ON tasklet_ai_quota WHEN NEW.visitor LIKE 'v2:%'
BEGIN
  UPDATE tasklet_ai_visitor_quota SET requests = requests + 1, last_request = NEW.last_request WHERE visitor = NEW.visitor;
END;`;

// One SQLite write reserves budget and the visitor slot together, even across function instances.
export const aiQuotaSchema = `
CREATE TABLE IF NOT EXISTS tasklet_ai_quota (
  utc_day TEXT NOT NULL,
  visitor TEXT NOT NULL,
  neurons INTEGER NOT NULL,
  requests INTEGER NOT NULL,
  last_request INTEGER NOT NULL,
  PRIMARY KEY (utc_day, visitor)
);
CREATE TRIGGER IF NOT EXISTS tasklet_ai_quota_expire
AFTER INSERT ON tasklet_ai_quota
BEGIN
  DELETE FROM tasklet_ai_quota WHERE utc_day < NEW.utc_day;
END;
${aiLifetimeQuotaMigration}`;

const reserveSql = `
INSERT INTO tasklet_ai_quota (utc_day, visitor, neurons, requests, last_request)
SELECT ?1, ?2, ?3, 1, ?4
WHERE (
  SELECT COALESCE(SUM(neurons), 0) + ?3 <= ?5 AND COALESCE(SUM(requests), 0) < ?6
  FROM tasklet_ai_quota WHERE utc_day = ?1
)
AND NOT EXISTS (
  SELECT 1 FROM tasklet_ai_visitor_quota WHERE visitor = ?2 AND (requests >= 2 OR last_request > ?4 - ?7)
)
AND (SELECT COUNT(*) FROM sqlite_schema WHERE type = 'trigger' AND name IN ('tasklet_ai_visitor_insert', 'tasklet_ai_visitor_update')) = 2
ON CONFLICT (utc_day, visitor) DO UPDATE SET
  neurons = neurons + excluded.neurons,
  requests = requests + 1,
  last_request = excluded.last_request
RETURNING requests`;

// Only read this after a rejected reservation. Never grant access from the diagnostic read.
const limitReasonSql = `
SELECT CASE
  WHEN (SELECT requests FROM tasklet_ai_visitor_quota WHERE visitor = ?2) >= 2 THEN 'visitor'
  WHEN COALESCE(SUM(neurons), 0) + ?3 > ?5 OR COALESCE(SUM(requests), 0) >= ?6 THEN 'daily'
  WHEN (SELECT last_request FROM tasklet_ai_visitor_quota WHERE visitor = ?2) > ?4 - ?7 THEN 'burst'
  ELSE 'limited'
END AS reason
FROM tasklet_ai_quota WHERE utc_day = ?1`;

function serverConfig() {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: inferenceToken,
    TASKLET_AI_D1_DATABASE_ID: database, TASKLET_AI_D1_TOKEN: token,
    TASKLET_PUBLIC_ORIGIN: origin } = process.env;
  if (process.env.VERCEL_ENV !== "production" || process.env.VERCEL !== "1" ||
    process.env.TASKLET_PUBLIC_AI !== "enabled" || !account || !/^[a-f0-9]{32}$/i.test(account) || !inferenceToken ||
    !database || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(database) ||
    !token || token === inferenceToken || !origin || !/^https:\/\/[a-z0-9.-]+$/i.test(origin)) return;
  return { account, database, token, origin };
}

export function publicAiEnabled() {
  return Boolean(serverConfig());
}

export function aiAccess(request: Request) {
  const host = request.headers.get("host") ?? "";
  const origin = request.headers.get("origin");
  if (process.env.NODE_ENV === "development") {
    return /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) && origin === `http://${host}` ? "local" : undefined;
  }
  const config = serverConfig();
  if (process.env.NODE_ENV === "production" && config && origin === config.origin && `https://${host}` === config.origin) {
    return "public";
  }
}

export function reservationParameters(ip: string, secret: string, requestBytes: number, time: Date) {
  const day = time.toISOString().slice(0, 10);
  const canonicalIp = isIP(ip) === 6 ? new URL(`http://[${ip}]`).hostname : ip;
  const visitor = "v2:" + createHmac("sha256", secret).update(`lifetime:${canonicalIp}`).digest("hex");
  // Price conservatively: one input token per serialized byte plus allowance for provider framing.
  const neurons = Math.ceil(((requestBytes + 1_024) * 26_668 + maxOutputTokens * 204_805) / 1_000_000);
  return [day, visitor, neurons, time.getTime(), dailyBudget, dailyRequests, visitorSpacingMs];
}

export async function reservePublicAi(request: Request, requestBytes: number) {
  const config = serverConfig();
  const ip = request.headers.get("x-vercel-forwarded-for")?.trim().toLowerCase();
  if (!config || !ip || !isIP(ip)) return "unavailable";
  try {
    const signal = AbortSignal.timeout(3_000);
    const params = reservationParameters(ip, config.token, requestBytes, new Date());
    const url = `https://api.cloudflare.com/client/v4/accounts/${config.account}/d1/database/${config.database}/query`;
    const query = async (sql: string) => {
      const response = await fetch(url, {
        method: "POST", redirect: "error", cache: "no-store", signal,
        headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ sql, params }),
      });
      if (!response.ok) return;
      const { success, result } = await response.json();
      if (success === true && result?.[0]?.success === true && Array.isArray(result[0].results)) return result[0].results;
    };
    const rows = await query(reserveSql);
    if (!rows) return "unavailable";
    if (rows.length) {
      return rows.length === 1 && Number.isSafeInteger(rows[0]?.requests) && rows[0].requests > 0 ? "allowed" : "unavailable";
    }
    const reason: unknown = await query(limitReasonSql).then((result) => result?.[0]?.reason).catch(() => undefined);
    return reason === "daily" || reason === "visitor" || reason === "burst" ? reason : "limited";
  } catch {
    return "unavailable";
  }
}
