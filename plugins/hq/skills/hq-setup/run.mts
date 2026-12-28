import {
  authority,
  pickupPort,
  pinnedFile,
  preflight,
  prepare,
  pickup,
  requirePickup,
} from "./trust.mts";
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
async function connect(
  bus: Bus,
  opts: Options,
  person: boolean,
): Promise<Fields> {
  const invite = resolve(need(opts.invite)),
    source = resolve(need(opts.ca)),
    server = need(opts.server);
  const data = read(invite),
    namespace = slug(data.namespace),
    room = slug(data.room);
  if (
    data.version !== "agent-bus/invite/v1" ||
    data.server !== server ||
    !/^tls:\/\/[a-zA-Z0-9.-]+:\d+$/.test(server) ||
    !existsSync(source)
  )
    throw Error("Verify the broker address and CA independently.");
  const profile = slug(opts.profile),
    login = slug(opts.login),
    agent = person ? login : slug(opts.agent);
  if (!person && agent === login)
    throw Error("Use the approved agent mailbox, not the login.");
  const paired = Boolean(opts.pickup);
  if (paired) {
    requirePickup(
      process.platform,
      process.platform === "win32" ? bus.call(["--version"]) : "",
    );
    if (process.env.AGENT_BUS_INVITE_PASSWORD)
      throw Error("Choose a secret manager or pickup, not both.");
  }
  const configDir = join(
    process.env.XDG_CONFIG_HOME ||
      (process.platform === "win32" && process.env.APPDATA) ||
      join(home, ".config"),
    "agent-bus",
  );
  const digest = opts["ca-sha256"];
  let ca = source;
  if (paired || digest !== undefined) {
    const pin = need(digest);
    const pem = authority(source, pin);
    if (paired) await preflight(server, pem, pickupPort(opts["pickup-port"]));
    ca = pinnedFile(configDir, pem, pin);
  }
  if (!paired && !process.env.AGENT_BUS_INVITE_PASSWORD)
    return {
      state: "pending",
      reason:
        "Ask the operator to provision this mailbox and supply AGENT_BUS_INVITE_PASSWORD through a secret manager.",
    };
  const file = join(configDir, "profiles", profile + ".json");
  if (paired) {
    const agentProfile = person ? slug(opts.companion) : profile;
    const personProfile = person ? profile : slug(opts.companion);
    const device = slug(opts.agent);
    const companion = join(
      configDir,
      "profiles",
      slug(opts.companion) + ".json",
    );
    if (!existsSync(file) && !existsSync(companion))
      prepare(bus, {
        invite,
        login,
        agent: device,
        server,
        ca,
        agentProfile,
        personProfile,
      });
    for (const [name, id] of [
      [agentProfile, device],
      [personProfile, login],
    ] as const) {
      const doc = read(join(configDir, "profiles", name + ".json"));
      checkProfile(doc, { login, agent: id, server, namespace, ca });
      if (fields(doc.operator).handle !== login)
        throw Error("The paired profile belongs to another login.");
    }
    pickup(bus, profile, server);
  } else if (!existsSync(file))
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
      "ca-sha256": str,
      "pickup-port": str,
      pickup: flag,
      companion: str,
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
  if (
    action !== "verify" &&
    action !== "invite" &&
    action !== "register" &&
    choose(action) === "ask"
  )
    return {
      state: "ask",
      question:
        "Create a new self-hosted HQ, manage an existing HQ or join as an agent?",
    };
  if (action === "verify") {
    const server = need(opts.server);
    const pem = authority(resolve(need(opts.ca)), need(opts["ca-sha256"]));
    await preflight(server, pem, pickupPort(opts["pickup-port"]));
    return { state: "verified", claimSent: false, scope: "gateway TLS only" };
  }
  if (
    opts.pickup &&
    !(action === "join" || (action === "manage" && opts.invite))
  )
    throw Error("Pickup requires an invitation.");
  const bus = new Bus(await binary(), pickupPort(opts["pickup-port"]));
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
