import { useEffect } from "react";
import { AppState } from "react-native";
import { useTranslation } from "./i18n";
import { formatTime } from "./i18n/format";
import { getAppState, isAppStateHydrated, subscribeAppState } from "./local-store";
import { upcomingNotices } from "./notices";
import { scheduleNotices } from "./notifier";
import { fencedHourDisplayLabel, sessionLabel } from "./session-label";

const listeners = new Set<() => void>();

/** Call after a permission change: the store does not know about it. */
export function rescheduleNotices() {
  for (const l of listeners) l();
}

/** Headless: keeps the scheduled reminders in step with the plan. */
export function NotificationRuntime() {
  const { t: tr } = useTranslation("settings");

  useEffect(() => {
    let last = "";
    let timer: ReturnType<typeof setTimeout> | null = null;
    let queue = Promise.resolve();

    const run = (force: boolean) => {
      if (!isAppStateHydrated()) return;
      const notices = upcomingNotices(getAppState(), new Date()).map(({ kind, at, label }) => {
        const name =
          kind === "scheduleSoon" ? fencedHourDisplayLabel(label) : kind === "sessionEnd" ? sessionLabel(label) : label;
        return {
          at,
          title: tr(`notifications.notices.${kind}Title`),
          body: tr(`notifications.notices.${kind}Body`, { name, time: formatTime(new Date(at)) }),
        };
      });
      const key = JSON.stringify(notices);
      if (key === last && !force) return;
      last = key;
      // One at a time: two overlapping passes would schedule everything twice.
      queue = queue
        .then(() => scheduleNotices(notices, tr("notifications.section")))
        .catch((err) => console.warn("[notifications]", err));
    };
    const soon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => run(false), 1000);
    };
    const force = () => run(true);

    soon();
    listeners.add(force);
    const unsubscribe = subscribeAppState(soon);
    // Only a week is scheduled, so each visit extends it.
    const sub = AppState.addEventListener("change", (s) => s === "active" && force());
    return () => {
      if (timer) clearTimeout(timer);
      listeners.delete(force);
      unsubscribe();
      sub.remove();
    };
  }, [tr]);

  return null;
}
