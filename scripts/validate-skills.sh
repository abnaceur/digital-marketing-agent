#!/usr/bin/env bash
set -euo pipefail

validator="/home/abn/.codex/skills/.system/skill-creator/scripts/quick_validate.py"
for skill in skills/*; do
  python3 "$validator" "$skill"
done
