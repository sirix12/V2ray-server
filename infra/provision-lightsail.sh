#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# AWS Lightsail + Static IP + Firewall + $10/mo Budget Provisioning Script
# Runs locally using AWS CLI (requires `aws configure` completed first).
# ==============================================================================

AWS_REGION="${AWS_REGION:-ap-south-1}"
AVAILABILITY_ZONE="${AVAILABILITY_ZONE:-ap-south-1a}"
INSTANCE_NAME="${INSTANCE_NAME:-v2ray-reality-mumbai}"
STATIC_IP_NAME="${STATIC_IP_NAME:-v2ray-reality-ip}"
KEY_PAIR_NAME="${KEY_PAIR_NAME:-v2ray-reality-key}"
BLUEPRINT_ID="${BLUEPRINT_ID:-ubuntu_24_04}"
BUNDLE_ID="${BUNDLE_ID:-micro_3_0}"
BUDGET_AMOUNT_USD="${BUDGET_AMOUNT_USD:-10}"
BUDGET_EMAIL="${BUDGET_EMAIL:-}"
DUCKDNS_SUBDOMAIN="${DUCKDNS_SUBDOMAIN:-}"
DUCKDNS_TOKEN="${DUCKDNS_TOKEN:-}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT_DIR="${SCRIPT_DIR}/output"
KEY_FILE="${OUT_DIR}/${KEY_PAIR_NAME}.pem"

mkdir -p "${OUT_DIR}"

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Error: required command '$1' not found in PATH." >&2
    exit 1
  fi
}

require_cmd aws
require_cmd curl

echo "==> Verifying AWS credentials..."
AWS_ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)"
echo "    AWS Account: ${AWS_ACCOUNT_ID} | Region: ${AWS_REGION}"

# 1. Create or reuse SSH key pair
if aws lightsail get-key-pair --region "${AWS_REGION}" --key-pair-name "${KEY_PAIR_NAME}" >/dev/null 2>&1; then
  echo "==> SSH key pair '${KEY_PAIR_NAME}' already exists in Lightsail."
  if [[ ! -f "${KEY_FILE}" ]]; then
    echo "    Warning: ${KEY_FILE} not found locally. Ensure you have the private key for '${KEY_PAIR_NAME}'."
  fi
else
  echo "==> Creating SSH key pair '${KEY_PAIR_NAME}'..."
  aws lightsail create-key-pair \
    --region "${AWS_REGION}" \
    --key-pair-name "${KEY_PAIR_NAME}" \
    --query 'privateKeyBase64' \
    --output text > "${KEY_FILE}"
  chmod 600 "${KEY_FILE}"
  echo "    Saved private key to: ${KEY_FILE} (gitignored)"
fi

# 2. Create Lightsail Micro instance (2 vCPUs, 1 GB RAM, 40 GB SSD, Ubuntu 24.04)
if aws lightsail get-instance --region "${AWS_REGION}" --instance-name "${INSTANCE_NAME}" >/dev/null 2>&1; then
  echo "==> Lightsail instance '${INSTANCE_NAME}' already exists."
else
  echo "==> Creating Lightsail instance '${INSTANCE_NAME}' (${BUNDLE_ID}, ${BLUEPRINT_ID}) in ${AVAILABILITY_ZONE}..."
  aws lightsail create-instances \
    --region "${AWS_REGION}" \
    --instance-names "${INSTANCE_NAME}" \
    --availability-zone "${AVAILABILITY_ZONE}" \
    --blueprint-id "${BLUEPRINT_ID}" \
    --bundle-id "${BUNDLE_ID}" \
    --key-pair-name "${KEY_PAIR_NAME}" >/dev/null
fi

echo "==> Waiting for instance '${INSTANCE_NAME}' to enter 'running' state..."
for _ in $(seq 1 40); do
  STATE="$(aws lightsail get-instance-state --region "${AWS_REGION}" --instance-name "${INSTANCE_NAME}" --query 'state.name' --output text)"
  if [[ "${STATE}" == "running" ]]; then
    break
  fi
  sleep 5
done

if [[ "${STATE:-}" != "running" ]]; then
  echo "Error: instance did not reach 'running' state (current: ${STATE:-unknown})." >&2
  exit 1
fi
echo "    Instance is running."

# 3. Allocate & attach Static IP
if aws lightsail get-static-ip --region "${AWS_REGION}" --static-ip-name "${STATIC_IP_NAME}" >/dev/null 2>&1; then
  echo "==> Static IP '${STATIC_IP_NAME}' already exists."
else
  echo "==> Allocating Static IP '${STATIC_IP_NAME}'..."
  aws lightsail allocate-static-ip \
    --region "${AWS_REGION}" \
    --static-ip-name "${STATIC_IP_NAME}" >/dev/null
fi

ATTACHED_TO="$(aws lightsail get-static-ip --region "${AWS_REGION}" --static-ip-name "${STATIC_IP_NAME}" --query 'staticIp.attachedTo' --output text || true)"
if [[ "${ATTACHED_TO}" != "${INSTANCE_NAME}" ]]; then
  echo "==> Attaching Static IP '${STATIC_IP_NAME}' to '${INSTANCE_NAME}'..."
  aws lightsail attach-static-ip \
    --region "${AWS_REGION}" \
    --static-ip-name "${STATIC_IP_NAME}" \
    --instance-name "${INSTANCE_NAME}" >/dev/null
fi

STATIC_IP="$(aws lightsail get-static-ip --region "${AWS_REGION}" --static-ip-name "${STATIC_IP_NAME}" --query 'staticIp.ipAddress' --output text)"
echo "    Static IP: ${STATIC_IP}"

# 4. Configure strict Lightsail firewall: TCP 22, 80, 443, 8443 only
echo "==> Configuring Lightsail firewall (TCP 22, 80, 443, 8443 only)..."
aws lightsail put-instance-public-ports \
  --region "${AWS_REGION}" \
  --instance-name "${INSTANCE_NAME}" \
  --port-infos \
    'fromPort=22,toPort=22,protocol=tcp,cidrs=["0.0.0.0/0"]' \
    'fromPort=80,toPort=80,protocol=tcp,cidrs=["0.0.0.0/0"]' \
    'fromPort=443,toPort=443,protocol=tcp,cidrs=["0.0.0.0/0"]' \
    'fromPort=8443,toPort=8443,protocol=tcp,cidrs=["0.0.0.0/0"]' >/dev/null
echo "    Firewall rules applied."

# 5. Update DuckDNS A record if configured
if [[ -n "${DUCKDNS_SUBDOMAIN}" && -n "${DUCKDNS_TOKEN}" ]]; then
  SUB_CLEAN="${DUCKDNS_SUBDOMAIN%.duckdns.org}"
  echo "==> Updating DuckDNS (${SUB_CLEAN}.duckdns.org -> ${STATIC_IP})..."
  DUCK_RESP="$(curl -fsS "https://www.duckdns.org/update?domains=${SUB_CLEAN}&token=${DUCKDNS_TOKEN}&ip=${STATIC_IP}")"
  if [[ "${DUCK_RESP}" == "OK" ]]; then
    echo "    DuckDNS updated successfully."
  else
    echo "    Warning: DuckDNS returned '${DUCK_RESP}'. Update it manually at duckdns.org." >&2
  fi
fi

# 6. Create $10/month AWS Budgets alert if BUDGET_EMAIL is provided
if [[ -n "${BUDGET_EMAIL}" ]]; then
  BUDGET_NAME="V2Ray-Lightsail-Monthly-Cap"
  echo "==> Creating \$${BUDGET_AMOUNT_USD}/month AWS Budget alert for ${BUDGET_EMAIL}..."
  if aws budgets describe-budget --account-id "${AWS_ACCOUNT_ID}" --budget-name "${BUDGET_NAME}" >/dev/null 2>&1; then
    echo "    Budget '${BUDGET_NAME}' already exists."
  else
    aws budgets create-budget \
      --account-id "${AWS_ACCOUNT_ID}" \
      --budget "{
        \"BudgetName\": \"${BUDGET_NAME}\",
        \"BudgetLimit\": {\"Amount\": \"${BUDGET_AMOUNT_USD}\", \"Unit\": \"USD\"},
        \"TimeUnit\": \"MONTHLY\",
        \"BudgetType\": \"COST\"
      }" \
      --notifications-with-subscribers "[
        {
          \"Notification\": {
            \"NotificationType\": \"ACTUAL\",
            \"ComparisonOperator\": \"GREATER_THAN\",
            \"Threshold\": 80,
            \"ThresholdType\": \"PERCENTAGE\"
          },
          \"Subscribers\": [{\"SubscriptionType\": \"EMAIL\", \"Address\": \"${BUDGET_EMAIL}\"}]
        },
        {
          \"Notification\": {
            \"NotificationType\": \"FORECASTED\",
            \"ComparisonOperator\": \"GREATER_THAN\",
            \"Threshold\": 100,
            \"ThresholdType\": \"PERCENTAGE\"
          },
          \"Subscribers\": [{\"SubscriptionType\": \"EMAIL\", \"Address\": \"${BUDGET_EMAIL}\"}]
        }
      ]" >/dev/null
    echo "    Budget alert created (80% actual & 100% forecasted of \$${BUDGET_AMOUNT_USD}/mo)."
  fi
else
  echo "==> Skipping AWS Budgets (set BUDGET_EMAIL=you@example.com to auto-create the \$10/mo alert)."
fi

cat <<EOF

================================================================================
Lightsail Provisioning Complete!
================================================================================
Instance:  ${INSTANCE_NAME} (${AWS_REGION})
Static IP: ${STATIC_IP}
SSH Key:   ${KEY_FILE}

Next Step — Bootstrap Marzban + VLESS REALITY + Caddy on the server:
  scp -i "${KEY_FILE}" "${SCRIPT_DIR}/setup-server.sh" ubuntu@${STATIC_IP}:~/setup-server.sh
  ssh -i "${KEY_FILE}" ubuntu@${STATIC_IP} "sudo DUCKDNS_DOMAIN=${DUCKDNS_SUBDOMAIN:-my-v2ray-api.duckdns.org} SERVER_IP=${STATIC_IP} bash ~/setup-server.sh"
================================================================================
EOF
