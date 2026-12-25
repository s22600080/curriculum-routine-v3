#!/usr/bin/env bash
# 켜져 있는 에뮬레이터에서: ① 시험용 앱으로 전체 확인 ② 실제로 올릴 앱(코드 줄인 것)이 켜지는지 확인
set -u
OUT=$1; APKS=$2; mkdir -p "$OUT"
adb root; adb wait-for-device; sleep 3 # 앱 밖에서 알림 시각을 흉내 내려면 필요하다
# 막 켜진 가상 기기는 구글 앱 갱신으로 바빠서 화면이 멈춘다. 필요 없는 것을 끄고 잠잠해질 때까지 기다린다.
adb shell settings put global hide_error_dialogs 1
for p in com.android.vending com.google.android.googlequicksearchbox com.google.android.youtube com.google.android.apps.photos; do adb shell pm disable-user --user 0 $p >/dev/null 2>&1; done
for i in $(seq 1 36); do sleep 5; l=$(adb shell cat /proc/loadavg | cut -d. -f1); [ "${l:-9}" -lt 3 ] && break; done; echo "load $l"
adb install -r "$APKS"/debug.apk || exit 1
adb reverse tcp:8000 tcp:8000
node android/test/device.mjs "$OUT"; r=$?
adb logcat -d > "$OUT/logcat.txt"
adb uninstall app.curriculum.routine >/dev/null
BT=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
keytool -genkeypair -keystore /tmp/t.jks -storepass android -alias t -keyalg RSA -validity 10 -dname CN=test 2>/dev/null
"$BT/zipalign" -f 4 "$APKS/release-unsigned.apk" /tmp/r.apk && "$BT/apksigner" sign --ks /tmp/t.jks --ks-pass pass:android /tmp/r.apk
adb logcat -c; adb install /tmp/r.apk || exit 1
adb shell am start -W -n app.curriculum.routine/.MainActivity | tee "$OUT/release-start.txt"
sleep 6
adb shell uiautomator dump /sdcard/u.xml >/dev/null; sleep 2 # 처음 읽을 때 화면 낭독용 정보가 켜진다
adb exec-out screencap -p > "$OUT/19-release.png"
adb shell uiautomator dump /sdcard/u.xml >/dev/null; adb shell cat /sdcard/u.xml > "$OUT/release-ui.xml"
adb logcat -d -b crash > "$OUT/release-crash.txt"
say() { echo "$1" | tee -a "$OUT/report.txt"; }
if grep -q "커리큘럼 루틴" "$OUT/release-ui.xml"; then say "통과  올릴 앱이 켜진다"; else say "실패  올릴 앱의 첫 화면"; r=1; fi
if grep -q "app.curriculum.routine" "$OUT/release-crash.txt"; then say "실패  올릴 앱이 꺼졌다"; r=1; fi
exit $r
