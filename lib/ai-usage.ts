import { createHmac } from "node:crypto";
import { isIP } from "node:net";

export const providerTimeoutMs = 35_000;
export const maxOutputTokens = 1_400;
export const maxProviderBytes = 48_000;

const dailyBudget = 8_000;
const dailyRequests = 40;
const visitorDailyRequests = 8;
const expandedVisitorQuotaDay = "2026-11-29";
const visitorSpacingMs = 10_000;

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
END;`;

const reserveSql = `
INSERT INTO tasklet_ai_quota (utc_day, visitor, neurons, requests, last_request)
SELECT ?1, ?2, ?3, 1, ?4
WHERE (
  SELECT COALESCE(SUM(neurons), 0) + ?3 <= ?5 AND COALESCE(SUM(requests), 0) < ?6
  FROM tasklet_ai_quota WHERE utc_day = ?1
)
ON CONFLICT (utc_day, visitor) DO UPDATE SET
  neurons = neurons + excluded.neurons,
  requests = requests + 1,
  last_request = excluded.last_request
WHERE requests < ?7 AND last_request <= ?4 - ?8
RETURNING requests`;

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
  const visitor = createHmac("sha256", secret).update(`${day}:${ip}`).digest("hex");
  // Price conservatively: one input token per serialized byte plus allowance for provider framing.
  const neurons = Math.ceil(((requestBytes + 1_024) * 26_668 + maxOutputTokens * 204_805) / 1_000_000);
  const visitorLimit = day === expandedVisitorQuotaDay ? visitorDailyRequests + 5 : visitorDailyRequests;
  return [day, visitor, neurons, time.getTime(), dailyBudget, dailyRequests, visitorLimit, visitorSpacingMs];
}

export async function reservePublicAi(request: Request, requestBytes: number): Promise<"allowed" | "limited" | "unavailable"> {
  const config = serverConfig();
  const ip = request.headers.get("x-vercel-forwarded-for")?.trim().toLowerCase();
  if (!config || !ip || !isIP(ip)) return "unavailable";
  try {
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${config.account}/d1/database/${config.database}/query`, {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(3_000),
      headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ sql: reserveSql, params: reservationParameters(ip, config.token, requestBytes, new Date()) }),
    });
    if (!response.ok) return "unavailable";
    const { success, result } = await response.json();
    const rows = result?.[0]?.results;
    if (success !== true || result?.[0]?.success !== true || !Array.isArray(rows)) return "unavailable";
    if (!rows.length) return "limited";
    return rows.length === 1 && Number.isSafeInteger(rows[0]?.requests) && rows[0].requests > 0 ? "allowed" : "unavailable";
  } catch {
    return "unavailable";
  }
}
