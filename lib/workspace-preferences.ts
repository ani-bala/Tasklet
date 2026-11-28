import { z } from "zod";

export const preferenceFields = [
  { key: "name", label: "What should I call you?", placeholder: "Maya", maxLength: 40 },
  { key: "role", label: "What's your role?", placeholder: "General manager", maxLength: 100 },
  { key: "teams", label: "Which teams do you work with?", placeholder: "Sales and Operations", maxLength: 150 },
  { key: "focus", label: "What's your main focus right now?", placeholder: "Improving customer retention", maxLength: 200 },
  { key: "decisions", label: "What kinds of decisions typically need your involvement?", placeholder: "Budgets and customer escalations", maxLength: 200 },
  { key: "goal", label: "Do you have a business goal?", placeholder: "Increase sales and improve customer satisfaction", maxLength: 200 },
] as const;

export const preferencesSchema = z.strictObject({
  name: z.string().trim().min(1).max(40),
  role: z.string().trim().max(100).optional(),
  teams: z.string().trim().max(150).optional(),
  focus: z.string().trim().max(200).optional(),
  decisions: z.string().trim().max(200).optional(),
  goal: z.string().trim().max(200).optional(),
});

export type WorkspacePreferences = z.infer<typeof preferencesSchema>;
