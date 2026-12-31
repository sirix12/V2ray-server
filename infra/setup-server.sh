#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Ubuntu 24.04 Lightsail Bootstrap Script
# Configures: 1 GB swap, SSH hardening, Docker, Marzban (127.0.0.1:8000),
# VLESS + XTLS-Vision + REALITY (TCP 443), and Caddy HTTPS Gatekeeper (:8443).
# ==============================================================================

if [[ "${EUID}" -ne 0 ]]; then
  echo "Error: run this script with sudo." >&2
  exit 1
fi

DUCKDNS_DOMAIN="${DUCKDNS_DOMAIN:-}"
SERVER_IP="${SERVER_IP:-$(curl -fsS https://checkip.amazonaws.com || true)}"
MARZBAN_ADMIN_USER="${MARZBAN_ADMIN_USER:-admin}"
REALITY_DEST="${REALITY_DEST:-www.microsoft.com:443}"

if [[ -z "${DUCKDNS_DOMAIN}" ]]; then
  echo "Error: DUCKDNS_DOMAIN is required (e.g., DUCKDNS_DOMAIN=my-v2ray-api.duckdns.org)." >&2
  exit 1
fi

# Ensure full domain suffix if user passed subdomain only
if [[ "${DUCKDNS_DOMAIN}" != *.* ]]; then
  DUCKDNS_DOMAIN="${DUCKDNS_DOMAIN}.duckdns.org"
fi

echo "==> [1/6] Configuring 1 GB swap file..."
if ! swapon --show | grep -q '/swapfile'; then
  if [[ ! -f /swapfile ]]; then
    fallocate -l 1G /swapfile
    chmod 600 /swapfile
    mkswap /swapfile
  fi
  swapon /swapfile
  if ! grep -q '^/swapfile ' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
  sysctl -w vm.swappiness=10 >/dev/null
  echo 'vm.swappiness=10' > /etc/sysctl.d/99-swap.conf
  echo "    1 GB swap enabled."
else
  echo "    Swap already active."
fi

echo "==> [2/6] Hardening SSH (key-only authentication)..."
mkdir -p /etc/ssh/sshd_config.d
cat > /etc/ssh/sshd_config.d/99-key-only.conf <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
PubkeyAuthentication yes
EOF
systemctl reload ssh || systemctl reload sshd || true

echo "==> [3/6] Installing Docker & Docker Compose..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ca-certificates curl gnupg openssl jq >/dev/null

if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
  chmod a+r /etc/apt/keyrings/docker.gpg
  # shellcheck disable=SC1091
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -qq
  apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-compose-plugin >/dev/null
  systemctl enable --now docker
  echo "    Docker installed."
else
  echo "    Docker already installed."
fi

echo "==> [4/6] Generating REALITY keys and Marzban secrets..."
mkdir -p /opt/marzban /var/lib/marzban

docker pull -q gozargah/marzban:latest
docker pull -q caddy:2-alpine

# Verify TLS 1.3 reachability to REALITY dest
DEST_HOST="${REALITY_DEST%%:*}"
if openssl s_client -connect "${REALITY_DEST}" -servername "${DEST_HOST}" -tls1_3 </dev/null 2>/dev/null | grep -q "TLSv1.3"; then
  echo "    Verified TLS 1.3 handshake with ${REALITY_DEST}."
else
  echo "    Warning: could not verify TLS 1.3 to ${REALITY_DEST}; continuing anyway."
fi

if [[ -f /opt/marzban/.setup-secrets ]]; then
  echo "    Existing secrets found in /opt/marzban/.setup-secrets — preserving them."
  # shellcheck disable=SC1091
  source /opt/marzban/.setup-secrets
else
  KEY_OUTPUT="$(docker run --rm --entrypoint xray gozargah/marzban:latest x25519)"
  REALITY_PRIVATE_KEY="$(echo "${KEY_OUTPUT}" | awk '/Private key:/ {print $3}')"
  REALITY_PUBLIC_KEY="$(echo "${KEY_OUTPUT}" | awk '/Public key:/ {print $3}')"
  REALITY_SHORT_ID="$(openssl rand -hex 8)"
  MARZBAN_API_KEY="$(openssl rand -hex 32)"
  MARZBAN_ADMIN_PASSWORD="$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | head -c 24)"

  cat > /opt/marzban/.setup-secrets <<EOF
REALITY_PRIVATE_KEY=${REALITY_PRIVATE_KEY}
REALITY_PUBLIC_KEY=${REALITY_PUBLIC_KEY}
REALITY_SHORT_ID=${REALITY_SHORT_ID}
MARZBAN_API_KEY=${MARZBAN_API_KEY}
MARZBAN_ADMIN_PASSWORD=${MARZBAN_ADMIN_PASSWORD}
EOF
  chmod 600 /opt/marzban/.setup-secrets
fi

echo "==> [5/6] Writing Marzban, Xray REALITY, and Caddy configurations..."

# Marzban .env — strictly bound to 127.0.0.1:8000
cat > /opt/marzban/.env <<EOF
UVICORN_HOST = "127.0.0.1"
UVICORN_PORT = 8000
XRAY_JSON = "/var/lib/marzban/xray_config.json"
SQLALCHEMY_DATABASE_URL = "sqlite:////var/lib/marzban/db.sqlite3"
SUDO_USERNAME = "${MARZBAN_ADMIN_USER}"
SUDO_PASSWORD = "${MARZBAN_ADMIN_PASSWORD}"
DASHBOARD_PATH = "/dashboard/"
DOCS = false
EOF
chmod 600 /opt/marzban/.env

# Xray VLESS + XTLS-Vision + REALITY config on TCP 443
cat > /var/lib/marzban/xray_config.json <<EOF
{
  "log": {
    "loglevel": "warning"
  },
  "routing": {
    "rules": [
      {
        "ip": ["geoip:private"],
        "outboundTag": "BLOCK",
        "type": "field"
      }
    ]
  },
  "inbounds": [
    {
      "tag": "VLESS_REALITY",
      "listen": "0.0.0.0",
      "port": 443,
      "protocol": "vless",
      "settings": {
        "clients": [],
        "decryption": "none"
      },
      "streamSettings": {
        "network": "tcp",
        "security": "reality",
        "realitySettings": {
          "show": false,
          "dest": "${REALITY_DEST}",
          "xver": 0,
          "serverNames": [
            "www.microsoft.com",
            "www.apple.com",
            "aws.amazon.com",
            "www.cloudflare.com",
            "zoom.us",
            "teams.microsoft.com",
            "whatsapp.net"
          ],
          "privateKey": "${REALITY_PRIVATE_KEY}",
          "shortIds": ["${REALITY_SHORT_ID}"]
        }
      },
      "sniffing": {
        "enabled": true,
        "destOverride": ["http", "tls", "quic"]
      }
    }
  ],
  "outbounds": [
    {
      "protocol": "freedom",
      "tag": "DIRECT"
    },
    {
      "protocol": "blackhole",
      "tag": "BLOCK"
    }
  ]
}
EOF

# Caddy environment & Caddyfile (HTTPS on :8443, strict X-API-Key gatekeeper)
cat > /opt/marzban/.caddy.env <<EOF
DUCKDNS_DOMAIN=${DUCKDNS_DOMAIN}
MARZBAN_API_KEY=${MARZBAN_API_KEY}
EOF
chmod 600 /opt/marzban/.caddy.env

cat > /opt/marzban/Caddyfile <<'EOF'
{
	https_port 8443
	auto_https disable_redirects
}

http://{$DUCKDNS_DOMAIN} {
	respond "Forbidden" 403
}

https://{$DUCKDNS_DOMAIN}:8443 {
	@unauthorized {
		not header X-API-Key {$MARZBAN_API_KEY}
	}
	respond @unauthorized "Forbidden" 403

	@sub {
		path /sub/*
	}
	respond @sub "Forbidden" 403

	reverse_proxy 127.0.0.1:8000 {
		header_up Host {upstream_hostport}
	}
}
EOF

cat > /opt/marzban/docker-compose.yml <<'EOF'
services:
  marzban:
    image: gozargah/marzban:latest
    restart: always
    env_file: .env
    network_mode: host
    volumes:
      - /var/lib/marzban:/var/lib/marzban

  caddy:
    image: caddy:2-alpine
    restart: always
    env_file: .caddy.env
    network_mode: host
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
    depends_on:
      - marzban

volumes:
  caddy_data:
  caddy_config:
EOF

echo "==> [6/6] Starting Marzban + Caddy stack..."
cd /opt/marzban
docker compose up -d

echo "==> Waiting for Marzban on 127.0.0.1:8000..."
for _ in $(seq 1 30); do
  if curl -sS http://127.0.0.1:8000/api/admin/token >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

echo "==> Verifying Caddy API Gatekeeper on https://${DUCKDNS_DOMAIN}:8443..."
sleep 5
UNAUTH_CODE="$(curl -s -o /dev/null -w '%{http_code}' "https://${DUCKDNS_DOMAIN}:8443/api/system" || true)"
echo "    Unauthenticated request status (expected 403): ${UNAUTH_CODE}"

cat <<EOF

================================================================================
Server Setup Complete! Copy these values into Vercel Environment Variables:
================================================================================
MARZBAN_URL=https://${DUCKDNS_DOMAIN}:8443
MARZBAN_API_KEY=${MARZBAN_API_KEY}
MARZBAN_USERNAME=${MARZBAN_ADMIN_USER}
MARZBAN_PASSWORD=${MARZBAN_ADMIN_PASSWORD}
VLESS_SERVER_ADDRESS=${SERVER_IP}
VLESS_INBOUND_TAG=VLESS_REALITY

REALITY Public Key (pbk): ${REALITY_PUBLIC_KEY}
REALITY Short ID (sid):   ${REALITY_SHORT_ID}
================================================================================
EOF
