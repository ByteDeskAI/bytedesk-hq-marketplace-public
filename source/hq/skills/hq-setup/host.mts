import { remember, recover } from "./recovery.mts";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { setTimeout as pause } from "node:timers/promises";
import { Bus, read, save, slug, privateDir, home } from "./runtime.mts";
import { fields, checkBinding, type Fields } from "./onboard.mts";
export interface Options {
  [key: string]: string | boolean | undefined;
}
async function port(): Promise<number> {
  const s = createServer();
  await new Promise<void>((ok, no) =>
    s.once("error", no).listen(0, "127.0.0.1", ok),
  );
  const addr = s.address();
  s.close();
  if (!addr || typeof addr === "string") throw Error("No loopback port.");
  return addr.port;
}
export async function host(
  bus: Bus,
  action: string,
  opts: Options,
  user: number,
): Promise<Fields> {
  const hq = slug(opts.hq),
    root = join(home, ".bytedesk-hq"),
    dir = join(root, hq);
  const binding = join(dir, "owner.json"),
    config = join(dir, "host.json");
  const owner = "gh-" + user;
  if (action === "create") {
    privateDir(root);
    if (!existsSync(dir)) {
      privateDir(dir);
      save(binding, { operator: user, hq });
    }
  }
  privateDir(root);
  privateDir(dir);
  checkBinding(read(binding), user, hq);
  if (action === "create" && !existsSync(config)) {
    if (existsSync(join(dir, "state")))
      throw Error("Unbound state. Restore the original host descriptor.");
    save(config, {
      name: hq,
      namespace: hq,
      room: "lobby",
      owner,
      local_agents: ["assistant"],
      state_dir: "./state",
      listen: "127.0.0.1:" + (await port()),
      server_name: "127.0.0.1",
    });
  }
  const cfg = read(config);
  if (
    cfg.owner !== owner ||
    cfg.name !== hq ||
    cfg.namespace !== hq ||
    cfg.state_dir !== "./state" ||
    cfg.room !== "lobby" ||
    cfg.server_name !== "127.0.0.1" ||
    typeof cfg.listen !== "string" ||
    !/^127\.0\.0\.1:\d+$/.test(cfg.listen)
  )
    throw Error("Unexpected host descriptor.");
  const server = "tls://" + cfg.listen;
  const base = ["host", "--config", config];
  const status = (): Fields =>
    fields(JSON.parse(bus.call([...base, "--status"])));
  let pid: number | undefined;
  if (action === "create" || (action === "manage" && opts.start)) {
    if (!existsSync(join(dir, "state", "broker.env")))
      bus.call([...base, "--apply"]);
    await recover(dir, Number(cfg.listen.split(":")[1]));
    if (status().ready !== true) {
      pid = bus.serve([...base, "--serve"]);
      for (let i = 0; i < 60; i++) {
        await pause(250);
        if (status().ready === true) {
          remember(dir, pid);
          break;
        }
      }
    }
  }
  if (status().ready !== true)
    throw Error("HQ offline. Run manage with --start on its host.");
  const check = (id: string): Fields => {
    const list = fields(
      JSON.parse(
        bus.call([
          ...base,
          "--as",
          owner,
          "--",
          "invite",
          "status",
          "--room",
          "lobby",
          "--ids",
          id,
          "--json",
        ]),
      ),
    ).guests;
    if (!Array.isArray(list) || fields(list[0]).id !== id)
      throw Error("Unknown member.");
    return fields(list[0]);
  };
  const op = check(owner);
  if (op.registered !== true || op.membership !== "joined")
    throw Error("Operator not registered.");
  if (action === "invite") {
    const login = slug(opts.login),
      agent = slug(opts.agent);
    if (login === agent || typeof opts.out !== "string")
      throw Error("Provide separate login, agent and output path.");
    const out = resolve(opts.out);
    if (existsSync(out)) throw Error("Choose a new private invite file.");
    const plan = [...base, "--login", login, "--agents", agent];
    bus.call(plan);
    if (!opts.approve) return { state: "approval required", login, agent, hq };
    bus.call([...plan, "--apply"]);
    bus.call([
      "invite",
      "create",
      "--server",
      server,
      "--namespace",
      hq,
      "--room",
      "lobby",
      "--out",
      out,
    ]);
    return {
      state: "invited",
      server,
      ca: join(dir, "state/certs/ca.pem"),
      out,
    };
  }
  const member = opts.member ? check(slug(opts.member)) : op;
  return {
    ready: true,
    hq,
    owner,
    server,
    config,
    ...(pid ? { pid } : {}),
    membership: member.membership ?? "unknown",
  };
}
