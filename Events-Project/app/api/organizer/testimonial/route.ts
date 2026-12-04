import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { getAuthenticatedUser } from "@/lib/adminAuth";
import { checkOrigin, readCommunityBody } from "@/lib/community/http";
import { TestimonialError, deleteMyTestimonial, getMyTestimonial, saveMyTestimonial } from "@/lib/services/testimonials";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

function fail(error: unknown) {
  if (error instanceof TestimonialError) return NextResponse.json({ message: error.message }, { status: error.status, headers });
  if (error instanceof ZodError) return NextResponse.json({ message: error.issues[0]?.message || "Confira os campos informados." }, { status: 400, headers });
  if (error instanceof Error && "status" in error && typeof error.status === "number" && error.status < 500) return NextResponse.json({ message: error.message }, { status: error.status, headers });
  return NextResponse.json({ message: "Não foi possível concluir. Tente novamente." }, { status: 500, headers });
}

async function requireUser(request: NextRequest) {
  // Testimonials speak for the organizer: an impersonating admin cannot write or remove them.
  const user = await getAuthenticatedUser(request, { allowImpersonation: false });
  if (!user) throw new TestimonialError("Entre na sua conta para continuar.", 401);
  return user;
}

export async function GET(request: NextRequest) {
  try { return NextResponse.json(await getMyTestimonial((await requireUser(request)).id), { headers }); } catch (error) { return fail(error); }
}

export async function PUT(request: NextRequest) {
  try {
    checkOrigin(request);
    const user = await requireUser(request);
    return NextResponse.json({ testimonial: await saveMyTestimonial(user.id, await readCommunityBody(request)) }, { headers });
  } catch (error) { return fail(error); }
}

export async function DELETE(request: NextRequest) {
  try {
    checkOrigin(request);
    await deleteMyTestimonial((await requireUser(request)).id);
    return NextResponse.json({ success: true }, { headers });
  } catch (error) { return fail(error); }
}
