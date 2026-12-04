import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedAdminId } from "@/lib/adminAuth";
import { checkOrigin, communityError, readCommunityBody } from "@/lib/community/http";
import { listTestimonialsForAdmin, reviewTestimonial, type TestimonialStatusValue } from "@/lib/services/testimonials";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const statuses: TestimonialStatusValue[] = ["PENDING", "APPROVED", "REJECTED"];

export async function GET(request: NextRequest) {
  try {
    if (!(await getAuthenticatedAdminId(request))) return NextResponse.json({ message: "Acesso restrito ao administrador." }, { status: 403, headers });
    const asked = request.nextUrl.searchParams.get("status");
    const status = statuses.find((item) => item === asked);
    return NextResponse.json({ items: await listTestimonialsForAdmin(status) }, { headers });
  } catch (error) { return communityError(error); }
}

export async function PATCH(request: NextRequest) {
  try {
    checkOrigin(request);
    const adminId = await getAuthenticatedAdminId(request);
    if (!adminId) return NextResponse.json({ message: "Acesso restrito ao administrador." }, { status: 403, headers });
    const changed = await reviewTestimonial(adminId, await readCommunityBody(request));
    return NextResponse.json({ changed }, { status: changed ? 200 : 404, headers });
  } catch (error) { return communityError(error); }
}
