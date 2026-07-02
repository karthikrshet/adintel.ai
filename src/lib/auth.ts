import { PrismaAdapter } from "@next-auth/prisma-adapter";
import type { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import { db } from "@/lib/db";

// First-login bootstrap: every new user gets their own Organization so the
// product works immediately without an invite flow. Real invite-to-existing
// -org flow would check a pending invite row here before creating a new org.
async function ensureOrganizationForUser(userId: string, email: string) {
  const existing = await db.user.findUnique({ where: { id: userId } });
  if (existing?.organizationId) return existing.organizationId;

  const orgName = email.split("@")[0] ?? "My Organization";
  const org = await db.organization.create({
    data: {
      name: `${orgName}'s Workspace`,
      slug: `${orgName}-${Math.random().toString(36).slice(2, 8)}`.toLowerCase(),
    },
  });

  await db.user.update({
    where: { id: userId },
    data: { organizationId: org.id, role: "OWNER" },
  });

  return org.id;
}

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(db),
  session: { strategy: "jwt" },
  pages: {
    signIn: "/login",
  },
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      authorization: {
        params: { prompt: "consent", access_type: "offline", response_type: "code" },
      },
    }),
  ],
  callbacks: {
    async signIn() {
      return true;
    },
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
      }
      return token;
    },
    async session({ session, token }) {
      if (token.id) {
        const dbUser = await db.user.findUnique({
          where: { id: token.id as string },
          select: { role: true, organizationId: true },
        });
        if (session.user) {
          session.user.id = token.id as string;
          session.user.role = dbUser?.role ?? "MEMBER";
          session.user.organizationId = dbUser?.organizationId ?? "";
        }
      }
      return session;
    },
  },
  events: {
    async createUser({ user }) {
      if (user.id && user.email) {
        await ensureOrganizationForUser(user.id, user.email);
      }
    },
  },
};
