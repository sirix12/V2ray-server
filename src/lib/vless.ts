export const PRESET_SNIS = [
  { value: "www.microsoft.com", label: "Microsoft (www.microsoft.com)" },
  { value: "www.apple.com", label: "Apple (www.apple.com)" },
  { value: "aws.amazon.com", label: "AWS (aws.amazon.com)" },
  { value: "www.cloudflare.com", label: "Cloudflare (www.cloudflare.com)" },
  { value: "zoom.us", label: "Zoom (zoom.us)" },
  { value: "teams.microsoft.com", label: "Teams (teams.microsoft.com)" },
  { value: "whatsapp.net", label: "WhatsApp (whatsapp.net)" },
] as const;

export const TLS_FINGERPRINTS = [
  { value: "chrome", label: "Chrome" },
  { value: "firefox", label: "Firefox" },
  { value: "safari", label: "Safari" },
  { value: "ios", label: "iOS" },
  { value: "randomized", label: "Randomized" },
] as const;

export type TlsFingerprint = (typeof TLS_FINGERPRINTS)[number]["value"];

const HOSTNAME_RE =
  /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/;

export function normalizeSni(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/:\d+$/, "");
}

export function isValidSniHostname(sni: string): boolean {
  return HOSTNAME_RE.test(sni);
}

export interface ParsedDeviceMeta {
  label: string;
  sni: string | null;
  fp: string | null;
}

const META_MARKER = " :: ";

export function encodeDeviceNote(label: string, sni: string, fp: string): string {
  const cleanLabel = label.replace(/\s*::\s*/g, " ").trim();
  const meta = `sni=${sni};fp=${fp}`;
  return cleanLabel ? `${cleanLabel}${META_MARKER}${meta}` : `${META_MARKER.trim()} ${meta}`;
}

export function parseDeviceNote(rawNote: string | null | undefined): ParsedDeviceMeta {
  if (!rawNote) {
    return { label: "", sni: null, fp: null };
  }

  let labelPart = rawNote;
  let metaPart = "";

  if (rawNote.includes(META_MARKER)) {
    const idx = rawNote.lastIndexOf(META_MARKER);
    labelPart = rawNote.slice(0, idx).trim();
    metaPart = rawNote.slice(idx + META_MARKER.length).trim();
  } else if (rawNote.trim().startsWith("::")) {
    labelPart = "";
    metaPart = rawNote.trim().slice(2).trim();
  }

  let sni: string | null = null;
  let fp: string | null = null;

  if (metaPart) {
    for (const pair of metaPart.split(";")) {
      const [k, v] = pair.split("=").map((s) => s.trim());
      if (k === "sni" && v) sni = v;
      if (k === "fp" && v) fp = v;
    }
  }

  return { label: labelPart, sni, fp };
}

export function customizeVlessLink(
  rawLink: string,
  options: {
    sni?: string | null;
    fp?: string | null;
    serverAddress?: string | null;
    remark?: string | null;
  },
): string {
  if (!rawLink.startsWith("vless://")) {
    return rawLink;
  }

  try {
    const url = new URL(rawLink);

    if (options.serverAddress && options.serverAddress.trim()) {
      url.hostname = options.serverAddress.trim();
    }
    if (options.sni && options.sni.trim()) {
      url.searchParams.set("sni", options.sni.trim());
    }
    if (options.fp && options.fp.trim()) {
      url.searchParams.set("fp", options.fp.trim());
    }
    if (!url.searchParams.get("flow")) {
      url.searchParams.set("flow", "xtls-rprx-vision");
    }
    if (options.remark && options.remark.trim()) {
      url.hash = encodeURIComponent(options.remark.trim());
    }

    return url.toString();
  } catch {
    return rawLink;
  }
}

function escapeYamlString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export function buildClashVergeYaml(shareLink: string, name: string): string | null {
  if (!shareLink.startsWith("vless://")) {
    return null;
  }

  try {
    const url = new URL(shareLink);
    const uuid = decodeURIComponent(url.username);
    const server = url.hostname;
    const port = Number(url.port || "443");
    const sni = url.searchParams.get("sni") || "www.microsoft.com";
    const rawFp = url.searchParams.get("fp") || "chrome";
    // Mihomo + Xray 26.x REALITY with X25519MLKEM768 requires Chrome/Firefox/Edge uTLS
    const fp =
      rawFp === "firefox" ? "firefox" : rawFp === "randomized" ? "chrome" : "chrome";
    const pbk = url.searchParams.get("pbk") || "";
    const sid = url.searchParams.get("sid") || "";
    const flow = url.searchParams.get("flow") || "xtls-rprx-vision";

    if (!uuid || !server || !pbk) {
      return null;
    }

    const proxyName = escapeYamlString(name.trim() || "Mumbai-REALITY");

    return [
      "mixed-port: 7897",
      "allow-lan: false",
      "mode: rule",
      "log-level: warning",
      "ipv6: false",
      "",
      "proxies:",
      `  - name: "${proxyName}"`,
      "    type: vless",
      `    server: ${server}`,
      `    port: ${port}`,
      `    uuid: "${escapeYamlString(uuid)}"`,
      "    network: tcp",
      "    tls: true",
      "    udp: true",
      `    flow: ${flow}`,
      `    servername: "${escapeYamlString(sni)}"`,
      `    client-fingerprint: ${fp}`,
      "    reality-opts:",
      `      public-key: "${escapeYamlString(pbk)}"`,
      `      short-id: "${escapeYamlString(sid)}"`,
      "      support-x25519mlkem768: true",
      "",
      "proxy-groups:",
      '  - name: "PROXY"',
      "    type: select",
      "    proxies:",
      `      - "${proxyName}"`,
      "      - DIRECT",
      "",
      "rules:",
      "  - DOMAIN-SUFFIX,local,DIRECT",
      "  - IP-CIDR,127.0.0.0/8,DIRECT,no-resolve",
      "  - IP-CIDR,192.168.0.0/16,DIRECT,no-resolve",
      "  - IP-CIDR,10.0.0.0/8,DIRECT,no-resolve",
      "  - IP-CIDR,172.16.0.0/12,DIRECT,no-resolve",
      "  - MATCH,PROXY",
      "",
    ].join("\n");
  } catch {
    return null;
  }
}
