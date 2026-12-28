import { test } from "node:test";
import assert from "node:assert/strict";
import { rootCertificates } from "node:tls";
import { createHash } from "node:crypto";
import {
  verifyAuthority,
  gateway,
  requirePickup,
} from "../source/hq/skills/hq-setup/trust.mts";
test("pin the exact CA PEM from the authenticated operator, reject substitutes and extra certs", () => {
  const cert = rootCertificates[0]!;
  const digest = createHash("sha256").update(cert).digest("hex");
  assert.equal(verifyAuthority(cert, digest).ca, true);
  assert.throws(() => verifyAuthority(cert, "0".repeat(64)));
  assert.throws(() => verifyAuthority(rootCertificates[1]!, digest));
  const multi = cert + "\n" + rootCertificates[1]!;
  assert.throws(() =>
    verifyAuthority(multi, createHash("sha256").update(multi).digest("hex")),
  );
});
test("pickup never falls back to HTTP, uses an alternate host, or sends to the NATS listener", () => {
  assert.equal(
    gateway("tls://demo.example.org:4422", 4443),
    "demo.example.org",
  );
  for (const s of [
    "http://example.com",
    "tls://x@y:443",
    "tls://example.org:4443",
    "tls://example.org:65536",
    "tls://localhost:4422",
  ])
    assert.throws(() => gateway(s, 4443));
});
test("Windows cannot consume a one-use Unix pickup without private storage support", () => {
  assert.throws(() => requirePickup("win32"), /secret manager/);
  assert.throws(
    () => requirePickup("win32", "agent-bus 2.18.0 (wire 1.4.0)"),
    /secret manager/,
  );
  requirePickup("win32", "agent-bus 2.19.0 (wire 1.4.0)");
  assert.throws(
    () => requirePickup("win32", "agent-bus 2.19.0-dev"),
    /secret manager/,
  );
  for (const os of ["darwin", "linux"] as const) requirePickup(os);
});
test("explicit alternate port is pinned in both preflight and claim", async () => {
  const { pickupPort } = await import("../source/hq/skills/hq-setup/trust.mts");
  assert.equal(pickupPort(undefined), 4443);
  assert.equal(pickupPort("49123"), 49123);
  for (const p of ["0", "65536", "-1", "1e3", " 123", ""])
    assert.throws(() => pickupPort(p));
});
