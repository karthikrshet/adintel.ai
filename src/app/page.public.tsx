import { Landing } from "@/ui/landing";

export default function Page() {
  return <Landing server={process.env.STATIC_DEMO !== "1"} />;
}
