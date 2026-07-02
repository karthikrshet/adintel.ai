import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { MetaSyncService } from "@/services/meta-sync.service";

async function exchangeCodeForToken(code: string, redirectUri: string): Promise<string> {
  const url = new URL("https://graph.facebook.com/v21.0/oauth/access_token");
  url.searchParams.set("client_id", process.env.META_APP_ID ?? "");
  url.searchParams.set("client_secret", process.env.META_APP_SECRET ?? "");
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("code", code);

  const res = await fetch(url.toString());
  if (!res.ok) {
    throw new Error(`Meta token exchange failed: ${res.status} ${await res.text()}`);
  }
  const json = await res.json();
  return json.access_token as string;
}

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  const url = new URL(req.url);
  const isDemo = url.searchParams.get("demo") === "1";
  const code = url.searchParams.get("code");
  const errorParam = url.searchParams.get("error_description") ?? url.searchParams.get("error");

  const destination = new URL("/integrations/meta", url.origin);

  if (errorParam) {
    destination.searchParams.set("error", errorParam);
    return NextResponse.redirect(destination);
  }

  try {
    let token: string;
    if (isDemo || !process.env.META_APP_ID) {
      token = "demo-access-token";
    } else {
      if (!code) throw new Error("Meta did not return an authorization code.");
      const redirectUri = `${url.origin}/api/integrations/meta/oauth/callback`;
      token = await exchangeCodeForToken(code, redirectUri);
    }

    await MetaSyncService.connect(session.user.organizationId, session.user.id, token);
    destination.searchParams.set("connected", "1");
  } catch (err) {
    destination.searchParams.set("error", err instanceof Error ? err.message : "Connection failed");
  }

  return NextResponse.redirect(destination);
}
