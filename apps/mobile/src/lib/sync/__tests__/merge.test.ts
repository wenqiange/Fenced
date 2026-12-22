import { test } from "node:test";
import assert from "node:assert/strict";
import { dropTwins, fetchAllCursorPages, fetchAllPages, fetchAllPagesChecked, mergeRemote } from "../merge";

interface L {
  id: string;
  remoteId: string | null;
  updatedAt: string;
  title: string;
  day?: number;
}
interface R {
  id: string;
  title: string;
  updatedAt: string;
}

const map = (r: R, e: L | undefined): L => ({
  id: e?.id ?? `remote-${r.id}`,
  remoteId: r.id,
  updatedAt: r.updatedAt,
  title: r.title,
});

const base = {
  hasPendingUpsert: () => false,
  pendingDeletes: new Set<string>(),
  map,
  remoteUpdatedAt: (r: R) => r.updatedAt,
};

test("remote changes apply and keep the local id", () => {
  const { rows } = mergeRemote<L, R>({
    ...base,
    local: [{ id: "a", remoteId: "1", updatedAt: "2026-01-01T00:00:00Z", title: "old" }],
    remote: [{ id: "1", title: "new", updatedAt: "2026-01-02T00:00:00Z" }],
  });
  assert.deepEqual(rows.map((r) => [r.id, r.title]), [["a", "new"]]);
});

test("pending local edits win over the pull", () => {
  const { rows } = mergeRemote<L, R>({
    ...base,
    hasPendingUpsert: (id) => id === "a",
    local: [{ id: "a", remoteId: "1", updatedAt: "2026-01-01T00:00:00Z", title: "mine" }],
    remote: [{ id: "1", title: "theirs", updatedAt: "2026-01-05T00:00:00Z" }],
  });
  assert.equal(rows[0].title, "mine");
});

test("newer local copy wins and is pushed back", () => {
  const local = { id: "a", remoteId: "1", updatedAt: "2026-01-09T00:00:00Z", title: "mine" };
  const r = mergeRemote<L, R>({
    ...base,
    local: [local],
    remote: [{ id: "1", title: "theirs", updatedAt: "2026-01-05T00:00:00Z" }],
  });
  assert.equal(r.rows[0].title, "mine");
  assert.deepEqual(r.pushBack, [local]);
});

test("locally deleted rows do not resurrect", () => {
  const { rows } = mergeRemote<L, R>({
    ...base,
    pendingDeletes: new Set(["1"]),
    local: [],
    remote: [{ id: "1", title: "zombie", updatedAt: "2026-01-05T00:00:00Z" }],
  });
  assert.equal(rows.length, 0);
});

test("unsynced rows are kept; rows deleted elsewhere are dropped unless out of scope", () => {
  const { rows } = mergeRemote<L, R>({
    ...base,
    inScope: (l) => (l.day ?? 0) < 10,
    local: [
      { id: "new", remoteId: null, updatedAt: "", title: "offline" },
      { id: "gone", remoteId: "2", updatedAt: "", title: "deleted on web", day: 1 },
      { id: "far", remoteId: "3", updatedAt: "", title: "outside range", day: 40 },
    ],
    remote: [],
  });
  assert.deepEqual(rows.map((r) => r.id).sort(), ["far", "new"]);
});

test("fetchAllPages drains past 100 rows", async () => {
  const data = Array.from({ length: 230 }, (_, i) => i);
  const all = await fetchAllPages(async (offset, limit) => data.slice(offset, offset + limit));
  assert.equal(all.length, 230);
});

test("fetchAllPagesChecked flags truncation when maxPages is reached", async () => {
  const data = Array.from({ length: 50 }, (_, i) => i);
  const capped = await fetchAllPagesChecked(
    async (offset, limit) => data.slice(offset, offset + limit),
    10,
    3,
  );
  assert.equal(capped.rows.length, 30);
  assert.equal(capped.truncated, true);

  const full = await fetchAllPagesChecked(
    async (offset, limit) => data.slice(offset, offset + limit),
    10,
    10,
  );
  assert.equal(full.rows.length, 50);
  assert.equal(full.truncated, false);
});

test("mergeRemote skips delete inference when pull is truncated", () => {
  const { rows } = mergeRemote<L, R>({
    ...base,
    truncated: true,
    local: [
      { id: "a", remoteId: "1", updatedAt: "2026-01-01T00:00:00Z", title: "page-1" },
      { id: "b", remoteId: "2", updatedAt: "2026-01-01T00:00:00Z", title: "beyond-cap" },
    ],
    remote: [{ id: "1", title: "page-1-updated", updatedAt: "2026-01-02T00:00:00Z" }],
  });
  assert.deepEqual(
    rows.map((r) => [r.id, r.title]).sort(),
    [
      ["a", "page-1-updated"],
      ["b", "beyond-cap"],
    ],
  );
});

test("mergeRemote adopts in-flight creates via pendingCreates without duplicating", () => {
  const { rows } = mergeRemote<L, R>({
    ...base,
    hasPendingUpsert: () => false,
    pendingCreates: new Map([["client-uuid-1", "local-1"]]),
    local: [{ id: "local-1", remoteId: null, updatedAt: "2026-01-01T00:00:00Z", title: "draft" }],
    remote: [{ id: "client-uuid-1", title: "draft", updatedAt: "2026-01-01T00:00:01Z" }],
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, "local-1");
  assert.equal(rows[0].remoteId, "client-uuid-1");
});

test("mergeRemote preserves pending local edits on an adopted in-flight create", () => {
  const { rows } = mergeRemote<L, R>({
    ...base,
    hasPendingUpsert: (id) => id === "local-1",
    pendingCreates: new Map([["client-uuid-1", "local-1"]]),
    local: [{ id: "local-1", remoteId: null, updatedAt: "2026-01-01T00:00:05Z", title: "edited-while-in-flight" }],
    remote: [{ id: "client-uuid-1", title: "initial", updatedAt: "2026-01-01T00:00:01Z" }],
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, "local-1");
  assert.equal(rows[0].title, "edited-while-in-flight");
});

test("fetchAllCursorPages drains keyset pages and flags truncation at maxPages", async () => {
  const items = Array.from({ length: 25 }, (_, i) => ({ id: `id-${i}` }));
  const full = await fetchAllCursorPages<{ id: string }, number>(
    async (cursor, limit) => {
      const start = cursor ?? 0;
      const slice = items.slice(start, start + limit);
      const next = start + slice.length < items.length ? start + slice.length : null;
      return { items: slice, nextCursor: next };
    },
    10,
    5,
  );
  assert.equal(full.rows.length, 25);
  assert.equal(full.truncated, false);

  const capped = await fetchAllCursorPages<{ id: string }, number>(
    async (cursor, limit) => {
      const start = cursor ?? 0;
      const slice = items.slice(start, start + limit);
      const next = start + slice.length < items.length ? start + slice.length : null;
      return { items: slice, nextCursor: next };
    },
    10,
    2,
  );
  assert.equal(capped.rows.length, 20);
  assert.equal(capped.truncated, true);
});

test("dropTwins keeps the server row, then the lowest id, in place", () => {
  const rows = [
    { remoteId: null, name: "a" },
    { remoteId: "r2", name: "a" },
    { remoteId: "r1", name: "a" },
    { remoteId: null, name: "b" },
  ];
  assert.deepEqual(dropTwins(rows, (r) => r.name), [rows[2], rows[3]]);
});
