import type { Metadata } from "next";
import { PriorityBoard } from "../../components/priority-board";
import { sampleDate } from "../../lib/sample-board";

export const metadata: Metadata = { title: "Guided demo · Tasklet" };

export default function DemoPage() {
  return <PriorityBoard date={sampleDate} view="demo" />;
}
