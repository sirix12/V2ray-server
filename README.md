# Personal V2Ray (VLESS REALITY) Server + Vercel Admin Panel

Self-hosted VLESS + XTLS-Vision + REALITY proxy server on AWS Lightsail (`ap-south-1` Mumbai) managed through a private Next.js Admin Panel hosted on Vercel.

## Architecture

- **Proxy Server (AWS Lightsail Micro, Ubuntu 24.04 LTS, 1 GB swap):**
  - **Marzban + Xray-core** bound strictly to `127.0.0.1:8000` (never exposed directly to the public internet).
  - **VLESS + XTLS-Vision + REALITY** on `TCP 443` with TLS 1.3 SNI masquerading.
  - **Caddy** (`caddy:2-alpine`) on `TCP 8443` (plus `TCP 80` for automatic Let's Encrypt HTTP-01 renewal via DuckDNS) acting as an HTTPS API gatekeeper that rejects any request without a valid `X-API-Key` header (`403 Forbidden`) and blocks `/sub/*`.
- **Admin Panel (Next.js App Router on Vercel):**
  - Single-owner password login backed by an HMAC-SHA256 signed HTTP-only session cookie.
  - All Marzban API calls run strictly inside Vercel server-side API routes using server-only environment variables (`MARZBAN_URL`, `MARZBAN_API_KEY`, `MARZBAN_USERNAME`, `MARZBAN_PASSWORD`).
  - Supports per-device SNI selection (curated presets + arbitrary custom SNIs automatically registered in Xray's `realitySettings.serverNames`), TLS fingerprint selection, optional data limits and expiry, raw `vless://` share links with scannable QR codes, traffic resets, and enable/disable/delete controls.

## Repository Structure

```text
.
├── infra/
│   ├── provision-lightsail.sh   # Local AWS CLI script (Lightsail, Static IP, firewall, DuckDNS, $10 budget)
│   ├── setup-server.sh          # Ubuntu 24.04 bootstrap (1 GB swap, Docker, Marzban, REALITY, Caddy)
│   └── templates/               # Reference xray_config.json, Caddyfile, and docker-compose.yml
├── src/
│   ├── app/
│   │   ├── api/                 # Server-side auth & Marzban proxy routes
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/              # LoginView, DashboardClient, CreateUserDialog, QrShareDialog
│   └── lib/                     # auth.ts, marzban.ts, vless.ts, format.ts, types.ts
└── .env.example                 # Required server-only environment variables
```

## Step 1: Provision AWS Lightsail (`ap-south-1`)

Configure AWS CLI with an IAM user that has Lightsail and Budgets permissions:

```bash
aws configure
# Default region: ap-south-1
```

Run the provisioning script (creates Lightsail Micro instance, Static IP, firewall rules for TCP `22, 80, 443, 8443`, updates DuckDNS, and creates a \$10/month AWS Budget alert):

```bash
DUCKDNS_SUBDOMAIN=my-v2ray-api \
DUCKDNS_TOKEN=<your-duckdns-token> \
BUDGET_EMAIL=<your-email> \
./infra/provision-lightsail.sh
```

The SSH private key is saved locally to `infra/output/v2ray-reality-key.pem` (gitignored).

## Step 2: Bootstrap Marzban + VLESS REALITY + Caddy

Use the `scp` and `ssh` commands printed at the end of Step 1:

```bash
scp -i infra/output/v2ray-reality-key.pem infra/setup-server.sh ubuntu@<STATIC_IP>:~/setup-server.sh
ssh -i infra/output/v2ray-reality-key.pem ubuntu@<STATIC_IP> \
  "sudo DUCKDNS_DOMAIN=my-v2ray-api.duckdns.org SERVER_IP=<STATIC_IP> bash ~/setup-server.sh"
```

When finished, the script prints the exact values for `MARZBAN_URL`, `MARZBAN_API_KEY`, `MARZBAN_USERNAME`, `MARZBAN_PASSWORD`, and `VLESS_SERVER_ADDRESS`.

## Step 3: Deploy the Admin Panel to Vercel

1. Connect this private GitHub repository to Vercel (or link via `vercel link`).
2. Add the server-only environment variables from `.env.example` in Vercel (via Dashboard or `vercel env add`):
   - `MARZBAN_URL`
   - `MARZBAN_API_KEY`
   - `MARZBAN_USERNAME`
   - `MARZBAN_PASSWORD`
   - `VLESS_SERVER_ADDRESS`
   - `ADMIN_PASSWORD` (choose a strong password for the web UI)
   - `SESSION_SECRET` (generate with `openssl rand -hex 32`)
3. Deploy:

```bash
vercel --prod
```

## Local Development

```bash
cp .env.example .env.local
# Fill in .env.local
pnpm install
pnpm dev
```
