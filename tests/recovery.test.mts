import { test } from "node:test";
import assert from "node:assert/strict";
import { eligible } from "../source/hq/skills/hq-setup/recovery.mts";
test("recover only the same stopped host, with no unresolved changes", () => {
  const state = {
    owned: true,
    dead: true,
    expired: true,
    available: true,
    entries: ["ready"],
  };
  assert.equal(eligible(state), true);
  for (const k of ["owned", "dead", "expired", "available"])
    assert.equal(eligible({ ...state, [k]: false }), false);
  for (const name of ["add.json", "unknown", "ack.json"])
    assert.equal(eligible({ ...state, entries: ["ready", name] }), false);
});
