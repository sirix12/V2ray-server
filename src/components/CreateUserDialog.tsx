"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import type { DashboardUser } from "@/lib/types";
import { PRESET_SNIS, TLS_FINGERPRINTS } from "@/lib/vless";

interface CreateUserDialogProps {
  open: boolean;
  serverNames: string[];
  onClose: () => void;
  onCreated: (user: DashboardUser, sniAddedToServer: boolean) => void;
}

const CUSTOM_SNI_VALUE = "__custom__";

export function CreateUserDialog({
  open,
  serverNames,
  onClose,
  onCreated,
}: CreateUserDialogProps) {
  const [username, setUsername] = useState("");
  const [label, setLabel] = useState("");
  const [sniChoice, setSniChoice] = useState<string>(PRESET_SNIS[0].value);
  const [customSni, setCustomSni] = useState("");
  const [fp, setFp] = useState<string>("chrome");
  const [dataLimitGb, setDataLimitGb] = useState("");
  const [expireDays, setExpireDays] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sniOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const preset of PRESET_SNIS) {
      map.set(preset.value, preset.label);
    }
    for (const name of serverNames) {
      if (name && !map.has(name)) {
        map.set(name, `${name} (server)`);
      }
    }
    return Array.from(map.entries()).map(([value, text]) => ({ value, text }));
  }, [serverNames]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isCustomSni = sniChoice === CUSTOM_SNI_VALUE;
  const effectiveSni = isCustomSni ? customSni : sniChoice;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          label: label.trim(),
          sni: effectiveSni.trim(),
          fp,
          dataLimitGb: dataLimitGb.trim() === "" ? null : Number(dataLimitGb),
          expireDays: expireDays.trim() === "" ? null : Number(expireDays),
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        user?: DashboardUser;
        sniAddedToServer?: boolean;
        error?: string;
      };

      if (!res.ok || !data.user) {
        setError(data.error || "Failed to create device profile.");
        setSubmitting(false);
        return;
      }

      setUsername("");
      setLabel("");
      setCustomSni("");
      setDataLimitGb("");
      setExpireDays("");
      setSubmitting(false);
      onCreated(data.user, Boolean(data.sniAddedToServer));
    } catch {
      setError("Network error while creating user. Please retry.");
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-user-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2
              id="create-user-title"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              Add VLESS REALITY Device
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Generates a new client profile with XTLS-Vision and custom SNI masquerading.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close"
            className="rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="new-username"
                className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
              >
                Username <span className="text-red-400">*</span>
              </label>
              <input
                id="new-username"
                type="text"
                required
                autoFocus
                pattern="[a-zA-Z0-9_-]{3,32}"
                title="3–32 characters: letters, numbers, underscores, or hyphens"
                placeholder="e.g. asiri_phone"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="new-label"
                className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
              >
                Device label / note
              </label>
              <input
                id="new-label"
                type="text"
                maxLength={48}
                placeholder="e.g. iPhone 16 Pro"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="new-sni"
                className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
              >
                Masquerade SNI
              </label>
              <select
                id="new-sni"
                value={sniChoice}
                onChange={(e) => setSniChoice(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              >
                {sniOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.text}
                  </option>
                ))}
                <option value={CUSTOM_SNI_VALUE}>Custom SNI hostname...</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="new-fp"
                className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
              >
                TLS Fingerprint
              </label>
              <select
                id="new-fp"
                value={fp}
                onChange={(e) => setFp(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              >
                {TLS_FINGERPRINTS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {isCustomSni && (
            <div>
              <label
                htmlFor="custom-sni-input"
                className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
              >
                Custom SNI hostname <span className="text-red-400">*</span>
              </label>
              <input
                id="custom-sni-input"
                type="text"
                required
                placeholder="e.g. m.youtube.com or web.whatsapp.com"
                value={customSni}
                onChange={(e) => setCustomSni(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-data text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                If not already allowed on the server, this hostname is automatically added to
                Xray&apos;s REALITY serverNames.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="new-limit"
                className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
              >
                Data limit (GB)
              </label>
              <input
                id="new-limit"
                type="number"
                min="0"
                max="10000"
                step="0.5"
                placeholder="Unlimited"
                value={dataLimitGb}
                onChange={(e) => setDataLimitGb(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 tabular-nums text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="new-expire"
                className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
              >
                Expiration (days)
              </label>
              <input
                id="new-expire"
                type="number"
                min="0"
                max="3650"
                step="1"
                placeholder="Never expires"
                value={expireDays}
                onChange={(e) => setExpireDays(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 tabular-nums text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !username.trim() || (isCustomSni && !customSni.trim())}
              className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-slate-950 transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? "Creating..." : "Create & Show QR"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
