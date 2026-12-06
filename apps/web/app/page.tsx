import { redirect } from "next/navigation";

// The public landing page replaces this in the next step; the app home is /dashboard.
export default function Root() {
  redirect("/dashboard");
}
