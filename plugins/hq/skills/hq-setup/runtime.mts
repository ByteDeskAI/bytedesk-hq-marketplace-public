import { execFileSync, spawn } from "node:child_process";
import { join, isAbsolute } from "node:path";
import { homedir } from "node:os";
import {
  existsSync,
  readFileSync,
  mkdirSync,
  lstatSync,
  writeFileSync,
} from "node:fs";
import { fields, type Fields, type Json } from "./onboard.mts";
import type { Api } from "./registry.mts";
export const home = homedir();
export function privateDir(path: string): void {
  if (!existsSync(path)) mkdirSync(path, { mode: 0o700 });
  const st = lstatSync(path);
  if (
    !st.isDirectory() ||
    (process.getuid && (st.uid !== process.getuid() || (st.mode & 0o077) !== 0))
  )
    throw Error("HQ needs an owner-only directory.");
}
export function read(path: string): Fields {
  const st = lstatSync(path);
  if (!st.isFile() || st.size > 65536)
    throw Error("Expected a small regular file.");
  return fields(JSON.parse(readFileSync(path, "utf8")));
}
export function save(path: string, data: Fields): void {
  writeFileSync(path, JSON.stringify(data, null, 2), {
    mode: 0o600,
    flag: "wx",
  });
}
export function slug(v: unknown): string {
  if (typeof v !== "string" || !/^[a-z][a-z0-9_-]{0,31}$/.test(v))
    throw Error("Use a short lowercase identifier starting with a letter.");
  return v;
}
export const github: Api = (path, body) => {
  const method = path.endsWith("/issues") ? "POST" : "PUT";
  try {
    const data = execFileSync(
      "gh",
      [
        "api",
        "--hostname",
        "github.com",
        path,
        ...(body ? ["-X", method, "--input", "-"] : []),
      ],
      {
        timeout: 25000,
        stdio: "pipe",
        input: JSON.stringify(body),
        encoding: "utf8",
        maxBuffer: 8 * 1024 * 1024,
      },
    );
    return JSON.parse(data) as Json;
  } catch {
    throw Error(
      "GitHub request failed. Check gh auth status, repository permissions and network access.",
    );
  }
};
export function operator(): number {
  const user = fields(github("user"));
  if (
    user.type !== "User" ||
    typeof user.id !== "number" ||
    !Number.isSafeInteger(user.id) ||
    user.id <= 0
  )
    throw Error("Sign in to GitHub as a person.");
  return user.id;
}
function busEnv(): NodeJS.ProcessEnv {
  const clean: NodeJS.ProcessEnv = {};
  for (const k of [
    "PATH",
    "HOME",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "SYSTEMROOT",
    "TEMP",
    "TMP",
    "TMPDIR",
    "XDG_CONFIG_HOME",
    "XDG_STATE_HOME",
  ])
    if (process.env[k]) clean[k] = process.env[k];
  return clean;
}
interface InstallResult {
  binPath: string;
}
interface Installer {
  installSignedBinary: (args: {
    installDir: string;
    stateRoot: string;
    env: NodeJS.ProcessEnv;
  }) => Promise<InstallResult>;
}
export async function binary(): Promise<string> {
  const dir = join(home, ".local", "bin");
  const target = join(
    dir,
    process.platform === "win32" ? "agent-bus.exe" : "agent-bus",
  );
  let bin = existsSync(target) ? target : "agent-bus";
  function version(): string {
    return execFileSync(bin, ["--version"], {
      env: busEnv(),
      encoding: "utf8",
      stdio: "pipe",
      timeout: 8000,
    });
  }
  let current: string;
  try {
    current = version();
  } catch (err) {
    if (
      !(err instanceof Error && "code" in err && err.code === "ENOENT") ||
      existsSync(target)
    )
      throw Error("Cannot run Agent Bus.");
    const root = join(home, ".bytedesk-hq");
    privateDir(root);
    const mod = new URL("../../runtime/bootstrap.mjs", import.meta.url);
    const installer: Installer = await import(mod.href);
    if (typeof installer.installSignedBinary !== "function")
      throw Error("Reinstall HQ from the marketplace.");
    const installed = await installer.installSignedBinary({
      installDir: dir,
      stateRoot: root,
      env: {
        ...busEnv(),
        AGENT_BUS_RELEASE_API_URL: new URL("../../runtime/", import.meta.url)
          .href,
      },
    });
    if (installed.binPath !== target || !isAbsolute(target))
      throw Error("Unexpected installation path.");
    bin = target;
    current = version();
  }
  const match = /^agent-bus 2\.(\d+)\.\d+\s/.exec(current);
  if (!match || Number(match[1]) < 18)
    throw Error("Install Agent Bus 2.18 or later in the 2.x series.");
  return bin;
}
export class Bus {
  readonly bin: string;
  readonly port: number;
  constructor(bin: string, port = 4443) {
    this.port = port;
    this.bin = bin;
  }
  call(args: string[], server?: string): string {
    const env = busEnv();
    if (server) {
      env.AGENT_BUS_INVITE_PASSWORD = process.env.AGENT_BUS_INVITE_PASSWORD;
      env.AGENT_BUS_INVITE_SERVER = server;
      env.AGENT_BUS_INVITE_PICKUP_PORT = String(this.port);
    }
    try {
      return execFileSync(this.bin, args, {
        env,
        cwd: home,
        stdio: "pipe",
        encoding: "utf8",
        timeout: 45000,
      });
    } catch (err) {
      const detail =
        err instanceof Error &&
        "stderr" in err &&
        typeof err.stderr === "string"
          ? err.stderr
          : "";
      const code = detail.match(/"code"\s*:\s*"([a-z_]{1,36})"/)?.[1];
      const command =
        args[0] === "--profile" ? args.slice(-3, -1).join(" ") : args[0];
      throw Error(
        "Agent Bus could not complete " +
          command +
          (code ? " (" + code + ")" : "") +
          ". Check status, permissions, identity and TLS settings.",
      );
    }
  }
  serve(args: string[]): number {
    const child = spawn(this.bin, args, {
      env: busEnv(),
      cwd: home,
      detached: true,
      stdio: "ignore",
    });
    if (!child.pid) throw Error("Unable to launch broker.");
    child.unref();
    return child.pid;
  }
}
