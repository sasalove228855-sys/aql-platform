#!/usr/bin/env bash
set -euo pipefail

# Daily backup script for Aql Platform SQLite DB & Vodafone Cash / InstaPay receipts
# Example crontab (every day at 03:00 AM):
# 0 3 * * * /path/to/aql-platform/scripts/backup-db.sh

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="${APP_DIR}/backups"
STAMP="$(date +%Y%m%d_%H%M%S)"
ARCHIVE="${BACKUP_DIR}/aql_backup_${STAMP}.tar.gz"

mkdir -p "${BACKUP_DIR}"

tar -czf "${ARCHIVE}" \
  -C "${APP_DIR}" \
  data/aql.db \
  uploads

# Keep only the last 14 backups
ls -1t "${BACKUP_DIR}"/aql_backup_*.tar.gz 2>/dev/null | tail -n +15 | xargs -r rm -f

echo "Backup completed: ${ARCHIVE}"
