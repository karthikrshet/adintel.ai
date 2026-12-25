import type { Metadata } from "next";
import { Login } from "@/ui/entry";

export const metadata: Metadata = { title: "Log in", referrer: "no-referrer" };
export default function Page() {
  return <Login />;
}
