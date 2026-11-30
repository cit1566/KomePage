#!/usr/bin/env bash
# Run with: bash tests/integration/diary-storage-stack.sh [--browser]
set -euo pipefail
repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)
[[ -z ${DOCKER_HOST:-} && $(docker context show) = default ]]
[[ $(docker context inspect default --format '{{.Endpoints.docker.Host}}') = unix:///var/run/docker.sock ]]
work=$(mktemp -d "${TMPDIR:-/tmp}/kome-diary-smoke.XXXXXXXX")
id="kome-diary-${work##*.}"
id=${id,,}
# Retain only process settings needed for the local CLI; never import a Supabase token,
# project endpoint, or config override from the caller or the app checkout.
cli() { (cd "$work"; env -i PATH="$PATH" HOME="$HOME" TMPDIR="${TMPDIR:-/tmp}" npx --offline --yes supabase@3.4.0 "$@"); }
cleanup() {
  local result=$?
  trap - EXIT
  if [[ -d $work/supabase ]]; then
    if ! cli stop --no-backup >"$work/stop.log" 2>&1; then
      printf 'Stack cleanup failed for %s\n' "$id" >&2
      result=1
    fi
  fi
  if docker network inspect "$id" >/dev/null 2>&1; then
    docker network rm "$id" >/dev/null || result=1
  fi
  rm -rf -- "$work"
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir -p "$work/supabase/migrations" "$work/supabase/functions/diary-image"
cp "$repo/tests/integration/diary-storage.fixture.sql" "$work/supabase/migrations/20261128000000_diaries_base.sql"
cp "$repo"/supabase/migrations/*.sql "$work/supabase/migrations/"
cp "$repo"/supabase/functions/diary-image/*.ts "$work/supabase/functions/diary-image/"
read -r api db shadow mail inspector < <(python3 -c 'import socket; sockets=[socket.socket() for _ in range(5)]; [s.bind(("127.0.0.1",0)) for s in sockets]; print(*(s.getsockname()[1] for s in sockets))')
printf '%s\n' "project_id = \"$id\"" '[api]' "port = $api" '[db]' "port = $db" "shadow_port = $shadow" 'major_version = 17' '[db.seed]' 'enabled = false' '[local_smtp]' "port = $mail" '[edge_runtime]' "inspector_port = $inspector" > "$work/supabase/config.toml"
# Reuse the repository function's actual gateway JWT configuration.
awk '/^\[functions.diary-image\]$/{p=1} p' "$repo/supabase/config.toml" >> "$work/supabase/config.toml"
docker network create -o com.docker.network.bridge.host_binding_ipv4=127.0.0.1 "$id" >/dev/null
printf 'Isolated project %s, gateway http://127.0.0.1:%s\n' "$id" "$api"
if ! cli start --network-id "$id" --exclude realtime,imgproxy,postgres-meta,studio,logflare,vector,supavisor >"$work/start.log" 2>&1; then
  cat "$work/start.log" >&2
  exit 1
fi
cli status -o json > "$work/status.json"
# Loopback-only access check before creating any users or uploading anything.
for container in kong db; do
  published=$(docker port "supabase_${container}_$id")
  [[ -n $published ]] || { echo "No published ports for $container" >&2; exit 1; }
  while IFS= read -r binding; do
    [[ $binding =~ \-\>\ 127\.0\.0\.1:[0-9]+$ ]] || { printf 'Non-loopback Docker binding: %s\n' "$binding" >&2; exit 1; }
  done <<< "$published"
done
cd "$repo"
node --experimental-strip-types tests/integration/diary-storage-smoke.mjs "$work/status.json" "$api" "$@"
