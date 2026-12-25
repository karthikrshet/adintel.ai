import type { Metadata } from "next";
import { Server } from "@/ui/workspace";

export const metadata: Metadata = { title: "Workspace" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Server id={(await params).id} />;
}
