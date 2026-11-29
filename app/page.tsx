import { redirect } from "next/navigation";
import { PriorityBoard } from "../components/priority-board";
import { sampleDate } from "../lib/sample-board";

export default async function Home({ searchParams }: { searchParams: Promise<{ start?: string }> }) {
  const { start } = await searchParams;
  if (start === "demo") redirect("/demo");
  return <PriorityBoard date={sampleDate} initialAction={start === "workspace" ? start : undefined} />;
}
