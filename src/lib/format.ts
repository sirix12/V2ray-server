export function formatBytes(bytes: number | null | undefined, decimals = 2): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  const val = bytes / Math.pow(k, i);
  return `${val.toFixed(i === 0 ? 0 : decimals)} ${sizes[i]}`;
}

export function isRecentlyOnline(onlineAt: string | null | undefined): boolean {
  if (!onlineAt) return false;
  const parsed = Date.parse(onlineAt.endsWith("Z") ? onlineAt : `${onlineAt}Z`);
  if (Number.isNaN(parsed)) return false;
  // Consider online if active within last 2 minutes
  return Date.now() - parsed < 120_000;
}

export function formatLastSeen(onlineAt: string | null | undefined): string {
  if (!onlineAt) return "Never";
  const parsed = Date.parse(onlineAt.endsWith("Z") ? onlineAt : `${onlineAt}Z`);
  if (Number.isNaN(parsed)) return "Unknown";
  const diffSec = Math.max(0, Math.floor((Date.now() - parsed) / 1000));
  if (diffSec < 120) return "Online now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function formatExpiry(expireUnix: number | null | undefined): string {
  if (!expireUnix || expireUnix <= 0) return "Never";
  const diffMs = expireUnix * 1000 - Date.now();
  const date = new Date(expireUnix * 1000);
  const shortDate = date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  if (diffMs <= 0) return `Expired (${shortDate})`;
  const days = Math.ceil(diffMs / 86_400_000);
  return days <= 30 ? `${days}d left (${shortDate})` : shortDate;
}
