import type { NotifierPermission, ScheduledNotice } from "./notifier";

// Phone browsers only show notifications sent by a service worker, which the
// web app does not have.
const supported =
  typeof Notification !== "undefined" && !/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);

const STATES = { granted: "granted", denied: "denied", default: "askable" } as const;

export async function notifierPermission(): Promise<NotifierPermission> {
  return supported ? STATES[Notification.permission] : "unsupported";
}

export async function requestNotifierPermission(): Promise<NotifierPermission> {
  return supported ? STATES[await Notification.requestPermission()] : "unsupported";
}

/** Longer timeouts overflow and fire at once. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;
let timers: ReturnType<typeof setTimeout>[] = [];

/** Replaces everything scheduled before; they only fire while the tab is open. */
export async function scheduleNotices(notices: ScheduledNotice[], _channelName: string): Promise<void> {
  timers.forEach(clearTimeout);
  timers = [];
  if ((await notifierPermission()) !== "granted") return;
  timers = notices
    .map((n) => ({ ...n, wait: n.at - Date.now() }))
    .filter((n) => n.wait <= MAX_TIMEOUT_MS)
    .map((n) => setTimeout(() => new Notification(n.title, { body: n.body, icon: "/icon-192.png" }), n.wait));
}
