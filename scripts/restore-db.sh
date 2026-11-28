#!/usr/bin/env bash
set -euo pipefail

# Skrip restore PostgreSQL Invory dari arsip .sql.gz.
# Penggunaan: ./scripts/restore-db.sh <path-ke-backup.sql.gz> --confirm

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

usage() {
  echo "Penggunaan: $0 <path-ke-backup.sql.gz> --confirm" >&2
  echo "Peringatan: Proses restore akan menimpa data pada database target." >&2
}

if [[ $# -lt 2 ]]; then
  usage
  exit 1
fi

BACKUP_FILE="$1"
CONFIRM_FLAG="$2"

if [[ "$CONFIRM_FLAG" != "--confirm" ]]; then
  echo "Error: flag konfirmasi '--confirm' wajib disertakan demi keamanan." >&2
  usage
  exit 1
fi

if [[ ! -f "$BACKUP_FILE" ]]; then
  echo "Error: file backup tidak ditemukan: $BACKUP_FILE" >&2
  exit 1
fi

if ! gzip -t "$BACKUP_FILE"; then
  echo "Error: file backup gagal verifikasi integritas gzip: $BACKUP_FILE" >&2
  exit 1
fi

load_env_var() {
  local key="$1"
  local file="$2"
  if [[ -f "$file" ]]; then
    local line
    line="$(grep -E "^${key}=" "$file" | tail -n 1 || true)"
    if [[ -n "$line" ]]; then
      local val="${line#*=}"
      val="${val%\"}"
      val="${val#\"}"
      val="${val%\'}"
      val="${val#\'}"
      echo "$val"
    fi
  fi
}

if [[ -z "${DATABASE_URL:-}" ]]; then
  DATABASE_URL="$(load_env_var "DATABASE_URL" ".env.local")"
fi
if [[ -z "${DATABASE_URL:-}" ]]; then
  DATABASE_URL="$(load_env_var "DATABASE_URL" ".env")"
fi

if command -v psql >/dev/null 2>&1; then
  if [[ -z "${DATABASE_URL:-}" ]]; then
    echo "Error: DATABASE_URL tidak ditemukan pada environment, .env.local, maupun .env." >&2
    exit 1
  fi
  gunzip -c "$BACKUP_FILE" | psql "$DATABASE_URL" -v ON_ERROR_STOP=1
elif command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -qx 'invory-postgres'; then
  gunzip -c "$BACKUP_FILE" | docker exec -i invory-postgres psql \
    -U "${POSTGRES_USER:-invory}" \
    -d "${POSTGRES_DB:-invory}" \
    -v ON_ERROR_STOP=1
else
  echo "Error: psql tidak tersedia di PATH dan container Docker 'invory-postgres' tidak berjalan." >&2
  exit 1
fi

echo "Restore selesai dari: $BACKUP_FILE"
