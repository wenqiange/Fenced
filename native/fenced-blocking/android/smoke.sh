#!/usr/bin/env bash
# Proves on a rooted emulator that the shield works without any JS: an alarm
# starts the monitor, a fenced app gets covered, and it ends with its window.
# Usage: smoke.sh <apk> <output dir>
set -euo pipefail

APK=$1
OUT=$2
PKG=com.fenced.app
TARGET=com.android.settings
PREFS=/data/data/$PKG/shared_prefs/fenced_blocking_prefs.xml
mkdir -p "$OUT"

fail() {
  echo "FAIL: $1"
  adb shell dumpsys activity activities | grep -E "ResumedActivity" || true
  adb logcat -d | grep -iE "fenced|ForegroundService|AndroidRuntime" | tail -60 || true
  exit 1
}
resumed() { adb shell dumpsys activity activities | grep -E "(top|m)ResumedActivity"; }
monitoring() { adb shell dumpsys activity services $PKG | grep "ServiceRecord.*FenceMonitorService" >/dev/null; }
wait_for() { # description, seconds, command…
  local what=$1 left=$2
  shift 2
  until "$@"; do
    left=$((left - 1))
    [ "$left" -gt 0 ] || fail "$what"
    sleep 1
  done
  echo "ok: $what"
}
covered() { resumed | grep FenceOverlayActivity >/dev/null; }
uncovered() { ! covered; }
stopped() { ! monitoring; }
app_open() { resumed | grep "$PKG/.MainActivity" >/dev/null; }

# Writes the session as ShieldState stores it: active, one package, one window.
store() { # start ms, end ms
  adb shell "mkdir -p $(dirname $PREFS) && cat > $PREFS" <<XML
<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map>
    <boolean name="shield_active" value="true" />
    <set name="blocked_packages"><string>$TARGET</string></set>
    <string name="windows">$1,$2</string>
    <long name="paused_until_ms" value="0" />
</map>
XML
  adb shell "chown -R \$(stat -c %u:%g /data/data/$PKG) $(dirname $PREFS) && chmod 771 $(dirname $PREFS) && chmod 660 $PREFS && restorecon -R $(dirname $PREFS)"
}
# Not force-stop: that would also cancel the alarms.
kill_app() {
  adb shell 'kill -9 $(pidof '$PKG')' || true
  sleep 2
}
now() { echo $(($(adb shell date +%s) * 1000)); }

adb root && adb wait-for-device
adb install -r "$APK"
adb shell appops set $PKG GET_USAGE_STATS allow
adb shell appops set $PKG SYSTEM_ALERT_WINDOW allow
adb logcat -c

adb shell am start -W -n $PKG/.MainActivity
wait_for "the app opens" 30 app_open
sleep 15
app_open || fail "the app stays open"
adb exec-out screencap -p > "$OUT/app.png"
if adb logcat -d | grep "FATAL EXCEPTION" >/dev/null; then fail "no crash on launch"; fi

# The app is gone, as it is when a scheduled block begins.
adb shell input keyevent KEYCODE_HOME
sleep 2
kill_app
NOW=$(now)
store $((NOW + 30000)) $((NOW + 180000))
adb shell am broadcast -n $PKG/com.fenced.blocking.FenceAlarmReceiver
sleep 2
kill_app
stopped || fail "nothing runs before the block"
wait_for "the alarm starts the monitor in the background" 90 monitoring

adb shell am start -a android.settings.SETTINGS
wait_for "a fenced app is covered" 15 covered
sleep 1
adb exec-out screencap -p > "$OUT/shield.png"
adb shell input keyevent KEYCODE_BACK
wait_for "the shield returns home" 10 uncovered

wait_for "the monitor stops when the window ends" 200 stopped
adb shell am start -a android.settings.SETTINGS
sleep 4
uncovered || fail "the app opens again afterwards"
echo "ok: the app opens again afterwards"

# A distant block leaves an alarm, not a running service.
kill_app
NOW=$(now)
store $((NOW + 7200000)) $((NOW + 10800000))
adb shell am broadcast -n $PKG/com.fenced.blocking.FenceAlarmReceiver
sleep 3
stopped || fail "no service before the block"
adb shell dumpsys alarm | grep "$PKG/com.fenced.blocking.FenceAlarmReceiver" >/dev/null || fail "an alarm is set for the next block"
echo "ok: an alarm is set for the next block"
