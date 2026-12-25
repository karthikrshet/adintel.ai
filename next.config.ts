import type { NextConfig } from "next";

/**
 * With STATIC_DEMO=1, only the pages that end in `.public.tsx` are built: the start page and the demo.
 * They need no server, so GitHub Pages can show them.
 */
const demo = process.env.STATIC_DEMO === "1";
const dev = process.env.NODE_ENV === "development";

const policy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  `connect-src 'self'${dev ? " ws:" : ""}`,
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const config: NextConfig = {
  pageExtensions: demo ? ["public.tsx"] : ["public.tsx", "tsx", "ts"],
  poweredByHeader: false,
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  outputFileTracingIncludes: { "/api/[...path]": ["./drizzle/**/*"] },
  ...(demo
    ? { output: "export", basePath: process.env.BASE_PATH ?? "", trailingSlash: true }
    : {
        ...(process.env.STANDALONE === "1" && { output: "standalone" }),
        headers: async () => [
          {
            source: "/(.*)",
            headers: [
              { key: "Content-Security-Policy", value: policy },
              { key: "X-Content-Type-Options", value: "nosniff" },
              { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
              { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
              { key: "Strict-Transport-Security", value: "max-age=31536000" },
            ],
          },
        ],
      }),
};
export default config;
