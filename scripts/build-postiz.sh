#!/usr/bin/env bash
set -euo pipefail

project_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_root"

env_value() {
  local key="$1"
  if [[ -f .env ]]; then
    sed -n "s/^${key}=//p" .env | tail -n 1
  fi
}

upstream_image="${POSTIZ_UPSTREAM_IMAGE:-$(env_value POSTIZ_UPSTREAM_IMAGE)}"
branded_image="${POSTIZ_BRANDED_IMAGE:-$(env_value POSTIZ_BRANDED_IMAGE)}"
upstream_image="${upstream_image:-ghcr.io/gitroomhq/postiz-app:v2.22.1}"
branded_image="${branded_image:-1122/postiz:v2.22.1-1122}"

is_valid_branded_image() {
  docker image inspect "$branded_image" >/dev/null 2>&1 &&
    docker run --rm --entrypoint sh "$branded_image" -c \
      "grep -Rqs -- '--1122-theme: branded' /app/apps/frontend/.next/static && grep -q '<title id=\"title\">1122</title>' /app/apps/frontend/public/logo.svg" \
      >/dev/null 2>&1
}

if is_valid_branded_image; then
  echo "Postiz branded image: REUSED ($branded_image)"
  exit 0
fi

if ! docker image inspect "$upstream_image" >/dev/null 2>&1; then
  pull_ok=false
  for attempt in 1 2 3 4; do
    echo "Postiz upstream image: PULL attempt ${attempt}/4"
    if timeout 300 docker pull "$upstream_image"; then
      pull_ok=true
      break
    fi
    if (( attempt < 4 )); then
      sleep $((attempt * 2))
    fi
  done
  if [[ "$pull_ok" != true ]]; then
    echo "Postiz upstream image: FAILED"
    echo "Docker could not reach GHCR. Check DNS/network access, then run: pnpm postiz:build"
    exit 1
  fi
else
  echo "Postiz upstream image: LOCAL ($upstream_image)"
fi

for attempt in 1 2 3; do
  echo "Postiz branded image: BUILD attempt ${attempt}/3"
  if DOCKER_BUILDKIT=0 docker build \
    --build-arg "POSTIZ_UPSTREAM_IMAGE=$upstream_image" \
    -f docker/postiz/Dockerfile \
    -t "$branded_image" \
    . && is_valid_branded_image; then
    echo "Postiz branded image: READY ($branded_image)"
    exit 0
  fi
  if (( attempt < 3 )); then
    sleep $((attempt * 2))
  fi
done

echo "Postiz branded image: FAILED"
echo "Run 'docker image inspect $upstream_image' and 'pnpm postiz:build' after resolving Docker connectivity."
exit 1
