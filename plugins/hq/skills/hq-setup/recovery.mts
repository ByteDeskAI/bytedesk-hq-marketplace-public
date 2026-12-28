import { execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, renameSync, readdirSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import { read, save, privateDir } from "./runtime.mts";
interface Evidence {
  owned: boolean;
  dead: boolean;
  expired: boolean;
  available: boolean;
  entries: string[];
}
export function eligible(e: Evidence): boolean {
  return (
    e.owned &&
    e.dead &&
    e.expired &&
    e.available &&
    e.entries.length === 1 &&
    e.entries[0] === "ready"
  );
}
function dead(pid: number): boolean {
  if (!Number.isSafeInteger(pid) || pid <= 1) return false;
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    return error instanceof Error && "code" in error && error.code === "ESRCH";
  }
}
function authorityStopped(pid: number): boolean {
  if (!dead(pid)) return false;
  if (process.platform !== "win32") {
    try {
      process.kill(-pid, 0);
      return false;
    } catch (err) {
      return err instanceof Error && "code" in err && err.code === "ESRCH";
    }
  }
  if (!process.env.SystemRoot) return false;
  const shell = join(
    process.env.SystemRoot,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  try {
    const count = execFileSync(
      shell,
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `@(Get-CimInstance Win32_Process -Filter 'ParentProcessId=${pid}' -ErrorAction Stop).Count`,
      ],
      { encoding: "utf8", timeout: 30000, stdio: "pipe" },
    );
    return count.trim() === "0";
  } catch {
    throw Error(
      "Unable to verify child processes with Windows CIM. Keep the original lock.",
    );
  }
}
function identity(dir: string): string {
  const st = lstatSync(dir, { bigint: true });
  if (!st.isDirectory() || !st.ino)
    throw Error("Cannot confirm the broker lock identity.");
  return [st.dev, st.ino, st.birthtimeNs].join("-");
}
export function remember(dir: string, pid: number): void {
  const stamp = join(dir, "broker-process.json");
  const tmp = stamp + "." + randomUUID();
  save(tmp, { pid, lock: identity(join(dir, "state", ".serving")) });
  renameSync(tmp, stamp);
}
export async function recover(dir: string, port: number): Promise<void> {
  const stamp = join(dir, "broker-process.json"),
    state = join(dir, "state"),
    lock = join(state, ".serving");
  if (!existsSync(lock) || !existsSync(stamp)) return;
  privateDir(state);
  const record = read(stamp);
  if (
    typeof record.pid !== "number" ||
    !dead(record.pid) ||
    identity(lock) !== record.lock
  )
    return;
  const ready = join(lock, "ready");
  if (!existsSync(ready) || !lstatSync(ready).isFile())
    throw Error("Incomplete host startup. Inspect the existing service.");
  const age = () => Date.now() - lstatSync(ready).mtimeMs;
  await pause(Math.min(6000, Math.max(0, 5500 - age())));
  const probe = createServer();
  try {
    await new Promise<void>((ok, no) =>
      probe.once("error", no).listen(port, "127.0.0.1", ok),
    );
    if (
      !eligible({
        owned: identity(lock) === record.lock,
        dead: authorityStopped(record.pid),
        expired: age() > 5000,
        available: probe.listening,
        entries: readdirSync(lock),
      })
    )
      throw Error(
        "Cannot safely recover this broker. Check for an active process or unconfirmed changes.",
      );
    renameSync(lock, join(state, ".interrupted-" + randomUUID()));
  } finally {
    probe.close();
  }
}
