#!/bin/sh
# Backs up the database and the photos into ./backups/<date>/, keeping the
# latest 14. Run it on the server from the folder with docker-compose.yml,
# for example every night from cron:
#   0 2 * * * cd /opt/evaluator && sh scripts/backup.sh >> backups/backup.log 2>&1
# Copy the backups folder off the server too (another disk, a file share).
#
# Restore (stop field work first; this replaces the current data):
#   docker compose exec -T db pg_restore -U evaluator -d evaluator --clean --if-exists < backups/<date>/database.dump
#   docker compose exec -T app tar xzf - -C /data < backups/<date>/photos.tgz
set -eu

stamp=$(date +%Y-%m-%d_%H%M)
dir="backups/$stamp"
mkdir -p "$dir"

docker compose exec -T db pg_dump -U evaluator -d evaluator --format=custom > "$dir/database.dump"
docker compose exec -T app tar czf - -C /data uploads > "$dir/photos.tgz"

# Keep the 14 newest backups.
ls -1d backups/*/ 2>/dev/null | sort | head -n -14 | xargs -r rm -rf

echo "Backed up to $dir ($(du -sh "$dir" | cut -f1))"
