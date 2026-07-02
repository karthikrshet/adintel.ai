export { default } from "next-auth/middleware";

// Edge-level auth guard as defense-in-depth alongside the server-side
// redirect in `(app)/layout.tsx` and the per-route `requireSession()` check
// on every API handler. Keeps unauthenticated requests from ever reaching
// a page component's data-fetching logic.
export const config = {
  matcher: [
    "/dashboard/:path*",
    "/campaigns/:path*",
    "/creative-lab/:path*",
    "/copilot/:path*",
    "/reports/:path*",
    "/budget-agent/:path*",
    "/integrations/:path*",
    "/settings/:path*",
  ],
};
