import { execFileSync } from "node:child_process";
import {
  readFileSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { parseEnv } from "node:util";
import { resolve, join, dirname, delimiter } from "node:path";
import { strict as assert } from "node:assert";
import { fields, type Fields } from "../source/hq/skills/hq-setup/onboard.mts";
import { setTimeout as pause } from "node:timers/promises";
const cli = resolve(process.argv[2] ?? "plugins/hq/skills/hq-setup/run.mts");
import { homedir } from "node:os";
const root = mkdtempSync(join(homedir(), ".hq-run-"));
const stub = resolve("tests/github-fixture.mts");
const windows = process.platform === "win32";
execFileSync("go", [
  "build",
  "-o",
  join(root, windows ? "gh.exe" : "gh"),
  "./tests/ghfixture",
]);
const env: NodeJS.ProcessEnv = {
  TEST_NODE: process.execPath,
  TEST_GH_FIXTURE: stub,
  PATH: [
    root,
    dirname(process.execPath),
    ...(windows
      ? [join(process.env.SystemRoot!, "System32")]
      : ["/usr/bin", "/bin"]),
  ].join(delimiter),
};
function useHome(dir: string): void {
  env.HOME = dir;
  if (windows) {
    env.USERPROFILE = dir;
    env.APPDATA = join(dir, "AppData", "Roaming");
    env.LOCALAPPDATA = join(dir, "AppData", "Local");
    for (const k of [
      "SystemRoot",
      "WINDIR",
      "ProgramFiles",
      "ProgramFiles(x86)",
      "ProgramData",
      "ProgramW6432",
      "PSModulePath",
      "SystemDrive",
      "ComSpec",
      "PUBLIC",
      "OS",
      "PROCESSOR_ARCHITECTURE",
      "NUMBER_OF_PROCESSORS",
    ])
      env[k] = process.env[k];
    env.TEMP = dir;
    env.TMP = dir;
    env.PATHEXT = ".EXE;.CMD";
  }
}
useHome(root);
const run = (...args: string[]): Fields =>
  fields(
    JSON.parse(
      execFileSync(process.execPath, [cli, ...args], {
        env,
        cwd: env.HOME!,
        encoding: "utf8",
        timeout: 90000,
      }),
    ),
  );
const hq = "orchard";
const folder = join(root, ".bytedesk-hq", hq);
let pid: number | undefined;
try {
  assert.equal(run().state, "ask");
  const created = run("create", "--hq", hq);
  pid = Number(created.pid);
  assert.equal(created.ready, true);
  assert.ok(Number.isSafeInteger(pid) && pid > 1);
  console.log("new HQ and owner ready");
  assert.equal(run("create", "--hq", hq).owner, created.owner);
  assert.equal(run("manage", "--hq", hq).ready, true);
  // A simulated reboot stops the broker AND its separate authority process.
  if (windows) execFileSync("taskkill.exe", ["/PID", String(pid), "/T", "/F"]);
  else process.kill(-pid, "SIGKILL");
  pid = undefined;
  await pause(1400);
  const restarted = run("manage", "--hq", hq, "--start");
  pid = Number(restarted.pid);
  assert.equal(restarted.ready, true);
  assert.equal(restarted.server, created.server);
  assert.equal(restarted.owner, created.owner);
  console.log("existing HQ verified after restart");
  const geo = [
    "register",
    "--hq",
    hq,
    "--repo",
    "team/docs",
    "--country",
    "US",
    "--subdivision",
    "US-WA",
    "--city",
    "Seattle",
  ];
  assert.equal(run(...geo).state, "preview");
  assert.ok(!existsSync(join(root, "proof.json")));
  assert.equal(run(...geo, "--publish").state, "published");
  assert.equal(run(...geo, "--publish").state, "published");
  assert.ok(JSON.stringify(run("discover")).includes("Seattle"));
  console.log(
    "directory preview, publication, duplicate and discovery passed with local GitHub fixture",
  );
  const out = join(root, "invite.json");
  assert.equal(
    run(
      "invite",
      "--hq",
      hq,
      "--login",
      "visitor",
      "--agent",
      "reviewer",
      "--out",
      out,
    ).state,
    "approval required",
  );
  assert.ok(!existsSync(out));
  const invite = run(
    "invite",
    "--hq",
    hq,
    "--login",
    "visitor",
    "--agent",
    "reviewer",
    "--out",
    out,
    "--approve",
  );
  const joinArgs = [
    "join",
    "--invite",
    out,
    "--server",
    String(invite.server),
    "--login",
    "visitor",
    "--agent",
    "reviewer",
    "--profile",
    "demo",
    "--ca",
    join(folder, "state/certs/ca.pem"),
  ];
  assert.equal(run(...joinArgs).state, "pending");
  const ephemeral = parseEnv(
    readFileSync(join(folder, "state/broker.env"), "utf8"),
  );
  const guest = join(root, "guest");
  mkdirSync(guest, { mode: 0o700 });
  useHome(guest);
  Object.assign(env, {
    AGENT_BUS_INVITE_PASSWORD: ephemeral.NATS_PASS_VISITOR,
  });
  assert.equal(run(...joinArgs).state, "joined");
  assert.equal(run(...joinArgs).state, "joined");
  assert.equal(
    run(
      "manage",
      "--invite",
      out,
      "--server",
      String(invite.server),
      "--login",
      "visitor",
      "--profile",
      "visitor",
      "--ca",
      join(folder, "state/certs/ca.pem"),
    ).role,
    "operator",
  );
  assert.ok(!existsSync(join(guest, ".bytedesk-hq", hq)));
  delete env.AGENT_BUS_INVITE_PASSWORD;
  useHome(root);
  assert.equal(
    run("manage", "--hq", hq, "--member", "reviewer").membership,
    "joined",
  );
  console.log("guest registered, joined, resumed and verified by owner");
} finally {
  if (pid && pid > 1) {
    if (windows)
      execFileSync("taskkill.exe", ["/PID", String(pid), "/T", "/F"]);
    else process.kill(pid, "SIGTERM");
    await pause(1200);
  }
  rmSync(root, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 500,
  });
}
