import { isValidSniHostname, normalizeSni } from "@/lib/vless";

export interface MarzbanSystemStats {
  version: string;
  mem_total: number;
  mem_used: number;
  cpu_cores: number;
  cpu_usage: number;
  total_user: number;
  users_active: number;
  incoming_bandwidth: number;
  outgoing_bandwidth: number;
  incoming_bandwidth_speed: number;
  outgoing_bandwidth_speed: number;
}

export type MarzbanUserStatus =
  | "active"
  | "disabled"
  | "limited"
  | "expired"
  | "on_hold";

export interface MarzbanUser {
  username: string;
  status: MarzbanUserStatus;
  used_traffic: number;
  lifetime_used_traffic?: number;
  data_limit: number | null;
  data_limit_reset_strategy: "no_reset" | "day" | "week" | "month" | "year";
  expire: number | null;
  created_at: string;
  online_at: string | null;
  note: string | null;
  links: string[];
  proxies: Record<string, Record<string, unknown>>;
  inbounds: Record<string, string[]>;
}

interface MarzbanConfig {
  baseUrl: string;
  apiKey: string;
  username: string;
  password: string;
  inboundTag: string;
  serverAddress: string;
}

function getMarzbanConfig(): MarzbanConfig {
  const baseUrl = process.env.MARZBAN_URL?.replace(/\/+$/, "");
  const apiKey = process.env.MARZBAN_API_KEY;
  const username = process.env.MARZBAN_USERNAME;
  const password = process.env.MARZBAN_PASSWORD;

  if (!baseUrl || !apiKey || !username || !password) {
    throw new Error(
      "Missing Marzban server configuration. Ensure MARZBAN_URL, MARZBAN_API_KEY, MARZBAN_USERNAME, and MARZBAN_PASSWORD are set.",
    );
  }

  return {
    baseUrl,
    apiKey,
    username,
    password,
    inboundTag: process.env.VLESS_INBOUND_TAG || "VLESS_REALITY",
    serverAddress: process.env.VLESS_SERVER_ADDRESS || "",
  };
}

// In-memory bearer token cache per serverless instance
let cachedToken: { token: string; expiresAt: number } | null = null;

async function fetchAdminToken(cfg: MarzbanConfig): Promise<string> {
  const body = new URLSearchParams({
    username: cfg.username,
    password: cfg.password,
  });

  const res = await fetch(`${cfg.baseUrl}/api/admin/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "X-API-Key": cfg.apiKey,
    },
    body: body.toString(),
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Marzban auth failed (${res.status}): ${text.slice(0, 200)}`);
  }

  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error("Marzban auth response did not include access_token.");
  }

  // Cache for 45 minutes (Marzban default token lifetime is typically 1440m)
  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + 45 * 60 * 1000,
  };
  return data.access_token;
}

async function getAdminToken(cfg: MarzbanConfig, forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedToken && cachedToken.expiresAt > Date.now()) {
    return cachedToken.token;
  }
  return fetchAdminToken(cfg);
}

async function marzbanFetch<T>(
  path: string,
  init: RequestInit = {},
  retryOn401 = true,
): Promise<T> {
  const cfg = getMarzbanConfig();
  const token = await getAdminToken(cfg, false);

  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("X-API-Key", cfg.apiKey);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${cfg.baseUrl}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });

  if (res.status === 401 && retryOn401) {
    await getAdminToken(cfg, true);
    return marzbanFetch<T>(path, init, false);
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => res.statusText);
    throw new Error(`Marzban API error (${res.status} ${path}): ${detail.slice(0, 300)}`);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

export function getPublicServerAddress(): string {
  return process.env.VLESS_SERVER_ADDRESS?.trim() || "";
}

export function getMonthlyBudgetGb(): number {
  const parsed = Number(process.env.MONTHLY_TRAFFIC_BUDGET_GB || "100");
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 100;
}

export async function getSystemStats(): Promise<MarzbanSystemStats> {
  return marzbanFetch<MarzbanSystemStats>("/api/system");
}

export async function listUsers(): Promise<MarzbanUser[]> {
  const data = await marzbanFetch<{ users: MarzbanUser[]; total: number }>(
    "/api/users?limit=100&sort=-created_at",
  );
  return data.users || [];
}

export async function getUser(username: string): Promise<MarzbanUser> {
  return marzbanFetch<MarzbanUser>(`/api/user/${encodeURIComponent(username)}`);
}

export async function createUser(input: {
  username: string;
  dataLimitBytes: number | null;
  expireUnix: number | null;
  note: string;
}): Promise<MarzbanUser> {
  const cfg = getMarzbanConfig();

  const payload = {
    username: input.username,
    proxies: {
      vless: {
        flow: "xtls-rprx-vision",
      },
    },
    inbounds: {
      vless: [cfg.inboundTag],
    },
    data_limit: input.dataLimitBytes ?? 0,
    data_limit_reset_strategy: "no_reset",
    expire: input.expireUnix ?? 0,
    status: "active",
    note: input.note,
  };

  return marzbanFetch<MarzbanUser>("/api/user", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateUserStatus(
  username: string,
  status: "active" | "disabled",
): Promise<MarzbanUser> {
  return marzbanFetch<MarzbanUser>(`/api/user/${encodeURIComponent(username)}`, {
    method: "PUT",
    body: JSON.stringify({ status }),
  });
}

export async function resetUserTraffic(username: string): Promise<MarzbanUser> {
  return marzbanFetch<MarzbanUser>(
    `/api/user/${encodeURIComponent(username)}/reset`,
    { method: "POST" },
  );
}

export async function deleteUser(username: string): Promise<void> {
  await marzbanFetch<unknown>(`/api/user/${encodeURIComponent(username)}`, {
    method: "DELETE",
  });
}

interface XrayInbound {
  tag?: string;
  protocol?: string;
  streamSettings?: {
    security?: string;
    realitySettings?: {
      serverNames?: string[];
      [key: string]: unknown;
    };
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

interface XrayCoreConfig {
  inbounds?: XrayInbound[];
  [key: string]: unknown;
}

function findRealityInbound(config: XrayCoreConfig, inboundTag: string): XrayInbound | undefined {
  if (!Array.isArray(config.inbounds)) return undefined;
  return (
    config.inbounds.find((ib) => ib.tag === inboundTag) ||
    config.inbounds.find(
      (ib) => ib.protocol === "vless" && ib.streamSettings?.security === "reality",
    )
  );
}

export async function getRealityServerNames(): Promise<string[]> {
  const cfg = getMarzbanConfig();
  const coreConfig = await marzbanFetch<XrayCoreConfig>("/api/core/config");
  const inbound = findRealityInbound(coreConfig, cfg.inboundTag);
  const names = inbound?.streamSettings?.realitySettings?.serverNames;
  return Array.isArray(names) ? names : [];
}

/**
 * Ensures the requested SNI exists in Xray's realitySettings.serverNames.
 * If it is a new custom SNI, updates Marzban's core config via PUT /api/core/config.
 */
export async function ensureRealityServerName(rawSni: string): Promise<{
  sni: string;
  addedToServer: boolean;
}> {
  const sni = normalizeSni(rawSni);
  if (!isValidSniHostname(sni)) {
    throw new Error(`Invalid SNI hostname: "${rawSni}"`);
  }

  const cfg = getMarzbanConfig();
  const coreConfig = await marzbanFetch<XrayCoreConfig>("/api/core/config");
  const inbound = findRealityInbound(coreConfig, cfg.inboundTag);

  if (!inbound?.streamSettings?.realitySettings) {
    throw new Error(`VLESS REALITY inbound "${cfg.inboundTag}" not found in Xray config.`);
  }

  const currentNames = Array.isArray(inbound.streamSettings.realitySettings.serverNames)
    ? inbound.streamSettings.realitySettings.serverNames
    : [];

  if (currentNames.includes(sni)) {
    return { sni, addedToServer: false };
  }

  inbound.streamSettings.realitySettings.serverNames = [...currentNames, sni];

  await marzbanFetch<XrayCoreConfig>("/api/core/config", {
    method: "PUT",
    body: JSON.stringify(coreConfig),
  });

  return { sni, addedToServer: true };
}
