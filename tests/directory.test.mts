import { test } from "node:test";
import assert from "node:assert/strict";
import {
  register,
  discover,
  type Api,
} from "../source/hq/skills/hq-setup/registry.mts";
import type { Fields } from "../source/hq/skills/hq-setup/onboard.mts";
test("opt-in listing, idempotency, discovery and withdrawn proof", () => {
  const issues: Fields[] = [];
  let content = "",
    admin = true;
  const api: Api = (path, body) => {
    if (path === "repos/team/docs")
      return { id: 98, private: false, permissions: { admin } };
    if (path.endsWith("hq.json")) {
      if (body) content = String(body.content);
      if (!content) throw Error("missing");
      return { content };
    }
    if (body) issues.push({ ...body, user: { id: 12 } });
    return issues;
  };
  const args = ["team/docs", "US", "US-WA", "Seattle"] as const;
  register(api, 12, "test", false, ...args);
  assert.equal(content, "");
  register(api, 12, "test", true, ...args);
  register(api, 12, "test", true, ...args);
  assert.equal(issues.length, 1);
  assert.equal(discover(api).US?.["US-WA"]?.Seattle?.[0]?.hq, "test");
  content = "";
  assert.deepEqual(discover(api), {});
  admin = false;
  assert.throws(() => register(api, 12, "test", true, ...args));
});
