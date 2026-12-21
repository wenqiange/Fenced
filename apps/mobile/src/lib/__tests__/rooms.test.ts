import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { refreshDemoRoom } from "../rooms";
import type { LocalCircle, LocalCircleMember } from "../local-store";

const member = (id: string, focusing: boolean, subject?: string): LocalCircleMember => ({
  id,
  userId: `u-${id}`,
  displayName: id,
  avatarSeed: id,
  isFocusing: focusing,
  currentSubject: subject ?? null,
});

// A stored install from before demo labelling: invented headline numbers.
const storedRoom: LocalCircle = {
  id: "fenced-global-library",
  name: "Biblioteca Global Silenciosa",
  inviteCode: "GLOBAL-24",
  circleFocusMinutes: 14250,
  activeCount: 14,
  totalMembers: 840,
  focusingSubjects: ["Matemáticas", "Derecho"],
  members: [
    member("gm-1", true, "Biología Celular"),
    member("gm-2", true, "Física Cuántica"),
    member("gm-3", true, "Historia de España"),
    member("gm-4", true, "Álgebra Lineal"),
    member("gm-5", false),
  ],
};

describe("demo room migration", () => {
  it("a stored seeded room gets the demo flag and member-derived counts", () => {
    const refreshed = refreshDemoRoom(storedRoom);
    assert.equal(refreshed.demo, true);
    assert.equal(refreshed.activeCount, 4);
    assert.equal(refreshed.totalMembers, 5);
    assert.deepEqual(refreshed.focusingSubjects, ["Biología Celular", "Física Cuántica", "Historia de España", "Álgebra Lineal"]);
    // The stored 14,250 "focused" minutes are invented — nothing credits this
    // room with real sessions — so the reset drops them to zero.
    assert.equal(refreshed.circleFocusMinutes, 0);
  });

  it("other rooms are left untouched", () => {
    const mine: LocalCircle = {
      id: "my-circle",
      name: "2n Batxillerat",
      inviteCode: "BATX26",
      circleFocusMinutes: 450,
      activeCount: 1,
      totalMembers: 2,
      focusingSubjects: ["Història"],
      members: [member("m1", true, "Història"), member("m2", false)],
    };
    assert.equal(refreshDemoRoom(mine), mine);
  });

  it("a seeded room without a member list still gets the demo flag", () => {
    const legacy: LocalCircle = { ...storedRoom, members: undefined };
    const refreshed = refreshDemoRoom(legacy);
    assert.equal(refreshed.demo, true);
    assert.equal(refreshed.circleFocusMinutes, 0);
    assert.equal(refreshed.activeCount, 14); // counts kept, nothing better to derive from
    assert.equal(refreshed.totalMembers, 840);
  });
});