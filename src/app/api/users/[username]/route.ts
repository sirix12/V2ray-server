import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { deleteUser, updateUserStatus } from "@/lib/marzban";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ username: string }> },
) {
  const unauthorized = await requireApiAuth();
  if (unauthorized) return unauthorized;

  try {
    const { username } = await context.params;
    const body = (await request.json().catch(() => ({}))) as { status?: unknown };
    if (body.status !== "active" && body.status !== "disabled") {
      return NextResponse.json(
        { error: "Status must be 'active' or 'disabled'." },
        { status: 400 },
      );
    }

    const updated = await updateUserStatus(username, body.status);
    return NextResponse.json({ status: updated.status });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update user.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ username: string }> },
) {
  const unauthorized = await requireApiAuth();
  if (unauthorized) return unauthorized;

  try {
    const { username } = await context.params;
    await deleteUser(username);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete user.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
