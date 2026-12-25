import type { Metadata } from "next";
import { ProblemPage } from "@/ui/entry";

export const metadata: Metadata = { title: "Problem" };
export default function Page() {
  return <ProblemPage />;
}
