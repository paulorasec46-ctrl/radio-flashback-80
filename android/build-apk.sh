#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SDK_DIR="${ANDROID_HOME:-/opt/android-sdk}"
BUILD_TOOLS="${SDK_DIR}/build-tools/35.0.0"
ANDROID_JAR="${SDK_DIR}/platforms/android-35/android.jar"

BUILD_DIR="${SCRIPT_DIR}/build"
GEN_DIR="${BUILD_DIR}/gen"
OBJ_DIR="${BUILD_DIR}/obj"
RES_DIR="${BUILD_DIR}/res"
DEX_DIR="${BUILD_DIR}/dex"

KEYSTORE_PATH="${KEYSTORE_PATH:-$HOME/.android/radio-flashback-80.jks}"
KEY_ALIAS="${KEY_ALIAS:-radioflashback80}"
KEY_PASS="${KEY_PASS:-radioflashback80_release}"

rm -rf "${BUILD_DIR}"
mkdir -p "${GEN_DIR}" "${OBJ_DIR}" "${RES_DIR}" "${DEX_DIR}"

if [ ! -f "${KEYSTORE_PATH}" ]; then
  mkdir -p "$(dirname "${KEYSTORE_PATH}")"
  keytool -genkeypair -v \
    -keystore "${KEYSTORE_PATH}" \
    -alias "${KEY_ALIAS}" \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -storepass "${KEY_PASS}" \
    -keypass "${KEY_PASS}" \
    -dname "CN=Radio Flashback 80, OU=Radio, O=Radio Flashback 80, L=Brazil, ST=RJ, C=BR"
fi

echo "1/5 Compilando recursos Android com aapt2..."
"${BUILD_TOOLS}/aapt2" compile --dir "${SCRIPT_DIR}/res" -o "${RES_DIR}/resources.zip"

echo "2/5 Gerando R.java e APK base..."
"${BUILD_TOOLS}/aapt2" link \
  -o "${BUILD_DIR}/app-unaligned.apk" \
  -I "${ANDROID_JAR}" \
  --manifest "${SCRIPT_DIR}/AndroidManifest.xml" \
  --java "${GEN_DIR}" \
  "${RES_DIR}/resources.zip"

echo "3/5 Compilando código Java (JDK 11 bytecode para Android)..."
javac --release 11 \
  -classpath "${ANDROID_JAR}" \
  -d "${OBJ_DIR}" \
  "${GEN_DIR}/br/com/radioflashback80/app/R.java" \
  "${SCRIPT_DIR}/src/br/com/radioflashback80/app/RadioForegroundService.java" \
  "${SCRIPT_DIR}/src/br/com/radioflashback80/app/MainActivity.java"

echo "4/5 Convertendo classes para DEX com d8..."
"${BUILD_TOOLS}/d8" \
  --lib "${ANDROID_JAR}" \
  --min-api 26 \
  --output "${DEX_DIR}" \
  $(find "${OBJ_DIR}" -name '*.class')

echo "5/5 Empacotando, alinhando e assinando o APK..."
(cd "${DEX_DIR}" && zip -q -u "${BUILD_DIR}/app-unaligned.apk" classes.dex)
"${BUILD_TOOLS}/zipalign" -f -p 4 "${BUILD_DIR}/app-unaligned.apk" "${BUILD_DIR}/app-aligned.apk"
"${BUILD_TOOLS}/apksigner" sign \
  --ks "${KEYSTORE_PATH}" \
  --ks-key-alias "${KEY_ALIAS}" \
  --ks-pass "pass:${KEY_PASS}" \
  --key-pass "pass:${KEY_PASS}" \
  --out "${BUILD_DIR}/radio-flashback-80.apk" \
  "${BUILD_DIR}/app-aligned.apk"

"${BUILD_TOOLS}/apksigner" verify --verbose "${BUILD_DIR}/radio-flashback-80.apk"
ls -lh "${BUILD_DIR}/radio-flashback-80.apk"
