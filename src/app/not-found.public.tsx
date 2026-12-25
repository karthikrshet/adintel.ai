import Link from "next/link";
import { Logo } from "@/ui/parts";

export default function NotFound() {
  return (
    <main className="narrow">
      <p><Link href="/" className="home" aria-label="AdIntel, start page"><Logo /></Link></p>
      <h1>There is nothing at this address</h1>
      <p><Link href="/demo">Open the demo</Link></p>
    </main>
  );
}
