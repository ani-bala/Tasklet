import { PriorityBoard } from "../components/priority-board";
import { sampleDate } from "../lib/sample-board";

export default async function Home({ searchParams }: { searchParams: Promise<{ start?: string }> }) {
  const { start } = await searchParams;
  return <PriorityBoard date={sampleDate} initialAction={start === "workspace" || start === "demo" ? start : undefined} />;
}
