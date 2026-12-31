import { NextResponse } from "next/server";
import { createClashToken, requireApiAuth } from "@/lib/auth";
import {
  getMonthlyBudgetGb,
  getPublicServerAddress,
  getRealityServerNames,
  getSystemStats,
  listUsers,
  type MarzbanUser,
} from "@/lib/marzban";
import type { DashboardPayload, DashboardUser } from "@/lib/types";
import { customizeVlessLink, parseDeviceNote } from "@/lib/vless";

async function toDashboardUser(
  user: MarzbanUser,
  serverAddress: string,
): Promise<DashboardUser> {
  const meta = parseDeviceNote(user.note);
  const rawVless = user.links?.find((l) => l.startsWith("vless://")) ?? null;
  const remark = meta.label ? `${user.username} (${meta.label})` : user.username;
  const clashToken = rawVless ? await createClashToken(user.username) : null;

  return {
    username: user.username,
    label: meta.label,
    sni: meta.sni,
    fp: meta.fp,
    status: user.status,
    usedTraffic: user.used_traffic ?? 0,
    dataLimit: user.data_limit && user.data_limit > 0 ? user.data_limit : null,
    expire: user.expire && user.expire > 0 ? user.expire : null,
    onlineAt: user.online_at,
    createdAt: user.created_at,
    shareLink: rawVless
      ? customizeVlessLink(rawVless, {
          sni: meta.sni,
          fp: meta.fp,
          serverAddress,
          remark,
        })
      : null,
    clashSubPath: clashToken
      ? `/api/clash/${encodeURIComponent(user.username)}?token=${clashToken}`
      : null,
  };
}

export async function GET() {
  const unauthorized = await requireApiAuth();
  if (unauthorized) return unauthorized;

  try {
    const [system, rawUsers, serverNames] = await Promise.all([
      getSystemStats(),
      listUsers(),
      getRealityServerNames().catch(() => [] as string[]),
    ]);

    const serverAddress = getPublicServerAddress();
    const users = await Promise.all(
      rawUsers.map((u) => toDashboardUser(u, serverAddress)),
    );
    const totalUsedBytes = users.reduce((sum, u) => sum + (u.usedTraffic || 0), 0);

    const payload: DashboardPayload = {
      system: {
        version: system.version,
        memTotal: system.mem_total,
        memUsed: system.mem_used,
        cpuCores: system.cpu_cores,
        cpuUsage: system.cpu_usage,
        totalUsers: system.total_user,
        activeUsers: system.users_active,
        incomingBandwidth: system.incoming_bandwidth,
        outgoingBandwidth: system.outgoing_bandwidth,
      },
      users,
      serverNames,
      monthlyBudgetGb: getMonthlyBudgetGb(),
      totalUsedBytes,
    };

    return NextResponse.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to reach Marzban server.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
