import { redirect } from "next/navigation";

// Videos now live inside each student's report.
export default function VideosMoved() {
  redirect("/workspace/reports");
}
