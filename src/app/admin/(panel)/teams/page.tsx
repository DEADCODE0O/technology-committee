import { redirect } from "next/navigation";

export default function RetiredRouteRedirect() {
  redirect("/admin/activities");
}
