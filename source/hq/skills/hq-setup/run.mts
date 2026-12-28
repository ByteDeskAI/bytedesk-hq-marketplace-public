import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { Bus, binary, github, home, operator, read, slug } from "./runtime.mts";
import { host, type Options } from "./host.mts";
import { checkProfile, choose, fields, type Fields } from "./onboard.mts";
import { register, discover } from "./registry.mts";
function need(v: unknown): string {
  if (typeof v !== "string" || !v.trim())
    throw Error("A required setup option is missing. See the setup skill.");
  return v;
}
function connect(bus: Bus, opts: Options, person: boolean): Fields {
  const invite = resolve(need(opts.invite)),
    ca = resolve(need(opts.ca)),
    server = need(opts.server);
  const data = read(invite),
    namespace = slug(data.namespace),
    room = slug(data.room);
  if (
    data.version !== "agent-bus/invite/v1" ||
    data.server !== server ||
    !/^tls:\/\/[a-zA-Z0-9.-]+:\d+$/.test(server) ||
    !existsSync(ca)
  )
    throw Error("Verify the broker address and CA independently.");
  const profile = slug(opts.profile),
    login = slug(opts.login),
    agent = person ? login : slug(opts.agent);
  if (!person && agent === login)
    throw Error("Use the approved agent mailbox, not the login.");
  if (!process.env.AGENT_BUS_INVITE_PASSWORD)
    return {
      state: "pending",
      reason:
        "Ask the operator to provision this mailbox and supply AGENT_BUS_INVITE_PASSWORD through a secret manager.",
    };
  const file = join(
    process.env.XDG_CONFIG_HOME ||
      (process.platform === "win32" && process.env.APPDATA) ||
      join(home, ".config"),
    "agent-bus",
    "profiles",
    profile + ".json",
  );
  if (!existsSync(file))
    bus.call([
      "invite",
      "join",
      "--in",
      invite,
      "--profile",
      profile,
      "--trust-server",
      server,
      "--login",
      login,
      "--agent",
      agent,
      "--ca-file",
      ca,
      "--password-env",
      "AGENT_BUS_INVITE_PASSWORD",
    ]);
  checkProfile(read(file), { login, agent, server, namespace, ca });
  const base = [
    "--profile",
    profile,
    ...(person
      ? ["--as-operator", "--operator-handle", login, "--operator-name", login]
      : ["--actor-kind", "agent"]),
    "--agent",
    agent,
    "--host",
    "cli",
    "--session",
    profile + "-" + agent,
  ];
  const call = (...args: string[]): unknown =>
    JSON.parse(bus.call([...base, ...args, "--json"], server));
  const identity = fields(call("identity", "ensure"));
  if (
    identity.mailbox !== agent ||
    identity.actor_kind !== (person ? "operator" : "agent") ||
    identity.principal !== agent
  )
    throw Error("Unexpected identity.");
  const joined = (): boolean => {
    const list = call("room", "members", room);
    return (
      Array.isArray(list) &&
      list.some(
        (row) =>
          fields(row).address === agent && fields(row).status === "member",
      )
    );
  };
  if (!joined()) call("room", "join", room);
  if (!joined()) throw Error("Waiting for room approval.");
  return {
    state: "joined",
    profile,
    agent,
    server,
    room,
    role: identity.actor_kind,
    device: identity.device ?? null,
  };
}
async function main(): Promise<unknown> {
  const str = { type: "string" } as const,
    flag = { type: "boolean" } as const;
  const parsed = parseArgs({
    allowPositionals: true,
    options: {
      hq: str,
      member: str,
      login: str,
      agent: str,
      profile: str,
      invite: str,
      server: str,
      ca: str,
      out: str,
      approve: flag,
      start: flag,
      repo: str,
      country: str,
      subdivision: str,
      city: str,
      publish: flag,
    },
  });
  const opts = parsed.values,
    action = parsed.positionals[0] ?? "";
  if (parsed.positionals.length > 1) throw Error("Choose one action.");
  if (action === "discover") return discover(github);
  if (action !== "invite" && action !== "register" && choose(action) === "ask")
    return {
      state: "ask",
      question:
        "Create a new self-hosted HQ, manage an existing HQ or join as an agent?",
    };
  const bus = new Bus(await binary());
  if (action === "join" || (action === "manage" && opts.invite))
    return connect(bus, opts, action === "manage");
  const id = operator();
  const ready = await host(bus, action, opts, id);
  if (action === "register")
    return {
      state: opts.publish ? "published" : "preview",
      entry: register(
        github,
        id,
        slug(opts.hq),
        !!opts.publish,
        need(opts.repo),
        need(opts.country),
        need(opts.subdivision),
        need(opts.city),
      ),
    };
  return ready;
}
try {
  console.log(JSON.stringify(await main()));
} catch (error) {
  console.error(error instanceof Error ? error.message : "HQ setup failed.");
  process.exitCode = 1;
}
