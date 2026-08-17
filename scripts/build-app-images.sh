#!/usr/bin/env bash
set -euo pipefail

project_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_root"

runtime_images=(
  "1122/marketing-api:0.1.0"
  "1122/marketing-orchestrator:0.1.0"
  "1122/marketing-admin:0.1.0"
)
base_images=(
  "node:20-bookworm-slim"
  "mwader/static-ffmpeg:7.1.1"
)

build_fingerprint="$({
  sha256sum docker/Dockerfile package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json
  find apps packages prisma scripts context brand skills campaigns config \
    -type f \
    ! -path '*/node_modules/*' \
    ! -path '*/dist/*' \
    -print0 | sort -z | xargs -0 sha256sum
} | sha256sum | awk '{print $1}')"

all_runtime_images_current() {
  local image
  for image in "${runtime_images[@]}"; do
    docker image inspect "$image" >/dev/null 2>&1 || return 1
    [[ "$(docker image inspect --format '{{ index .Config.Labels "academy.1122.marketing.build-fingerprint" }}' "$image")" == "$build_fingerprint" ]] || return 1
  done
}

pull_with_retry() {
  local image="$1"
  local attempt
  for attempt in 1 2 3 4; do
    echo "Application base image: PULL $image (attempt ${attempt}/4)"
    if timeout 300 docker pull "$image"; then return 0; fi
    if (( attempt < 4 )); then sleep $((attempt * 2)); fi
  done
  return 1
}

if all_runtime_images_current; then
  echo "Marketing application images: REUSED"
  exit 0
fi

for image in "${base_images[@]}"; do
  if docker image inspect "$image" >/dev/null 2>&1; then
    echo "Application base image: LOCAL ($image)"
  elif ! pull_with_retry "$image"; then
    if [[ "$image" == "mwader/static-ffmpeg:7.1.1" ]] && ./scripts/import-static-ffmpeg.sh; then
      continue
    fi
    echo "Application base image: FAILED ($image)"
    echo "Docker could not reach its registry. Check DNS/network access, then rerun ./scripts/setup.sh."
    exit 1
  fi
done

for attempt in 1 2 3; do
  echo "Marketing application images: BUILD attempt ${attempt}/3"
  if DOCKER_BUILDKIT=0 docker build --label "academy.1122.marketing.build-fingerprint=$build_fingerprint" --target api -t "${runtime_images[0]}" -f docker/Dockerfile . &&
    DOCKER_BUILDKIT=0 docker build --label "academy.1122.marketing.build-fingerprint=$build_fingerprint" --target orchestrator -t "${runtime_images[1]}" -f docker/Dockerfile . &&
    DOCKER_BUILDKIT=0 docker build --label "academy.1122.marketing.build-fingerprint=$build_fingerprint" --target admin -t "${runtime_images[2]}" -f docker/Dockerfile . &&
    all_runtime_images_current; then
    echo "Marketing application images: READY"
    exit 0
  fi
  if (( attempt < 3 )); then sleep $((attempt * 2)); fi
done

echo "Marketing application images: FAILED"
echo "Resolve Docker registry connectivity, then rerun ./scripts/setup.sh. Successful build layers will be reused."
exit 1
