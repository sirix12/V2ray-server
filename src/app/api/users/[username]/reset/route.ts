import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { resetUserTraffic } from "@/lib/marzban";

export async function POST(
  _request: Request,
  context: { params: Promise<{ username: string }> },
) {
  const unauthorized = await requireApiAuth();
  if (unauthorized) return unauthorized;

  try {
    const { username } = await context.params;
    const updated = await resetUserTraffic(username);
    return NextResponse.json({ usedTraffic: updated.used_traffic ?? 0 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to reset traffic.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
