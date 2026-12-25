import type { Metadata } from "next";
import { Demo } from "@/ui/workspace";

export const metadata: Metadata = { title: "Demo" };
export default function Page() {
  return <Demo />;
}
