import { NextResponse } from "next/server";
import { verifyClashToken } from "@/lib/auth";
import { getPublicServerAddress, getUser } from "@/lib/marzban";
import {
  buildClashVergeYaml,
  customizeVlessLink,
  parseDeviceNote,
} from "@/lib/vless";

export async function GET(
  request: Request,
  context: { params: Promise<{ username: string }> },
) {
  const { username } = await context.params;
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token");

  const valid = await verifyClashToken(username, token);
  if (!valid) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  try {
    const user = await getUser(username);
    if (user.status === "disabled") {
      return new NextResponse("Account disabled", { status: 403 });
    }

    const rawVless = user.links?.find((l) => l.startsWith("vless://"));
    if (!rawVless) {
      return new NextResponse("No VLESS profile available", { status: 404 });
    }

    const meta = parseDeviceNote(user.note);
    const serverAddress = getPublicServerAddress();
    const remark = meta.label ? `${user.username} (${meta.label})` : user.username;
    const shareLink = customizeVlessLink(rawVless, {
      sni: meta.sni,
      fp: meta.fp,
      serverAddress,
      remark,
    });

    const profileName = meta.label ? `${user.username}-${meta.label}` : user.username;
    const yaml = buildClashVergeYaml(shareLink, profileName);
    if (!yaml) {
      return new NextResponse("Failed to generate Clash profile", { status: 500 });
    }

    const used = Math.max(0, Math.round(user.used_traffic ?? 0));
    const total = user.data_limit && user.data_limit > 0 ? Math.round(user.data_limit) : 0;
    const expire = user.expire && user.expire > 0 ? Math.round(user.expire) : 0;
    const titleB64 = Buffer.from(remark, "utf8").toString("base64");

    return new NextResponse(yaml, {
      status: 200,
      headers: {
        "Content-Type": "text/yaml; charset=utf-8",
        "Content-Disposition": `attachment; filename="${user.username}-clash-verge.yaml"`,
        "Cache-Control": "no-store",
        "Profile-Title": `base64:${titleB64}`,
        "Profile-Update-Interval": "24",
        "Subscription-Userinfo": `upload=0; download=${used}; total=${total}; expire=${expire}`,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message.includes("(404")) {
      return new NextResponse("Not Found", { status: 404 });
    }
    return new NextResponse("Upstream error", { status: 502 });
  }
}
