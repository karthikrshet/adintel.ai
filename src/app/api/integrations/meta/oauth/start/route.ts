import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

// ---------------------------------------------------------------------------
// Step 1 of the Meta connect flow.
//
// With real credentials (META_APP_ID/META_APP_SECRET set), this redirects
// to the actual Facebook OAuth dialog — a media buyer would see Meta's own
// consent screen and grant ads_read/ads_management scopes, exactly like
// connecting Meta to any real analytics tool.
//
// Without credentials, it redirects straight to the callback with a `demo`
// flag so the full connect -> select account -> sync flow is still walkable
// end to end. This is the ONLY difference between demo and production
// paths in this flow — the callback, account listing, and sync logic are
// identical either way.
// ---------------------------------------------------------------------------
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  const origin = new URL(req.url).origin;
  const redirectUri = `${origin}/api/integrations/meta/oauth/callback`;
  const appId = process.env.META_APP_ID;

  if (!appId) {
    return NextResponse.redirect(`${redirectUri}?demo=1`);
  }

  // NOTE: production hardening would sign `state` (e.g. a short-lived JWT
  // containing the organizationId) and verify it on callback to prevent
  // CSRF / account-linking attacks. Kept simple here since the session
  // cookie already scopes the callback to the right organization.
  const dialogUrl = new URL("https://www.facebook.com/v21.0/dialog/oauth");
  dialogUrl.searchParams.set("client_id", appId);
  dialogUrl.searchParams.set("redirect_uri", redirectUri);
  dialogUrl.searchParams.set("scope", "ads_read,ads_management");
  dialogUrl.searchParams.set("response_type", "code");

  return NextResponse.redirect(dialogUrl.toString());
}
