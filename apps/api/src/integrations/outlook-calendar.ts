/**
 * Thin Microsoft Graph Calendar v1.0 client over `fetch` (Phase 5c).
 *
 * Mirrors `google-calendar.ts` so two-way Outlook Calendar sync shares the
 * same `calendar_connections` table, AES-256-GCM token storage, and lease lock.
 */

const GRAPH_API = "https://graph.microsoft.com/v1.0";

export const OUTLOOK_SCOPES = [
  "Calendars.ReadWrite",
  "User.Read",
  "offline_access",
  "openid",
  "email",
];

export interface OutlookOAuthConfig {
  clientId: string;
  clientSecret: string;
  tenant: string;
  redirectUri: string;
}

export class OutlookApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body?: unknown
  ) {
    super(message);
    this.name = "OutlookApiError";
  }

  /** Microsoft Graph returns 410 GONE when a deltaLink has expired. */
  get isSyncTokenExpired(): boolean {
    return this.status === 410;
  }

  get isAuthRevoked(): boolean {
    return this.status === 401;
  }

  get isRateLimited(): boolean {
    return this.status === 429 || this.status === 503;
  }
}

export function outlookOAuthConfig(): OutlookOAuthConfig | null {
  const clientId = process.env.OUTLOOK_CALENDAR_CLIENT_ID;
  const clientSecret = process.env.OUTLOOK_CALENDAR_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;

  const tenant = process.env.OUTLOOK_CALENDAR_TENANT ?? "common";
  const base = (process.env.API_PUBLIC_URL ?? "http://localhost:3001").replace(
    /\/$/,
    ""
  );
  return {
    clientId,
    clientSecret,
    tenant,
    redirectUri:
      process.env.OUTLOOK_CALENDAR_REDIRECT_URI ??
      `${base}/oauth/outlook/calendar/callback`,
  };
}

export function buildOutlookAuthUrl(
  config: OutlookOAuthConfig,
  state: string
): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    response_mode: "query",
    scope: OUTLOOK_SCOPES.join(" "),
    prompt: "consent",
    state,
  });
  return `https://login.microsoftonline.com/${encodeURIComponent(config.tenant)}/oauth2/v2.0/authorize?${params.toString()}`;
}

async function readError(response: Response): Promise<OutlookApiError> {
  let body: unknown;
  let message = response.statusText;
  try {
    body = await response.json();
    const err = (body as { error?: unknown }).error;
    if (typeof err === "string") message = err;
    else if (err && typeof err === "object") {
      message = String((err as { message?: unknown }).message ?? message);
    }
  } catch {
    /* non-JSON body */
  }
  return new OutlookApiError(response.status, message, body);
}

export interface OutlookTokens {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date;
  scope: string | null;
}

async function postToken(
  config: OutlookOAuthConfig,
  params: Record<string, string>
): Promise<OutlookTokens> {
  const url = `https://login.microsoftonline.com/${encodeURIComponent(config.tenant)}/oauth2/v2.0/token`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      ...params,
    }),
  });
  if (!response.ok) throw await readError(response);
  const payload = (await response.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    scope?: string;
  };
  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token ?? null,
    expiresAt: new Date(Date.now() + payload.expires_in * 1000),
    scope: payload.scope ?? null,
  };
}

export function exchangeOutlookCode(
  config: OutlookOAuthConfig,
  code: string
): Promise<OutlookTokens> {
  return postToken(config, {
    grant_type: "authorization_code",
    code,
    redirect_uri: config.redirectUri,
    scope: OUTLOOK_SCOPES.join(" "),
  });
}

export function refreshOutlookAccessToken(
  config: OutlookOAuthConfig,
  refreshToken: string
): Promise<OutlookTokens> {
  return postToken(config, {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    scope: OUTLOOK_SCOPES.join(" "),
  });
}

async function callGraph<T>(
  accessToken: string,
  pathOrUrl: string,
  init: RequestInit = {}
): Promise<T> {
  const url = pathOrUrl.startsWith("https://")
    ? pathOrUrl
    : `${GRAPH_API}${pathOrUrl}`;
  const response = await fetch(url, {
    ...init,
    headers: {
      authorization: `Bearer ${accessToken}`,
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...init.headers,
    },
  });
  if (!response.ok) throw await readError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export async function fetchOutlookAccountEmail(
  accessToken: string
): Promise<string | null> {
  const me = await callGraph<{ mail?: string; userPrincipalName?: string }>(
    accessToken,
    "/me?$select=mail,userPrincipalName"
  );
  return me.mail ?? me.userPrincipalName ?? null;
}

export interface OutlookCalendarSummary {
  id: string;
  name: string;
  isDefaultCalendar: boolean;
}

export async function listOutlookCalendars(
  accessToken: string
): Promise<OutlookCalendarSummary[]> {
  const res = await callGraph<{
    value?: Array<{ id: string; name?: string; isDefaultCalendar?: boolean }>;
  }>(accessToken, "/me/calendars?$select=id,name,isDefaultCalendar");
  return (res.value ?? []).map((c) => ({
    id: c.id,
    name: c.name ?? "Calendar",
    isDefaultCalendar: Boolean(c.isDefaultCalendar),
  }));
}

export interface OutlookEvent {
  id: string;
  subject?: string;
  bodyPreview?: string;
  isAllDay?: boolean;
  start?: { dateTime: string; timeZone: string };
  end?: { dateTime: string; timeZone: string };
  "@removed"?: { reason?: string };
  "@odata.etag"?: string;
}

export interface ListOutlookEventsResult {
  events: OutlookEvent[];
  nextPageUrl: string | null;
  nextDeltaLink: string | null;
}

export async function listOutlookEventsDelta(
  accessToken: string,
  options: {
    calendarId: string;
    deltaLink?: string | null;
    nextPageUrl?: string | null;
    startDateTime?: Date;
    endDateTime?: Date;
  }
): Promise<ListOutlookEventsResult> {
  let pathOrUrl: string;
  if (options.nextPageUrl) {
    pathOrUrl = options.nextPageUrl;
  } else if (options.deltaLink) {
    pathOrUrl = options.deltaLink;
  } else {
    const start = (options.startDateTime ?? new Date(Date.now() - 30 * 86_400_000)).toISOString();
    const end = (options.endDateTime ?? new Date(Date.now() + 180 * 86_400_000)).toISOString();
    const params = new URLSearchParams({
      startDateTime: start,
      endDateTime: end,
    });
    pathOrUrl = `/me/calendars/${encodeURIComponent(options.calendarId)}/calendarView/delta?${params.toString()}`;
  }

  const payload = await callGraph<{
    value?: OutlookEvent[];
    "@odata.nextLink"?: string;
    "@odata.deltaLink"?: string;
  }>(accessToken, pathOrUrl, {
    headers: { Prefer: 'outlook.timezone="UTC"' },
  });

  return {
    events: payload.value ?? [],
    nextPageUrl: payload["@odata.nextLink"] ?? null,
    nextDeltaLink: payload["@odata.deltaLink"] ?? null,
  };
}

export async function createOutlookEvent(
  accessToken: string,
  calendarId: string,
  event: Partial<OutlookEvent>
): Promise<OutlookEvent> {
  return callGraph<OutlookEvent>(
    accessToken,
    `/me/calendars/${encodeURIComponent(calendarId)}/events`,
    { method: "POST", body: JSON.stringify(event) }
  );
}

export async function patchOutlookEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
  event: Partial<OutlookEvent>
): Promise<OutlookEvent> {
  return callGraph<OutlookEvent>(
    accessToken,
    `/me/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    { method: "PATCH", body: JSON.stringify(event) }
  );
}

export async function deleteOutlookEvent(
  accessToken: string,
  calendarId: string,
  eventId: string
): Promise<void> {
  try {
    await callGraph<void>(
      accessToken,
      `/me/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
      { method: "DELETE" }
    );
  } catch (err) {
    if (err instanceof OutlookApiError && (err.status === 404 || err.status === 410)) {
      return;
    }
    throw err;
  }
}

/* ------------------------------------------------------------- conversions */

function parseGraphDateTime(dt: { dateTime: string; timeZone: string }): Date {
  // When `Prefer: outlook.timezone="UTC"` is sent, Graph returns naive ISO
  // timestamps in UTC without a trailing `Z`.
  const raw = dt.dateTime.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(dt.dateTime)
    ? dt.dateTime
    : `${dt.dateTime}Z`;
  return new Date(raw);
}

export function timingFromOutlook(event: OutlookEvent): {
  startAt: Date;
  endAt: Date;
  allDay: boolean;
} | null {
  if (!event.start?.dateTime || !event.end?.dateTime) return null;
  const startAt = parseGraphDateTime(event.start);
  const endAt = parseGraphDateTime(event.end);
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
    return null;
  }
  return {
    startAt,
    endAt,
    allDay: Boolean(event.isAllDay),
  };
}

export function timingToOutlook(event: {
  startAt: Date;
  endAt: Date;
  allDay: boolean;
}): {
  isAllDay: boolean;
  start: { dateTime: string; timeZone: string };
  end: { dateTime: string; timeZone: string };
} {
  if (event.allDay) {
    const startDay = event.startAt.toISOString().slice(0, 10);
    let endDay = event.endAt.toISOString().slice(0, 10);
    if (endDay <= startDay) {
      const next = new Date(`${startDay}T00:00:00.000Z`);
      next.setUTCDate(next.getUTCDate() + 1);
      endDay = next.toISOString().slice(0, 10);
    }
    return {
      isAllDay: true,
      start: { dateTime: `${startDay}T00:00:00`, timeZone: "UTC" },
      end: { dateTime: `${endDay}T00:00:00`, timeZone: "UTC" },
    };
  }
  return {
    isAllDay: false,
    start: { dateTime: event.startAt.toISOString().replace(/Z$/, ""), timeZone: "UTC" },
    end: { dateTime: event.endAt.toISOString().replace(/Z$/, ""), timeZone: "UTC" },
  };
}
