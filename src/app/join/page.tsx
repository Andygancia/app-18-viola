import { redirect } from "next/navigation";

// Old QR codes pointed here: there is no self-registration anymore.
export default function JoinPage() {
  redirect("/login");
}
