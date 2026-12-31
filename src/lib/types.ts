import type { MarzbanUserStatus } from "@/lib/marzban";

export interface DashboardUser {
  username: string;
  label: string;
  sni: string | null;
  fp: string | null;
  status: MarzbanUserStatus;
  usedTraffic: number;
  dataLimit: number | null;
  expire: number | null;
  onlineAt: string | null;
  createdAt: string;
  shareLink: string | null;
  clashSubPath: string | null;
}

export interface DashboardSystem {
  version: string;
  memTotal: number;
  memUsed: number;
  cpuCores: number;
  cpuUsage: number;
  totalUsers: number;
  activeUsers: number;
  incomingBandwidth: number;
  outgoingBandwidth: number;
}

export interface DashboardPayload {
  system: DashboardSystem;
  users: DashboardUser[];
  serverNames: string[];
  monthlyBudgetGb: number;
  totalUsedBytes: number;
}
