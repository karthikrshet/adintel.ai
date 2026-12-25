import type { Metadata, Viewport } from "next";
import "@fontsource-variable/bricolage-grotesque/index.css";
import "@fontsource-variable/instrument-sans/index.css";
import "./globals.css";

const title = "AdIntel: your ads got worse. Which link broke?";
const description = "Finds out why your ads got more expensive: the price, the ad, the page or the basket. Works with exports from Meta, Google, TikTok and Taboola, in your browser.";
const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: title, template: "%s · AdIntel" },
  description,
  openGraph: { title, description, type: "website", images: [`${site}/preview.png`] },
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: dark)", color: "#0f181b" }, { color: "#e9edee" }] };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
