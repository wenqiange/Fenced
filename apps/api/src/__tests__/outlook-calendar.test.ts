import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildOutlookAuthUrl,
  OutlookApiError,
  timingFromOutlook,
  timingToOutlook,
} from "../integrations/outlook-calendar";

test("buildOutlookAuthUrl builds Microsoft v2 authorize URL with required params", () => {
  const url = new URL(
    buildOutlookAuthUrl(
      {
        clientId: "client-abc",
        clientSecret: "secret-xyz",
        tenant: "common",
        redirectUri: "https://api.fenced.app/oauth/outlook/calendar/callback",
      },
      "signed-state-123"
    )
  );
  assert.equal(url.origin, "https://login.microsoftonline.com");
  assert.equal(url.pathname, "/common/oauth2/v2.0/authorize");
  assert.equal(url.searchParams.get("client_id"), "client-abc");
  assert.equal(url.searchParams.get("state"), "signed-state-123");
  assert.ok(url.searchParams.get("scope")?.includes("Calendars.ReadWrite"));
  assert.ok(url.searchParams.get("scope")?.includes("offline_access"));
});

test("timingFromOutlook and timingToOutlook round-trip timed and all-day events", () => {
  const timed = timingFromOutlook({
    id: "e1",
    isAllDay: false,
    start: { dateTime: "2026-12-21T14:00:00", timeZone: "UTC" },
    end: { dateTime: "2026-12-21T15:30:00", timeZone: "UTC" },
  });
  assert.ok(timed);
  assert.equal(timed.allDay, false);
  assert.equal(timed.startAt.toISOString(), "2026-12-21T14:00:00.000Z");
  assert.equal(timed.endAt.toISOString(), "2026-12-21T15:30:00.000Z");

  const outTimed = timingToOutlook(timed);
  assert.equal(outTimed.isAllDay, false);
  assert.equal(outTimed.start.dateTime, "2026-12-21T14:00:00.000");

  const outAllDay = timingToOutlook({
    startAt: new Date("2026-12-21T00:00:00.000Z"),
    endAt: new Date("2026-12-21T00:00:00.000Z"),
    allDay: true,
  });
  assert.equal(outAllDay.isAllDay, true);
  assert.equal(outAllDay.start.dateTime, "2026-12-21T00:00:00");
  assert.equal(outAllDay.end.dateTime, "2026-12-22T00:00:00");
});

test("OutlookApiError classifies auth revocation, delta expiry, and rate limits", () => {
  assert.equal(new OutlookApiError(401, "unauthorized").isAuthRevoked, true);
  assert.equal(new OutlookApiError(403, "forbidden").isAuthRevoked, false);
  assert.equal(new OutlookApiError(410, "gone").isSyncTokenExpired, true);
  assert.equal(new OutlookApiError(429, "throttled").isRateLimited, true);
  assert.equal(new OutlookApiError(503, "busy").isRateLimited, true);
});
