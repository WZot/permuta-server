#!/usr/bin/env bash
# Sets up Permuta in Azure Container Apps, or updates it if it is already there.
#   ./azure/deploy.sh ghcr.io/you/permuta-server:latest
# Own domain, once the DNS records exist:
#   DOMAIN=permuta.example.com ./azure/deploy.sh ghcr.io/you/permuta-server:latest
set -euo pipefail

IMAGE="${1:?Give the image, for example ghcr.io/you/permuta-server:latest}"
RG="${RG:-permuta}"
LOCATION="${LOCATION:-norwayeast}"
APP="${APP:-permuta}"
ENVIRONMENT="${ENVIRONMENT:-permuta-env}"
SHARE=games

# Runs one step and shows how long it has taken next to how long it usually takes.
#   step "What it does" "usual time" command...
START=$SECONDS N=0 TOTAL=0 PID=''
LOG="$(mktemp)"; spec=''
trap 'rm -f "$LOG" ${spec:+"$spec"}' EXIT
trap '[ -z "$PID" ] || kill "$PID" 2>/dev/null; echo; echo "Stopped. Azure may still finish the step it was on. It is safe to run this again."; exit 130' INT TERM
clock() { printf '%d:%02d' $(($1 / 60)) $(($1 % 60)); }
step() {
  local what="$1" usual="$2" t=$SECONDS shown=0 rc=0 took; shift 2
  N=$((N + 1))
  echo "[$N/$TOTAL] $what (usually $usual)"
  "$@" > "$LOG" 2>&1 < /dev/null & PID=$!
  while kill -0 "$PID" 2>/dev/null; do
    took=$((SECONDS - t))
    if [ -t 1 ]; then printf '\r\033[K      waiting %s, usually %s' "$(clock $took)" "$usual"
    elif [ $((took - shown)) -ge 15 ]; then echo "      waiting $(clock $took), usually $usual"; shown=$took; fi
    sleep 1
  done
  wait "$PID" || rc=$?
  PID=''
  [ ! -t 1 ] || printf '\r\033[K'
  if [ $rc != 0 ]; then echo "      FAILED after $(clock $((SECONDS - t))):"; sed 's/^/      /' "$LOG"; echo "It is safe to fix this and run the script again."; exit $rc; fi
  echo "      done in $(clock $((SECONDS - t)))"
}
plan() { TOTAL=$1; echo; echo "$1 steps, usually $2 in all. Keep this window open."; echo; }

SUB="$(az account show --query id -o tsv)"
echo "Subscription: $(az account show --query name -o tsv)"
if [ "${YES:-}" != 1 ]; then read -rp "Use this one? Type yes: " ok; [ "$ok" = yes ] || exit 1; fi
STORAGE="${STORAGE:-permuta$(printf %s "$SUB$RG" | sha256sum | cut -c1-12)}"

echo "Checking what is already there"
az extension add -n containerapp --upgrade --only-show-errors -o none < /dev/null
if az containerapp show -n "$APP" -g "$RG" -o none 2>/dev/null; then
  envs=() bound=SniEnabled
  if [ -n "${DOMAIN:-}" ]; then
    bound="$(az containerapp hostname list -n "$APP" -g "$RG" --query "[?name=='$DOMAIN'].bindingType | [0]" -o tsv)"
    envs=(--set-env-vars "PUBLIC_ORIGIN=https://$DOMAIN")
  fi
  if [ "$bound" = SniEnabled ]; then plan 2 "1 to 3 minutes"
  elif [ -n "$bound" ]; then plan 3 "5 to 20 minutes"
  else plan 4 "5 to 20 minutes"; fi
  if [ "$bound" != SniEnabled ]; then
    [ -n "$bound" ] || step "Adding $DOMAIN and checking its DNS records" "under 1 minute" \
      az containerapp hostname add --hostname "$DOMAIN" -n "$APP" -g "$RG" -o none
    step "Getting a certificate for $DOMAIN, the slowest step" "3 to 15 minutes" \
      az containerapp hostname bind --hostname "$DOMAIN" -n "$APP" -g "$RG" --environment "$ENVIRONMENT" --validation-method CNAME -o none
  fi
  # A new revision name makes Azure fetch the image again, even when the tag is the same.
  step "Starting the new version" "under 1 minute" \
    az containerapp update -n "$APP" -g "$RG" --image "$IMAGE" --revision-suffix "r$(date +%y%m%d%H%M%S)" "${envs[@]}" -o none
else
  [ -z "${DOMAIN:-}" ] || { echo "Run this without DOMAIN first."; exit 1; }
  plan 9 "5 to 12 minutes"
  step "Turning on Container Apps in the subscription" "a few seconds, or up to 3 minutes the first time" az provider register -n Microsoft.App --wait
  step "Turning on Storage in the subscription" "a few seconds, or up to 3 minutes the first time" az provider register -n Microsoft.Storage --wait
  step "Creating the resource group $RG" "a few seconds" az group create -n "$RG" -l "$LOCATION" -o none
  step "Creating the storage account" "under 1 minute" az storage account create -n "$STORAGE" -g "$RG" -l "$LOCATION" --sku Standard_LRS --kind StorageV2 --min-tls-version TLS1_2 --allow-blob-public-access false -o none
  step "Creating the folder for saved games" "a few seconds" az storage share-rm create --storage-account "$STORAGE" -g "$RG" -n "$SHARE" --quota 5 -o none
  step "Creating the environment, the slowest step" "2 to 6 minutes" az containerapp env create -n "$ENVIRONMENT" -g "$RG" -l "$LOCATION" --logs-destination none -o none
  step "Connecting the storage" "under 1 minute" az containerapp env storage set -n "$ENVIRONMENT" -g "$RG" --storage-name "$SHARE" --storage-type AzureFile \
    --azure-file-account-name "$STORAGE" --azure-file-share-name "$SHARE" --access-mode ReadWrite \
    --azure-file-account-key "$(az storage account keys list -n "$STORAGE" -g "$RG" --query '[0].value' -o tsv)" -o none
  ENV_ID="$(az containerapp env show -n "$ENVIRONMENT" -g "$RG" --query id -o tsv)"
  HOST="$APP.$(az containerapp env show -n "$ENVIRONMENT" -g "$RG" --query properties.defaultDomain -o tsv)"
  spec="$(mktemp --suffix=.yaml)"
  cat > "$spec" <<YAML
location: $LOCATION
type: Microsoft.App/containerApps
properties:
  managedEnvironmentId: $ENV_ID
  configuration:
    activeRevisionsMode: Single
    ingress:
      external: true
      targetPort: 8080
      transport: auto
      allowInsecure: false
  template:
    containers:
      - name: permuta
        image: $IMAGE
        resources:
          cpu: 0.25
          memory: 0.5Gi
        env:
          - name: PUBLIC_ORIGIN
            value: https://$HOST
          - name: TRUST_PROXY
            value: "1"
          - name: GAMES_DIR
            value: /games
        volumeMounts:
          - volumeName: games
            mountPath: /games
    scale:
      minReplicas: 0
      maxReplicas: 1
    volumes:
      - name: games
        storageType: AzureFile
        storageName: $SHARE
YAML
  step "Creating the game" "1 to 2 minutes" az containerapp create -n "$APP" -g "$RG" --yaml "$spec" -o none
fi

FQDN="$(az containerapp show -n "$APP" -g "$RG" --query properties.configuration.ingress.fqdn -o tsv)"
URL="https://${DOMAIN:-$FQDN}"
answers() { # up to about 5 minutes
  for _ in $(seq 60); do
    if [ "$(curl -s -m 20 "$1/healthz" || true)" = ok ]; then return 0; fi
    sleep 5
  done
  echo "No answer from $1. See what the app says with:"
  echo "  az containerapp logs show -n $APP -g $RG --type system"
  return 1
}
step "Waiting for the game to answer at $URL" "under 2 minutes" answers "$URL"

echo
echo "Ready after $(clock $((SECONDS - START))): $URL"
if [ -z "${DOMAIN:-}" ]; then
  echo "For your own domain, add these DNS records and run again with DOMAIN set:"
  echo "  CNAME  permuta        $FQDN"
  echo "  TXT    asuid.permuta  $(az containerapp show -n "$APP" -g "$RG" --query properties.customDomainVerificationId -o tsv)"
fi
