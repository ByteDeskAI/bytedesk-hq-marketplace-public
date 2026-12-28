import { test } from "node:test";
import assert from "node:assert/strict";
import {
  choose,
  checkBinding,
  location,
  directory,
  checkProfile,
} from "../source/hq/skills/hq-setup/onboard.mts";
test("ambiguous requests ask once, known roles resume", () => {
  assert.equal(choose(""), "ask");
  assert.equal(choose("create"), "create");
  assert.equal(choose("manage"), "manage");
  assert.equal(choose("join"), "join");
  assert.throws(() => choose("root"));
});
test("only bound operator can manage and renames do not reassign", () => {
  checkBinding({ operator: 42, hq: "apple" }, 42, "apple");
  assert.throws(() => checkBinding({ operator: 42, hq: "apple" }, 7, "apple"));
  assert.throws(() => checkBinding({ operator: 42, hq: "apple" }, 42, "pear"));
});
test("geography requires a full public projection and groups by all levels", () => {
  const place = location("us", "US-TX", "Austin");
  assert.throws(() => location("US", "CA-ON", "Austin"));
  assert.throws(() => location("US", "US-TX", "../secret"));
  assert.throws(() => location("US", "US-TX", ""));
  const entry = { ...place, hq: "apple", operator: 42, repository: 12 };
  const result = directory([
    entry,
    entry,
    { ...entry, hq: "pear", city: "Dallas", repository: 13 },
  ]);
  assert.deepEqual(result, {
    US: {
      "US-TX": {
        Austin: [entry],
        Dallas: [{ ...entry, hq: "pear", city: "Dallas", repository: 13 }],
      },
    },
  });
});
test("reject profile reuse across servers, roles or CA paths", () => {
  const nats = {
    user: "visitor",
    servers: ["tls://hq.test:4321"],
    namespace: "test",
    tls: { ca_file: "/cert" },
    provision: false,
    password_env: "AGENT_BUS_INVITE_PASSWORD",
  };
  const p = {
    agent: "dev",
    isolated: true,
    adapters: { nats },
    directory: nats,
    mailbox: nats,
    protocol: { registry: nats },
  };
  const b = {
    login: "visitor",
    agent: "dev",
    server: "tls://hq.test:4321",
    namespace: "test",
    ca: "/cert",
  };
  checkProfile(p, b);
  for (const v of [
    { login: "someone" },
    { agent: "other" },
    { server: "tls://x:1" },
    { ca: "/other" },
  ])
    assert.throws(() => checkProfile(p, { ...b, ...v }));
});
