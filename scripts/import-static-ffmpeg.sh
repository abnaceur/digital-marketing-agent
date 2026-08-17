#!/usr/bin/env bash
set -euo pipefail

repository="mwader/static-ffmpeg"
version="7.1.1"
target_image="${repository}:${version}"

case "$(uname -m)" in
  x86_64) architecture=amd64 ;;
  aarch64 | arm64) architecture=arm64 ;;
  *)
    echo "Static FFmpeg fallback: UNSUPPORTED ARCHITECTURE ($(uname -m))"
    exit 1
    ;;
esac

work_dir="$(mktemp -d /tmp/1122-static-ffmpeg.XXXXXX)"
trap 'rm -rf "$work_dir"' EXIT

echo "Static FFmpeg fallback: FETCH MANIFEST (${version}-${architecture})"
curl -fsS --retry 4 --retry-all-errors --connect-timeout 15 --max-time 120 \
  "https://auth.docker.io/token?service=registry.docker.io&scope=repository:${repository}:pull" \
  > "$work_dir/auth.json"
registry_token="$(node -e 'const fs=require("node:fs"); const value=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); if(!value.token) process.exit(1); process.stdout.write(value.token)' "$work_dir/auth.json")"

curl -fsS --retry 4 --retry-all-errors --connect-timeout 15 --max-time 120 \
  -H "Authorization: Bearer $registry_token" \
  -H 'Accept: application/vnd.docker.distribution.manifest.v2+json' \
  "https://registry-1.docker.io/v2/${repository}/manifests/${version}-${architecture}" \
  > "$work_dir/manifest.json"

layer_digest="$(node -e '
  const fs=require("node:fs");
  const value=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));
  if (!Array.isArray(value.layers) || value.layers.length !== 1 || !value.layers[0].digest?.startsWith("sha256:")) process.exit(1);
  process.stdout.write(value.layers[0].digest);
' "$work_dir/manifest.json")"

echo "Static FFmpeg fallback: DOWNLOAD VERIFIED LAYER"
expected_digest="${layer_digest#sha256:}"
layer_archive="/tmp/1122-static-ffmpeg-${expected_digest}.tar.gz"
download_complete=false
if [[ -f "$layer_archive" ]] && [[ "$(sha256sum "$layer_archive" | cut -d' ' -f1)" == "$expected_digest" ]]; then
  download_complete=true
fi
for attempt in 1 2 3 4 5 6 7 8; do
  if [[ "$download_complete" == true ]]; then break; fi
  existing_bytes="$(stat -c '%s' "$layer_archive" 2>/dev/null || echo 0)"
  echo "Static FFmpeg fallback: LAYER attempt ${attempt}/8 (resuming from ${existing_bytes} bytes)"
  if curl -fLSs --connect-timeout 15 --max-time 300 --speed-limit 1024 --speed-time 45 \
    --continue-at - \
    -H "Authorization: Bearer $registry_token" \
    "https://registry-1.docker.io/v2/${repository}/blobs/${layer_digest}" \
    -o "$layer_archive"; then
    download_complete=true
  fi
done
if [[ "$download_complete" != true ]]; then
  echo "Static FFmpeg fallback: FAILED (layer download incomplete; partial file retained for retry)"
  exit 1
fi

actual_digest="$(sha256sum "$layer_archive" | cut -d' ' -f1)"
if [[ "$actual_digest" != "$expected_digest" ]]; then
  echo "Static FFmpeg fallback: FAILED (layer digest mismatch)"
  rm -f "$layer_archive"
  exit 1
fi

docker import "$layer_archive" "$target_image" >/dev/null
docker run --rm --entrypoint /ffmpeg "$target_image" -version 2>/dev/null | head -n 1 | grep -q 'ffmpeg version 7.1.1'
docker run --rm --entrypoint /ffprobe "$target_image" -version 2>/dev/null | head -n 1 | grep -q 'ffprobe version 7.1.1'
rm -f "$layer_archive"
echo "Static FFmpeg fallback: READY ($target_image)"
