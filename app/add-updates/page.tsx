import type { Metadata } from "next";
import { AddUpdateForm } from "../../components/add-update-form";

export const metadata: Metadata = { title: "Add updates · Tasklet" };

export default function AddUpdatesPage() {
  return <AddUpdateForm />;
}
