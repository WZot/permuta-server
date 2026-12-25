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

SUB="$(az account show --query id -o tsv)"
echo "Subscription: $(az account show --query name -o tsv)"
if [ "${YES:-}" != 1 ]; then read -rp "Use this one? Type yes: " ok; [ "$ok" = yes ] || exit 1; fi
STORAGE="${STORAGE:-permuta$(printf %s "$SUB$RG" | sha256sum | cut -c1-12)}"

if az containerapp show -n "$APP" -g "$RG" -o none 2>/dev/null; then
  envs=()
  if [ -n "${DOMAIN:-}" ]; then
    bound="$(az containerapp hostname list -n "$APP" -g "$RG" --query "[?name=='$DOMAIN'].bindingType | [0]" -o tsv)"
    if [ "$bound" != SniEnabled ]; then
      [ -n "$bound" ] || az containerapp hostname add --hostname "$DOMAIN" -n "$APP" -g "$RG" -o none
      echo "Getting a certificate. This can take several minutes."
      az containerapp hostname bind --hostname "$DOMAIN" -n "$APP" -g "$RG" --environment "$ENVIRONMENT" --validation-method CNAME -o none
    fi
    envs=(--set-env-vars "PUBLIC_ORIGIN=https://$DOMAIN")
  fi
  # A new revision name makes Azure fetch the image again, even when the tag is the same.
  az containerapp update -n "$APP" -g "$RG" --image "$IMAGE" --revision-suffix "r$(date +%y%m%d%H%M%S)" "${envs[@]}" -o none
else
  [ -z "${DOMAIN:-}" ] || { echo "Run this without DOMAIN first."; exit 1; }
  for p in Microsoft.App Microsoft.Storage; do az provider register -n "$p" --wait; done
  az group create -n "$RG" -l "$LOCATION" -o none
  az storage account create -n "$STORAGE" -g "$RG" -l "$LOCATION" --sku Standard_LRS --kind StorageV2 --min-tls-version TLS1_2 --allow-blob-public-access false -o none
  az storage share-rm create --storage-account "$STORAGE" -g "$RG" -n "$SHARE" --quota 5 -o none
  az containerapp env create -n "$ENVIRONMENT" -g "$RG" -l "$LOCATION" --logs-destination none -o none
  az containerapp env storage set -n "$ENVIRONMENT" -g "$RG" --storage-name "$SHARE" --storage-type AzureFile \
    --azure-file-account-name "$STORAGE" --azure-file-share-name "$SHARE" --access-mode ReadWrite \
    --azure-file-account-key "$(az storage account keys list -n "$STORAGE" -g "$RG" --query '[0].value' -o tsv)" -o none
  ENV_ID="$(az containerapp env show -n "$ENVIRONMENT" -g "$RG" --query id -o tsv)"
  HOST="$APP.$(az containerapp env show -n "$ENVIRONMENT" -g "$RG" --query properties.defaultDomain -o tsv)"
  spec="$(mktemp --suffix=.yaml)"; trap 'rm -f "$spec"' EXIT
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
  az containerapp create -n "$APP" -g "$RG" --yaml "$spec" -o none
fi

FQDN="$(az containerapp show -n "$APP" -g "$RG" --query properties.configuration.ingress.fqdn -o tsv)"
URL="https://${DOMAIN:-$FQDN}"
echo "Checking $URL (the first start can take a minute)"
for _ in $(seq 30); do
  if [ "$(curl -s -m 20 "$URL/healthz" || true)" = ok ]; then
    echo "Ready: $URL"
    if [ -z "${DOMAIN:-}" ]; then
      echo "For your own domain, add these DNS records and run again with DOMAIN set:"
      echo "  CNAME  permuta        $FQDN"
      echo "  TXT    asuid.permuta  $(az containerapp show -n "$APP" -g "$RG" --query properties.customDomainVerificationId -o tsv)"
    fi
    exit 0
  fi
  sleep 5
done
echo "No answer yet. See what it says with: az containerapp logs show -n $APP -g $RG --type system"
exit 1
