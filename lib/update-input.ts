import { z } from "zod";

export const sourceTypes = {
  scheduled: "Scheduled meeting",
  recurring: "Recurring meeting series",
  sync: "Quick sync",
  chat: "Chat messages",
  email: "Email",
  other: "Other notes",
} as const;

export const updateInputSchema = z.strictObject({
  type: z.enum(["scheduled", "recurring", "sync", "chat", "email", "other"]),
  date: z.iso.date(),
  name: z.string().trim().max(120),
  team: z.string().trim().max(120),
  project: z.string().trim().max(120),
  targetDeadline: z.union([z.iso.date(), z.literal("")]),
  notes: z.string().trim().min(1, "Paste a note or conversation to continue.").max(12_000),
}).refine(({ type, name }) => type !== "recurring" || Boolean(name), {
  path: ["name"],
  message: "Enter a name so Tasklet can tell this meeting series apart.",
});

export type UpdateInput = z.infer<typeof updateInputSchema>;

export function localCalendarDate(time: Date) {
  return [
    time.getFullYear(),
    String(time.getMonth() + 1).padStart(2, "0"),
    String(time.getDate()).padStart(2, "0"),
  ].join("-");
}
