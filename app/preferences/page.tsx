import type { Metadata } from "next";
import { PriorityBoard } from "../../components/priority-board";
import { sampleDate } from "../../lib/sample-board";

export const metadata: Metadata = { title: "Edit preferences · Tasklet" };

export default function PreferencesPage() {
  return <PriorityBoard date={sampleDate} view="preferences" />;
}
