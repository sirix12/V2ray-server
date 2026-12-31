import { NextResponse } from "next/server";
import { createClashToken, requireApiAuth } from "@/lib/auth";
import {
  createUser,
  ensureRealityServerName,
  getPublicServerAddress,
} from "@/lib/marzban";
import type { DashboardUser } from "@/lib/types";
import {
  customizeVlessLink,
  encodeDeviceNote,
  isValidSniHostname,
  normalizeSni,
  TLS_FINGERPRINTS,
} from "@/lib/vless";

const USERNAME_RE = /^[a-zA-Z0-9_-]{3,32}$/;
const ALLOWED_FPS = new Set<string>(TLS_FINGERPRINTS.map((f) => f.value));

export async function POST(request: Request) {
  const unauthorized = await requireApiAuth();
  if (unauthorized) return unauthorized;

  try {
    const body = (await request.json().catch(() => ({}))) as {
      username?: unknown;
      label?: unknown;
      sni?: unknown;
      fp?: unknown;
      dataLimitGb?: unknown;
      expireDays?: unknown;
    };

    const username = typeof body.username === "string" ? body.username.trim() : "";
    if (!USERNAME_RE.test(username)) {
      return NextResponse.json(
        { error: "Username must be 3–32 characters using letters, numbers, _ or -." },
        { status: 400 },
      );
    }

    const label = typeof body.label === "string" ? body.label.trim().slice(0, 48) : "";
    const rawSni = typeof body.sni === "string" ? body.sni : "www.microsoft.com";
    const sni = normalizeSni(rawSni);
    if (!isValidSniHostname(sni)) {
      return NextResponse.json(
        { error: "Enter a valid SNI domain (e.g., www.microsoft.com or zoom.us)." },
        { status: 400 },
      );
    }

    const fp =
      typeof body.fp === "string" && ALLOWED_FPS.has(body.fp) ? body.fp : "chrome";

    let dataLimitBytes: number | null = null;
    if (body.dataLimitGb !== null && body.dataLimitGb !== undefined && body.dataLimitGb !== "") {
      const gb = Number(body.dataLimitGb);
      if (!Number.isFinite(gb) || gb < 0 || gb > 10000) {
        return NextResponse.json({ error: "Data limit must be between 0 and 10000 GB." }, { status: 400 });
      }
      dataLimitBytes = gb > 0 ? Math.round(gb * 1024 * 1024 * 1024) : null;
    }

    let expireUnix: number | null = null;
    if (body.expireDays !== null && body.expireDays !== undefined && body.expireDays !== "") {
      const days = Number(body.expireDays);
      if (!Number.isFinite(days) || days < 0 || days > 3650) {
        return NextResponse.json({ error: "Expiration must be between 0 and 3650 days." }, { status: 400 });
      }
      expireUnix = days > 0 ? Math.floor(Date.now() / 1000) + Math.round(days * 86400) : null;
    }

    // Ensure the selected SNI is registered in Xray's realitySettings.serverNames
    const sniResult = await ensureRealityServerName(sni);

    const note = encodeDeviceNote(label, sniResult.sni, fp);
    const created = await createUser({
      username,
      dataLimitBytes,
      expireUnix,
      note,
    });

    const serverAddress = getPublicServerAddress();
    const rawVless = created.links?.find((l) => l.startsWith("vless://")) ?? null;
    const remark = label ? `${created.username} (${label})` : created.username;
    const shareLink = rawVless
      ? customizeVlessLink(rawVless, {
          sni: sniResult.sni,
          fp,
          serverAddress,
          remark,
        })
      : null;

    const clashToken = shareLink ? await createClashToken(created.username) : null;

    const user: DashboardUser = {
      username: created.username,
      label,
      sni: sniResult.sni,
      fp,
      status: created.status,
      usedTraffic: created.used_traffic ?? 0,
      dataLimit: created.data_limit && created.data_limit > 0 ? created.data_limit : null,
      expire: created.expire && created.expire > 0 ? created.expire : null,
      onlineAt: created.online_at,
      createdAt: created.created_at,
      shareLink,
      clashSubPath: clashToken
        ? `/api/clash/${encodeURIComponent(created.username)}?token=${clashToken}`
        : null,
    };

    return NextResponse.json(
      { user, sniAddedToServer: sniResult.addedToServer },
      { status: 201 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create user.";
    const status = message.includes("(409") ? 409 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
