import { PriorityBoard } from "../components/priority-board";
import { sampleDate } from "../lib/sample-board";

export default function Home() {
  return <PriorityBoard date={sampleDate} />;
}
