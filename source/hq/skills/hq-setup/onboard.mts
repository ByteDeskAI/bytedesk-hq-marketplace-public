export type Role = "create" | "manage" | "join" | "ask";
export function choose(value: string): Role {
  if (value === "") return "ask";
  if (value === "create" || value === "manage" || value === "join")
    return value;
  throw Error("Choose create, manage or join.");
}
export type Json = string | number | boolean | null | Json[] | Fields;
export interface Fields {
  [key: string]: Json;
}
export function fields(value: unknown): Fields {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Expected an object.");
  // Values arrive from JSON.parse. Callers narrow each consumed field before use.
  return value as Fields;
}
export function checkBinding(
  binding: Fields,
  operator: number,
  hq: string,
): void {
  if (binding.operator !== operator || binding.hq !== hq)
    throw Error("This HQ belongs to another account or project.");
}
export interface Connection {
  agent: string;
  login: string;
  server: string;
  namespace: string;
  ca: string;
}
export function checkProfile(profile: Fields, b: Connection): void {
  if (profile.agent !== b.agent || profile.isolated !== true)
    throw Error("Profile is bound to a different identity.");
  for (const raw of [
    fields(profile.adapters).nats,
    profile.directory,
    profile.mailbox,
    fields(profile.protocol).registry,
  ]) {
    const n = fields(raw);
    if (
      n.user !== b.login ||
      n.namespace !== b.namespace ||
      n.provision !== false ||
      n.password_env !== "AGENT_BUS_INVITE_PASSWORD" ||
      !Array.isArray(n.servers) ||
      n.servers.length !== 1 ||
      n.servers[0] !== b.server ||
      fields(n.tls).ca_file !== b.ca
    )
      throw Error(
        "Connection differs from saved profile. Choose a fresh profile.",
      );
  }
}
export interface Location {
  country: string;
  subdivision: string;
  city: string;
}
export interface Entry extends Location {
  hq: string;
  operator: number;
  repository: number;
}
export function location(
  country: string,
  region: string,
  city: string,
): Location {
  const c = country.toUpperCase(),
    s = region.toUpperCase();
  if (
    !/^[A-Z]{2}$/.test(c) ||
    !s.startsWith(c + "-") ||
    !/^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(s) ||
    !/^\p{L}[\p{L}\p{M}\p{N} .'’-]{0,79}$/u.test(city.trim()) ||
    Object.hasOwn(Object.prototype, city.trim())
  )
    throw Error("Use a country code, matching subdivision and city.");
  return { country: c, subdivision: s, city: city.trim().normalize("NFC") };
}
type Index = Record<string, Record<string, Record<string, Entry[]>>>;
export function directory(rows: Entry[]): Index {
  const root: Index = {},
    seen = new Set<number>();
  for (const row of rows) {
    if (seen.has(row.repository)) continue;
    seen.add(row.repository);
    const { country, subdivision, city } = location(
      row.country,
      row.subdivision,
      row.city,
    );
    const cities = ((root[country] ??= {})[subdivision] ??= {});
    (cities[city] ??= []).push(row);
  }
  return root;
}
