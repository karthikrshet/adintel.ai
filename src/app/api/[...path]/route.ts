import { handle } from "@/server/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Reading 90 days of a large account takes a while. */
export const maxDuration = 60;

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
