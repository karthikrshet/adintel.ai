import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import type { Permission } from "@/lib/rbac";
import { can } from "@/lib/rbac";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/**
 * Shared guard for API route handlers: resolves the authenticated session,
 * enforces a per-user rate limit, and (optionally) a permission check.
 * Throws ApiError so route handlers can catch a single error type and map
 * it to a response — see `withErrorHandling`.
 *
 * `rateLimitKey` MUST be unique per route (e.g. "campaigns.import",
 * "insights.analyze"). Multiple routes commonly share the same `permission`
 * (several use "campaign:write"), and a rate limiter keyed only on
 * `userId:permission` would let unrelated endpoints share — and stomp on —
 * the same quota bucket. Keying on the route name instead of the
 * permission keeps each endpoint's budget independent.
 */
export async function requireSession(opts?: {
  permission?: Permission;
  rateLimitKey?: string;
  rateLimit?: { limit: number; windowMs: number };
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    throw new ApiError(401, "Not authenticated");
  }

  const bucket = opts?.rateLimitKey ?? opts?.permission ?? "default";
  const rl = checkRateLimit(`${session.user.id}:${bucket}`, opts?.rateLimit);
  if (!rl.success) {
    throw new ApiError(429, "Rate limit exceeded. Try again shortly.");
  }

  if (opts?.permission && !can(session.user.role, opts.permission)) {
    throw new ApiError(403, `You don't have permission to perform this action (${opts.permission}).`);
  }

  return session;
}

export function withErrorHandling(handler: () => Promise<NextResponse>) {
  return handler().catch((err) => {
    if (err instanceof ApiError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[api] Unhandled error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  });
}
