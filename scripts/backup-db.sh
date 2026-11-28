#!/usr/bin/env bash
set -euo pipefail

# Skrip backup harian PostgreSQL Invory (retensi default 30 hari sesuai PRD NF-5).
# Penggunaan: ./scripts/backup-db.sh
# Variabel opsional: BACKUP_DIR (default ./backups), RETENTION_DAYS (default 30), DATABASE_URL

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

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

BACKUP_DIR="${BACKUP_DIR:-${ROOT_DIR}/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
mkdir -p "$BACKUP_DIR"

TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
OUT_FILE="${BACKUP_DIR}/invory-${TIMESTAMP}.sql.gz"
TMP_FILE="${OUT_FILE}.tmp"

cleanup_tmp() {
  if [[ -f "$TMP_FILE" ]]; then
    rm -f "$TMP_FILE"
  fi
}
trap cleanup_tmp EXIT

if command -v pg_dump >/dev/null 2>&1; then
  if [[ -z "${DATABASE_URL:-}" ]]; then
    echo "Error: DATABASE_URL tidak ditemukan pada environment, .env.local, maupun .env." >&2
    exit 1
  fi
  pg_dump "$DATABASE_URL" --no-owner --no-acl | gzip > "$TMP_FILE"
elif command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -qx 'invory-postgres'; then
  docker exec invory-postgres pg_dump \
    -U "${POSTGRES_USER:-invory}" \
    -d "${POSTGRES_DB:-invory}" \
    --no-owner \
    --no-acl | gzip > "$TMP_FILE"
else
  echo "Error: pg_dump tidak tersedia di PATH dan container Docker 'invory-postgres' tidak berjalan." >&2
  echo "Silakan pasang PostgreSQL client (pg_dump) atau jalankan 'docker compose up -d'." >&2
  exit 1
fi

if [[ ! -s "$TMP_FILE" ]] || ! gzip -t "$TMP_FILE"; then
  echo "Error: hasil backup kosong atau file gzip rusak." >&2
  exit 1
fi

mv "$TMP_FILE" "$OUT_FILE"

# Hapus backup lebih lama dari RETENTION_DAYS hari (default 30 hari)
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'invory-*.sql.gz' -mtime +"$RETENTION_DAYS" -delete

FILE_SIZE="$(wc -c < "$OUT_FILE" | tr -d ' ')"
echo "Backup berhasil: $OUT_FILE (${FILE_SIZE} bytes, retensi ${RETENTION_DAYS} hari)"
