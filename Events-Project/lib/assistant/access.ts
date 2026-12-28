import type { NextRequest } from "next/server";
import { getAuthenticatedUser } from "@/lib/adminAuth";
import { CommunityError } from "@/lib/community/common";
import { checkOrigin } from "@/lib/community/http";
import prisma from "@/lib/prisma";
import type { AuthenticatedUser } from "@/lib/services/authContext";
import { assistantEnabled, logDenied } from "./chat";

/** The door of every assistant route: same origin, a real admin (never one viewing another account) and the switch on. */
export async function requireAssistantAdmin(request: NextRequest): Promise<AuthenticatedUser> {
  checkOrigin(request);
  const user = await getAuthenticatedUser(request, { allowImpersonation: false });
  if (user?.role !== "ADMIN") {
    if (user && assistantEnabled()) await logDenied(prisma, user.id);
    throw new CommunityError(403, "Acesso restrito ao administrador.");
  }
  if (!assistantEnabled()) throw new CommunityError(404, "A assistente está desligada.");
  return user;
}
