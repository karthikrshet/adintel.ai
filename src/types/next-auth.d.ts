import type { Role } from "@prisma/client";
import "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: Role;
      organizationId: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
    };
  }
}
