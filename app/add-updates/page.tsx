import type { Metadata } from "next";
import { AddUpdateForm } from "../../components/add-update-form";
import { publicAiEnabled } from "../../lib/ai-usage";

export const metadata: Metadata = { title: "Add updates · Tasklet" };

export default function AddUpdatesPage() {
  return <AddUpdateForm liveEnabled={process.env.NODE_ENV === "development" || publicAiEnabled()} />;
}
