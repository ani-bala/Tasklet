import { PriorityBoard } from "../components/priority-board";
import { sampleDate, sampleSources, sampleTasks } from "../lib/sample-board";

export default function Home() {
  return <PriorityBoard date={sampleDate} sources={sampleSources} initialTasks={sampleTasks} />;
}
