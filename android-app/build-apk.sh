#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SDK_DIR="${ANDROID_SDK_ROOT:-/data/data/com.termux/files/home/android-sdk}"
BUILD_TOOLS_DIR="${SDK_DIR}/build-tools/34.0.0"
PLATFORM_JAR="${SDK_DIR}/platforms/android-34/android.jar"
AAPT2_BIN="${AAPT2_BIN:-$(command -v aapt2 || true)}"

BUILD_DIR="${APP_DIR}/build"
RES_COMPILED_DIR="${BUILD_DIR}/compiled_res"
GEN_JAVA_DIR="${BUILD_DIR}/gen"
CLASSES_DIR="${BUILD_DIR}/classes"
DEX_DIR="${BUILD_DIR}/dex"
KEYSTORE="${BUILD_DIR}/debug.keystore"
RES_APK="${BUILD_DIR}/resources.ap_"
UNALIGNED_APK="${BUILD_DIR}/ai-todo-unaligned.apk"
ALIGNED_APK="${BUILD_DIR}/ai-todo-aligned.apk"
SIGNED_APK="${BUILD_DIR}/ai-todo.apk"

if [ -z "$AAPT2_BIN" ] || [ ! -x "$AAPT2_BIN" ]; then
  echo "[build-apk] Error: runnable aapt2 binary not found in PATH." >&2
  exit 1
fi
if [ ! -f "$PLATFORM_JAR" ]; then
  echo "[build-apk] Error: android.jar not found at $PLATFORM_JAR" >&2
  exit 1
fi
if [ ! -f "${BUILD_TOOLS_DIR}/lib/d8.jar" ] || [ ! -f "${BUILD_TOOLS_DIR}/lib/apksigner.jar" ]; then
  echo "[build-apk] Error: d8.jar or apksigner.jar not found in ${BUILD_TOOLS_DIR}/lib" >&2
  exit 1
fi

rm -rf "$RES_COMPILED_DIR" "$GEN_JAVA_DIR" "$CLASSES_DIR" "$DEX_DIR"
mkdir -p "$RES_COMPILED_DIR" "$GEN_JAVA_DIR" "$CLASSES_DIR" "$DEX_DIR"

echo "[1/6] Compiling Android resources with aapt2..."
"$AAPT2_BIN" compile --dir "${APP_DIR}/res" -o "${RES_COMPILED_DIR}/res.zip"

echo "[2/6] Linking resources and generating R.java..."
"$AAPT2_BIN" link \
  -o "$RES_APK" \
  -I "$PLATFORM_JAR" \
  --manifest "${APP_DIR}/AndroidManifest.xml" \
  --java "$GEN_JAVA_DIR" \
  --min-sdk-version 26 \
  --target-sdk-version 34 \
  --version-code 1 \
  --version-name "1.0.0" \
  --auto-add-overlay \
  "${RES_COMPILED_DIR}/res.zip"

echo "[3/6] Compiling Java sources..."
mapfile -t JAVA_FILES < <(find "${APP_DIR}/src" "$GEN_JAVA_DIR" -name "*.java" | sort)
javac \
  --release 8 \
  -cp "$PLATFORM_JAR" \
  -d "$CLASSES_DIR" \
  "${JAVA_FILES[@]}"

echo "[4/6] Converting bytecode to classes.dex with D8..."
mapfile -t CLASS_FILES < <(find "$CLASSES_DIR" -name "*.class" | sort)
java -cp "${BUILD_TOOLS_DIR}/lib/d8.jar" com.android.tools.r8.D8 \
  --min-api 26 \
  --lib "$PLATFORM_JAR" \
  --output "$DEX_DIR" \
  "${CLASS_FILES[@]}"

echo "[5/6] Packaging APK with 4-byte aligned uncompressed resources.arsc..."
python3 - "$RES_APK" "${DEX_DIR}/classes.dex" "$ALIGNED_APK" <<'PYEOF'
import os
import struct
import sys
import zipfile

res_apk_path, dex_path, out_apk_path = sys.argv[1], sys.argv[2], sys.argv[3]

def add_aligned_entry(out_zf, name, data, compress_type, align=4):
    zinfo = zipfile.ZipInfo(name)
    zinfo.date_time = (2026, 1, 1, 0, 0, 0)
    zinfo.compress_type = compress_type
    zinfo.external_attr = 0o644 << 16
    if compress_type == zipfile.ZIP_STORED and align > 1:
        # Compute local header size: 30 bytes + len(filename)
        current_offset = out_zf.fp.tell()
        header_base = 30 + len(name.encode("utf-8"))
        # Extra field format: 2-byte ID (0xFFFF) + 2-byte len + padding bytes
        rem = (current_offset + header_base) % align
        if rem != 0:
            pad_len = align - rem
            if pad_len < 4:
                pad_len += align
            zinfo.extra = struct.pack("<HH", 0xFFFF, pad_len - 4) + b"\x00" * (pad_len - 4)
    out_zf.writestr(zinfo, data)

with zipfile.ZipFile(res_apk_path, "r") as in_zf, zipfile.ZipFile(out_apk_path, "w") as out_zf:
    for info in in_zf.infolist():
        data = in_zf.read(info.filename)
        # Keep resources.arsc uncompressed & 4-byte aligned (required on Android 11+ / targetSdk 30+)
        if info.filename == "resources.arsc":
            add_aligned_entry(out_zf, info.filename, data, zipfile.ZIP_STORED, align=4)
        else:
            ctype = zipfile.ZIP_STORED if info.compress_type == zipfile.ZIP_STORED else zipfile.ZIP_DEFLATED
            add_aligned_entry(out_zf, info.filename, data, ctype, align=4 if ctype == zipfile.ZIP_STORED else 1)

    with open(dex_path, "rb") as f:
        dex_data = f.read()
    add_aligned_entry(out_zf, "classes.dex", dex_data, zipfile.ZIP_DEFLATED, align=1)
PYEOF

echo "[6/6] Signing APK..."
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair \
    -v \
    -keystore "$KEYSTORE" \
    -storepass android \
    -keypass android \
    -alias androiddebugkey \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -dname "CN=AI To-Do Local,OU=Local,O=AI-ToDo,L=Local,S=Local,C=US" >/dev/null 2>&1
fi

java -jar "${BUILD_TOOLS_DIR}/lib/apksigner.jar" sign \
  --ks "$KEYSTORE" \
  --ks-pass pass:android \
  --ks-key-alias androiddebugkey \
  --key-pass pass:android \
  --out "$SIGNED_APK" \
  "$ALIGNED_APK"

java -jar "${BUILD_TOOLS_DIR}/lib/apksigner.jar" verify --verbose "$SIGNED_APK"

cp -f "$SIGNED_APK" "${APP_DIR}/ai-todo.apk"
if [ -d "/data/data/com.termux/files/home/storage/downloads" ]; then
  cp -f "$SIGNED_APK" "/data/data/com.termux/files/home/storage/downloads/ai-todo.apk" 2>/dev/null || true
fi

echo ""
echo "[build-apk] Done! Signed APK:"
ls -lh "$SIGNED_APK" "${APP_DIR}/ai-todo.apk"
if [ -f "/data/data/com.termux/files/home/storage/downloads/ai-todo.apk" ]; then
  ls -lh "/data/data/com.termux/files/home/storage/downloads/ai-todo.apk"
fi
