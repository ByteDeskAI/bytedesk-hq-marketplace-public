import { createHash, X509Certificate } from "node:crypto";
import { connect } from "node:tls";
import { join } from "node:path";
import { isIP } from "node:net";
import {
  existsSync,
  lstatSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
} from "node:fs";
import { fields } from "./onboard.mts";
import type { Bus } from "./runtime.mts";
export function verifyAuthority(pem: string, digest: string): X509Certificate {
  if (
    !/^[a-f0-9]{64}$/i.test(digest) ||
    createHash("sha256").update(pem).digest("hex") !== digest.toLowerCase()
  )
    throw Error(
      "HQ CA fingerprint mismatch. Confirm the public PEM SHA-256 with the operator.",
    );
  if (
    !/^-----BEGIN CERTIFICATE-----[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----$/.test(
      pem.trim(),
    )
  )
    throw Error("Supply exactly one public CA certificate.");
  const ca = new X509Certificate(pem);
  if (
    !ca.ca ||
    Date.parse(ca.validFrom) > Date.now() ||
    Date.parse(ca.validTo) <= Date.now()
  )
    throw Error("HQ CA is invalid or expired.");
  return ca;
}
export function gateway(server: string, port: number): string {
  const parts = /^tls:\/\/([a-z0-9.-]+):([1-9][0-9]{0,4})$/i.exec(server);
  const name = parts?.[1];
  if (
    !name ||
    !name.includes(".") ||
    isIP(name) ||
    name
      .split(".")
      .some((s) => !/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(s)) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    Number(parts?.[2]) > 65535 ||
    Number(parts?.[2]) === port
  )
    throw Error("Verify the DNS broker and distinct private pickup port.");
  return name;
}
export function requirePickup(platform: NodeJS.Platform, version = ""): void {
  if (platform === "win32") {
    const release = /^agent-bus 2\.(\d+)\.\d+\s/.exec(version);
    if (release && Number(release[1]) >= 19) return;
    throw Error(
      "Windows pickup requires Agent Bus 2.19 or later in the 2.x series. Use a secret manager with older versions.",
    );
  }
  if (platform !== "darwin" && platform !== "linux")
    throw Error(
      "Use a secret manager with the approved login. Automatic one-use storage is unavailable on this platform.",
    );
}
export function authority(file: string, digest: string): string {
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.size > 65536) throw Error("Invalid CA file.");
  const pem = readFileSync(file, "utf8");
  verifyAuthority(pem, digest);
  return pem;
}
export async function preflight(
  server: string,
  pem: string,
  port: number,
): Promise<void> {
  const host = gateway(server, port);
  return new Promise((ok, no) => {
    const socket = connect({
      host,
      port,
      servername: host,
      ca: pem,
      minVersion: "TLSv1.3",
      rejectUnauthorized: true,
    });
    const fail = (): void => {
      socket.destroy();
      no(
        Error(
          "Private gateway unavailable or TLS identity mismatch. Verify the network, pairing, DNS name and CA. No claim sent.",
        ),
      );
    };
    socket.setTimeout(7000, fail);
    socket.once("error", fail);
    socket.once("close", fail);
    socket.once("secureConnect", () => {
      ok();
      socket.destroy();
    });
  });
}
export function pinnedFile(base: string, pem: string, digest: string): string {
  verifyAuthority(pem, digest);
  mkdirSync(base, { recursive: true, mode: 0o700 });
  const path = join(base, "hq-" + digest.toLowerCase() + ".pem");
  if (!existsSync(path)) writeFileSync(path, pem, { flag: "wx", mode: 0o600 });
  authority(path, digest);
  return path;
}
export interface Pair {
  login: string;
  agent: string;
  server: string;
  ca: string;
  invite: string;
  personProfile: string;
  agentProfile: string;
}
export function prepare(bus: Bus, p: Pair): void {
  if (p.agentProfile === p.personProfile || p.login === p.agent)
    throw Error("Use separate operator and agent profiles and identities.");
  bus.call(
    [
      "invite",
      "accept",
      "--in",
      p.invite,
      "--trust-server",
      p.server,
      "--login",
      p.login,
      "--agent",
      p.agent,
      "--name",
      p.login,
      "--person-profile",
      p.personProfile,
      "--agent-profile",
      p.agentProfile,
      "--ca-file",
      p.ca,
    ],
    p.server,
  );
}
export function pickup(bus: Bus, profile: string, server: string): void {
  try {
    const response = fields(
      JSON.parse(
        bus.call(
          [
            "invite",
            "pickup",
            "--profile",
            profile,
            "--trust-server",
            server,
            "--password-env",
            "AGENT_BUS_INVITE_PASSWORD",
            "--json",
          ],
          server,
        ),
      ),
    );
    if (response.stored !== true || response.profile !== profile)
      throw Error("No claim receipt.");
  } catch {
    throw Error(
      "Pickup not confirmed. Check local credential storage and ask the operator to verify pairing or rotate a lost claim. No automatic retry.",
    );
  }
}
export function pickupPort(input: unknown): number {
  if (input === undefined) return 4443;
  if (
    typeof input !== "string" ||
    !/^[1-9][0-9]{0,4}$/.test(input) ||
    Number(input) > 65535
  )
    throw Error("Invalid HTTPS pickup port.");
  return Number(input);
}
