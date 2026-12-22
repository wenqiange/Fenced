import { Platform } from "react-native";
import * as Notifications from "expo-notifications";

export type NotifierPermission = "granted" | "askable" | "denied" | "unsupported";

export interface ScheduledNotice {
  at: number;
  title: string;
  body: string;
}

const CHANNEL = "reminders";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

function read(p: Notifications.NotificationPermissionsStatus): NotifierPermission {
  if (p.granted) return "granted";
  return p.canAskAgain ? "askable" : "denied";
}

export async function notifierPermission(): Promise<NotifierPermission> {
  return read(await Notifications.getPermissionsAsync());
}

export async function requestNotifierPermission(): Promise<NotifierPermission> {
  return read(await Notifications.requestPermissionsAsync());
}

/** Replaces everything scheduled before with `notices`. */
export async function scheduleNotices(notices: ScheduledNotice[], channelName: string): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  if ((await notifierPermission()) !== "granted") return;
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: channelName,
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  for (const { at, title, body } of notices) {
    await Notifications.scheduleNotificationAsync({
      content: { title, body },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
  }
}
