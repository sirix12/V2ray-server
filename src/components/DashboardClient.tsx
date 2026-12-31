"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Cpu,
  HardDrive,
  LogOut,
  Plus,
  Power,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Shield,
  Trash2,
  Users,
} from "lucide-react";
import { CreateUserDialog } from "@/components/CreateUserDialog";
import { QrShareDialog } from "@/components/QrShareDialog";
import {
  formatBytes,
  formatExpiry,
  formatLastSeen,
  isRecentlyOnline,
} from "@/lib/format";
import type { DashboardPayload, DashboardUser } from "@/lib/types";

type StatusFilter = "all" | "online" | "active" | "disabled";

const STATUS_BADGE: Record<DashboardUser["status"], string> = {
  active: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  disabled: "border-zinc-500/30 bg-zinc-500/10 text-zinc-300",
  limited: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  expired: "border-red-500/30 bg-red-500/10 text-red-300",
  on_hold: "border-sky-500/30 bg-sky-500/10 text-sky-300",
};

export function DashboardClient() {
  const router = useRouter();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [busyUsers, setBusyUsers] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedQrUser, setSelectedQrUser] = useState<DashboardUser | null>(null);
  const [sniAddedNotice, setSniAddedNotice] = useState(false);

  const fetchDashboard = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      setError(null);
      try {
        const res = await fetch("/api/dashboard", { cache: "no-store" });
        if (res.status === 401) {
          router.refresh();
          return;
        }
        const json = (await res.json().catch(() => ({}))) as DashboardPayload & {
          error?: string;
        };
        if (!res.ok) {
          setError(json.error || "Failed to load server data.");
        } else {
          setData(json);
        }
      } catch {
        setError("Unable to reach admin API. Check your connection and retry.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [router],
  );

  useEffect(() => {
    fetchDashboard(false);
  }, [fetchDashboard]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.refresh();
  }

  async function handleResetTraffic(username: string) {
    setBusyUsers((prev) => ({ ...prev, [username]: "reset" }));
    setError(null);
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(username)}/reset`, {
        method: "POST",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error || `Failed to reset traffic for ${username}.`);
      } else {
        await fetchDashboard(false);
      }
    } catch {
      setError(`Network error resetting traffic for ${username}.`);
    } finally {
      setBusyUsers((prev) => {
        const next = { ...prev };
        delete next[username];
        return next;
      });
    }
  }

  async function handleToggleStatus(user: DashboardUser) {
    const nextStatus = user.status === "disabled" ? "active" : "disabled";
    setBusyUsers((prev) => ({ ...prev, [user.username]: "toggle" }));
    setError(null);
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(user.username)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error || `Failed to update ${user.username}.`);
      } else {
        await fetchDashboard(false);
      }
    } catch {
      setError(`Network error updating ${user.username}.`);
    } finally {
      setBusyUsers((prev) => {
        const next = { ...prev };
        delete next[user.username];
        return next;
      });
    }
  }

  async function handleDelete(username: string) {
    setBusyUsers((prev) => ({ ...prev, [username]: "delete" }));
    setError(null);
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(username)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error || `Failed to delete ${username}.`);
      } else {
        setConfirmDelete(null);
        await fetchDashboard(false);
      }
    } catch {
      setError(`Network error deleting ${username}.`);
    } finally {
      setBusyUsers((prev) => {
        const next = { ...prev };
        delete next[username];
        return next;
      });
    }
  }

  const onlineCount = useMemo(
    () => (data?.users ?? []).filter((u) => isRecentlyOnline(u.onlineAt)).length,
    [data?.users],
  );

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.users ?? []).filter((u) => {
      if (statusFilter === "online" && !isRecentlyOnline(u.onlineAt)) return false;
      if (statusFilter === "active" && u.status !== "active") return false;
      if (statusFilter === "disabled" && u.status !== "disabled") return false;

      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        u.label.toLowerCase().includes(q) ||
        (u.sni && u.sni.toLowerCase().includes(q))
      );
    });
  }, [data?.users, query, statusFilter]);

  const budgetBytes = (data?.monthlyBudgetGb ?? 100) * 1024 * 1024 * 1024;
  const totalUsedBytes = data?.totalUsedBytes ?? 0;
  const budgetPercent = Math.min(100, (totalUsedBytes / budgetBytes) * 100);
  const memPercent =
    data && data.system.memTotal > 0
      ? Math.round((data.system.memUsed / data.system.memTotal) * 100)
      : 0;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)]">
      {/* Sticky operational header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--accent)]">
              <Shield className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                V2Ray REALITY
              </h1>
              <p className="text-[11px] text-[var(--text-muted)]">
                ap-south-1 {data?.system.version ? `· Marzban ${data.system.version}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fetchDashboard(true)}
              disabled={refreshing}
              aria-label="Refresh dashboard"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-slate-950 transition-colors hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Device
            </button>

            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign out"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6">
        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => fetchDashboard(true)}
              className="shrink-0 rounded-md border border-red-400/30 px-2.5 py-1 text-xs font-medium text-red-100 hover:bg-red-500/20"
            >
              Retry
            </button>
          </div>
        )}

        {/* Server Overview Strip */}
        <section
          aria-label="Server overview"
          className="grid grid-cols-2 gap-3 lg:grid-cols-4"
        >
          {loading ? (
            Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-[88px] animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
              />
            ))
          ) : (
            <>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Monthly Traffic</span>
                  <HardDrive className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-lg font-semibold text-[var(--text-primary)]">
                    {formatBytes(totalUsedBytes)}
                  </span>
                  <span className="text-xs text-[var(--text-muted)]">
                    / {data?.monthlyBudgetGb ?? 100} GB
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div
                    className={`h-full rounded-full transition-all ${
                      budgetPercent > 85 ? "bg-amber-400" : "bg-[var(--accent)]"
                    }`}
                    style={{ width: `${budgetPercent}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Online / Devices</span>
                  <Users className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-lg font-semibold text-emerald-400">
                    {onlineCount}
                  </span>
                  <span className="text-xs text-[var(--text-muted)]">
                    online · {data?.users.length ?? 0} total
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                  {data?.system.activeUsers ?? 0} active profiles
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Server CPU</span>
                  <Cpu className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-lg font-semibold text-[var(--text-primary)]">
                    {(data?.system.cpuUsage ?? 0).toFixed(1)}%
                  </span>
                  <span className="text-xs text-[var(--text-muted)]">
                    {data?.system.cpuCores ?? 0} vCPU
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div
                    className="h-full rounded-full bg-emerald-400/80 transition-all"
                    style={{ width: `${Math.min(100, data?.system.cpuUsage ?? 0)}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Server Memory</span>
                  <Server className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-lg font-semibold text-[var(--text-primary)]">
                    {memPercent}%
                  </span>
                  <span className="text-xs text-[var(--text-muted)]">
                    {formatBytes(data?.system.memUsed, 1)} / {formatBytes(data?.system.memTotal, 1)}
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div
                    className={`h-full rounded-full transition-all ${
                      memPercent > 85 ? "bg-amber-400" : "bg-sky-400/80"
                    }`}
                    style={{ width: `${Math.min(100, memPercent)}%` }}
                  />
                </div>
              </div>
            </>
          )}
        </section>

        {/* Device Management Section */}
        <section className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          {/* Toolbar */}
          <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter by username, label, or SNI..."
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
              {(["all", "online", "active", "disabled"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                    statusFilter === tab
                      ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {/* Content */}
          {loading ? (
            <div className="divide-y divide-[var(--border-subtle)]">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex items-center justify-between p-4">
                  <div className="h-4 w-40 animate-pulse rounded bg-[var(--bg-subtle)]" />
                  <div className="h-4 w-24 animate-pulse rounded bg-[var(--bg-subtle)]" />
                </div>
              ))}
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                {data?.users.length === 0
                  ? "No devices configured yet"
                  : "No devices match your filter"}
              </p>
              <p className="mt-1 max-w-sm text-xs text-[var(--text-secondary)]">
                {data?.users.length === 0
                  ? "Create your first VLESS REALITY user to generate a share link and scannable QR code."
                  : "Try clearing the search input or switching the status filter."}
              </p>
              {data?.users.length === 0 && (
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-slate-950 transition-colors hover:bg-[var(--accent-hover)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add first device
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="px-4 py-2.5">Device</th>
                    <th className="hidden px-4 py-2.5 md:table-cell">SNI / FP</th>
                    <th className="px-4 py-2.5">Traffic</th>
                    <th className="hidden px-4 py-2.5 sm:table-cell">Status</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredUsers.map((user) => {
                    const online = isRecentlyOnline(user.onlineAt);
                    const busy = Boolean(busyUsers[user.username]);
                    const usagePct =
                      user.dataLimit && user.dataLimit > 0
                        ? Math.min(100, (user.usedTraffic / user.dataLimit) * 100)
                        : null;

                    return (
                      <tr
                        key={user.username}
                        className="transition-colors hover:bg-[var(--bg-hover)]/50"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <span
                              title={online ? "Online now" : formatLastSeen(user.onlineAt)}
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                online ? "bg-emerald-400" : "bg-zinc-600"
                              }`}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="truncate font-medium text-[var(--text-primary)]">
                                  {user.username}
                                </span>
                                {user.label && (
                                  <span className="truncate text-[11px] text-[var(--text-secondary)]">
                                    {user.label}
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                                {formatLastSeen(user.onlineAt)}
                                <span className="sm:hidden"> · {user.status}</span>
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="hidden px-4 py-3 md:table-cell">
                          <div className="font-mono-data text-[11px] text-[var(--text-secondary)]">
                            {user.sni || "default"}
                          </div>
                          <div className="mt-0.5 font-mono-data text-[10px] text-[var(--text-muted)]">
                            fp={user.fp || "chrome"}
                          </div>
                        </td>

                        <td className="px-4 py-3 tabular-nums">
                          <div className="font-medium text-[var(--text-primary)]">
                            {formatBytes(user.usedTraffic)}
                            <span className="font-normal text-[var(--text-muted)]">
                              {" "}
                              / {user.dataLimit ? formatBytes(user.dataLimit, 1) : "∞"}
                            </span>
                          </div>
                          {usagePct !== null && (
                            <div className="mt-1.5 h-1 w-28 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                              <div
                                className={`h-full rounded-full ${
                                  usagePct > 90 ? "bg-red-400" : "bg-[var(--accent)]"
                                }`}
                                style={{ width: `${usagePct}%` }}
                              />
                            </div>
                          )}
                        </td>

                        <td className="hidden px-4 py-3 sm:table-cell">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${
                              STATUS_BADGE[user.status]
                            }`}
                          >
                            {user.status.replace("_", " ")}
                          </span>
                          <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                            {formatExpiry(user.expire)}
                          </div>
                        </td>

                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setSniAddedNotice(false);
                                setSelectedQrUser(user);
                              }}
                              title="Show QR code & share link"
                              aria-label={`Show QR code for ${user.username}`}
                              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1.5 text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--accent)]"
                            >
                              <QrCode className="h-3.5 w-3.5" />
                            </button>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleResetTraffic(user.username)}
                              title="Reset traffic usage to 0"
                              aria-label={`Reset traffic for ${user.username}`}
                              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1.5 text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-40"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleToggleStatus(user)}
                              title={
                                user.status === "disabled" ? "Enable user" : "Disable user"
                              }
                              aria-label={
                                user.status === "disabled"
                                  ? `Enable ${user.username}`
                                  : `Disable ${user.username}`
                              }
                              className={`rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1.5 transition-colors hover:border-[var(--border-strong)] disabled:opacity-40 ${
                                user.status === "disabled"
                                  ? "text-emerald-400"
                                  : "text-amber-400"
                              }`}
                            >
                              <Power className="h-3.5 w-3.5" />
                            </button>

                            {confirmDelete === user.username ? (
                              <div className="ml-1 inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleDelete(user.username)}
                                  className="rounded-md bg-red-500 px-2 py-1 text-[11px] font-medium text-white hover:bg-red-400 disabled:opacity-50"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDelete(null)}
                                  className="rounded-md border border-[var(--border-subtle)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmDelete(user.username)}
                                title="Delete user"
                                aria-label={`Delete ${user.username}`}
                                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1.5 text-[var(--text-muted)] transition-colors hover:border-red-500/40 hover:text-red-400 disabled:opacity-40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      <CreateUserDialog
        open={createOpen}
        serverNames={data?.serverNames ?? []}
        onClose={() => setCreateOpen(false)}
        onCreated={(newUser, added) => {
          setCreateOpen(false);
          setSniAddedNotice(added);
          setSelectedQrUser(newUser);
          fetchDashboard(false);
        }}
      />

      <QrShareDialog
        user={selectedQrUser}
        sniAddedNotice={sniAddedNotice}
        onClose={() => {
          setSelectedQrUser(null);
          setSniAddedNotice(false);
        }}
      />
    </div>
  );
}
