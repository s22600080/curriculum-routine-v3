#!/usr/bin/env bash
# 서명: android/sign.sh 키파일 비밀번호파일 서명안된.aab 결과.aab [서명안된.apk 결과.apk]
# 키와 비밀번호는 절대 저장소에 올리지 않는다.
set -euo pipefail
cp "$3" "$4"
jarsigner -keystore "$1" -storepass:file "$2" -digestalg SHA-256 -sigalg SHA256withRSA "$4" upload >/dev/null
jarsigner -verify "$4" | head -2
if [ $# -ge 6 ]; then
  zipalign -f 4 "$5" "$6"
  apksigner sign --ks "$1" --ks-key-alias upload --ks-pass "file:$2" "$6"
  apksigner verify --print-certs "$6" | head -3
fi
