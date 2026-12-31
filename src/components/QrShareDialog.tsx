"use client";

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, Download, X } from "lucide-react";
import type { DashboardUser } from "@/lib/types";
import { buildClashVergeYaml } from "@/lib/vless";

interface QrShareDialogProps {
  user: DashboardUser | null;
  sniAddedNotice?: boolean;
  onClose: () => void;
}

export function QrShareDialog({ user, sniAddedNotice, onClose }: QrShareDialogProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedClashUrl, setCopiedClashUrl] = useState(false);
  const [copiedYaml, setCopiedYaml] = useState(false);

  const clashSubUrl = useMemo(() => {
    if (!user?.clashSubPath || typeof window === "undefined") return null;
    return `${window.location.origin}${user.clashSubPath}`;
  }, [user?.clashSubPath]);

  const clashYaml = useMemo(() => {
    if (!user?.shareLink) return null;
    const profileName = user.label ? `${user.username}-${user.label}` : user.username;
    return buildClashVergeYaml(user.shareLink, profileName);
  }, [user]);

  useEffect(() => {
    let cancelled = false;
    if (!user?.shareLink) {
      setQrDataUrl(null);
      return;
    }

    QRCode.toDataURL(user.shareLink, {
      width: 280,
      margin: 2,
      color: {
        dark: "#090b0f",
        light: "#ffffff",
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.shareLink]);

  useEffect(() => {
    if (!user) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [user, onClose]);

  if (!user) return null;

  async function copyLink() {
    if (!user?.shareLink) return;
    try {
      await navigator.clipboard.writeText(user.shareLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  }

  async function copyClashUrl() {
    if (!clashSubUrl) return;
    try {
      await navigator.clipboard.writeText(clashSubUrl);
      setCopiedClashUrl(true);
      setTimeout(() => setCopiedClashUrl(false), 2000);
    } catch {
      // Fallback ignored
    }
  }

  async function copyYaml() {
    if (!clashYaml) return;
    try {
      await navigator.clipboard.writeText(clashYaml);
      setCopiedYaml(true);
      setTimeout(() => setCopiedYaml(false), 2000);
    } catch {
      // Fallback ignored
    }
  }

  function downloadYaml() {
    if (!clashYaml || !user) return;
    const blob = new Blob([clashYaml], { type: "application/x-yaml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${user.username}-clash-verge.yaml`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2
              id="qr-dialog-title"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              {user.username}
              {user.label ? (
                <span className="ml-2 text-xs font-normal text-[var(--text-secondary)]">
                  {user.label}
                </span>
              ) : null}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Scan with v2rayNG, Hiddify, V2Box, or Streisand
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {sniAddedNotice && user.sni && (
          <div className="mb-4 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
            Added custom SNI <span className="font-mono-data">{user.sni}</span> to Xray
            REALITY serverNames and reloaded core.
          </div>
        )}

        <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-1 font-mono-data text-[var(--text-secondary)]">
            SNI: {user.sni || "default"}
          </span>
          <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-1 font-mono-data text-[var(--text-secondary)]">
            FP: {user.fp || "chrome"}
          </span>
          <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-1 font-mono-data text-[var(--text-secondary)]">
            xtls-rprx-vision
          </span>
        </div>

        {user.shareLink ? (
          <>
            <div className="mb-4 flex justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              {qrDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={qrDataUrl}
                  alt={`VLESS REALITY QR code for ${user.username}`}
                  width={224}
                  height={224}
                  className="h-56 w-56 rounded-lg bg-white p-1"
                />
              ) : (
                <div className="flex h-56 w-56 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-xs text-[var(--text-muted)]">
                  Generating QR...
                </div>
              )}
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                VLESS REALITY Share Link
              </label>
              <div className="flex items-stretch gap-2">
                <input
                  type="text"
                  readOnly
                  value={user.shareLink}
                  onFocus={(e) => e.currentTarget.select()}
                  className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-data text-xs text-[var(--text-secondary)]"
                />
                <button
                  type="button"
                  onClick={copyLink}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-slate-950 transition-colors hover:bg-[var(--accent-hover)]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            </div>

            {(clashSubUrl || clashYaml) && (
              <div className="mt-4 space-y-3 border-t border-[var(--border-subtle)] pt-4">
                {clashSubUrl && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[var(--text-secondary)]">
                      Clash Verge Direct Import URL
                    </label>
                    <div className="flex items-stretch gap-2">
                      <input
                        type="text"
                        readOnly
                        value={clashSubUrl}
                        onFocus={(e) => e.currentTarget.select()}
                        className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-data text-xs text-[var(--text-secondary)]"
                      />
                      <button
                        type="button"
                        onClick={copyClashUrl}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
                      >
                        {copiedClashUrl ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy URL
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {clashYaml && (
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Or import manually as a local YAML file
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={copyYaml}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                      >
                        {copiedYaml ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy YAML
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={downloadYaml}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--accent)]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        .yaml
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            No VLESS link was returned by Marzban for this user. Verify the VLESS_REALITY
            inbound is active on the server.
          </div>
        )}
      </div>
    </div>
  );
}
