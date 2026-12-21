import caCalendar from "./locales/ca/calendar.json";
import caCommon from "./locales/ca/common.json";
import caInsights from "./locales/ca/insights.json";
import caMetrics from "./locales/ca/metrics.json";
import caOnboarding from "./locales/ca/onboarding.json";
import caRooms from "./locales/ca/rooms.json";
import caSession from "./locales/ca/session.json";
import caSettings from "./locales/ca/settings.json";
import caTasks from "./locales/ca/tasks.json";
import caToday from "./locales/ca/today.json";
import enCalendar from "./locales/en/calendar.json";
import enCommon from "./locales/en/common.json";
import enInsights from "./locales/en/insights.json";
import enMetrics from "./locales/en/metrics.json";
import enOnboarding from "./locales/en/onboarding.json";
import enRooms from "./locales/en/rooms.json";
import enSession from "./locales/en/session.json";
import enSettings from "./locales/en/settings.json";
import enTasks from "./locales/en/tasks.json";
import enToday from "./locales/en/today.json";
import esCalendar from "./locales/es/calendar.json";
import esCommon from "./locales/es/common.json";
import esInsights from "./locales/es/insights.json";
import esMetrics from "./locales/es/metrics.json";
import esOnboarding from "./locales/es/onboarding.json";
import esRooms from "./locales/es/rooms.json";
import esSession from "./locales/es/session.json";
import esSettings from "./locales/es/settings.json";
import esTasks from "./locales/es/tasks.json";
import esToday from "./locales/es/today.json";
import type { Language } from "./language";

/** English is the source catalog: its shape types every key and the other languages must match it. */
const en = {
  common: enCommon,
  today: enToday,
  tasks: enTasks,
  session: enSession,
  calendar: enCalendar,
  insights: enInsights,
  settings: enSettings,
  onboarding: enOnboarding,
  rooms: enRooms,
  metrics: enMetrics,
};

export type Catalog = typeof en;

export const resources: Record<Language, Catalog> = {
  en,
  es: {
    common: esCommon,
    today: esToday,
    tasks: esTasks,
    session: esSession,
    calendar: esCalendar,
    insights: esInsights,
    settings: esSettings,
    onboarding: esOnboarding,
    rooms: esRooms,
    metrics: esMetrics,
  },
  ca: {
    common: caCommon,
    today: caToday,
    tasks: caTasks,
    session: caSession,
    calendar: caCalendar,
    insights: caInsights,
    settings: caSettings,
    onboarding: caOnboarding,
    rooms: caRooms,
    metrics: caMetrics,
  },
};
