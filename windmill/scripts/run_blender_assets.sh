#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WIN_TEMP="$(cd /mnt/c && cmd.exe /d /c 'echo %TEMP%' | tr -d '\r')"
STAGE_LINUX="$(mktemp -d "$(wslpath -u "$WIN_TEMP")/windmill-hd2d-build.XXXXXXXX")"
trap 'rm -rf -- "$STAGE_LINUX"' EXIT
mkdir -p "$STAGE_LINUX/public/textures" "$STAGE_LINUX/public/models" "$STAGE_LINUX/scripts"

cp -r "$ROOT_DIR/public/textures/"* "$STAGE_LINUX/public/textures/"
cp "$ROOT_DIR/scripts/blender_build_models.py" "$STAGE_LINUX/scripts/blender_build_models.py"

WIN_STAGE="$(wslpath -w "$STAGE_LINUX")"
WIN_SCRIPT="$(wslpath -w "$STAGE_LINUX/scripts/blender_build_models.py")"

/mnt/e/blender.exe -b --factory-startup -P "$WIN_SCRIPT" -- "$WIN_STAGE" < /dev/null

mkdir -p "$ROOT_DIR/public/models"
cp "$STAGE_LINUX/public/models/"*.glb "$ROOT_DIR/public/models/"
