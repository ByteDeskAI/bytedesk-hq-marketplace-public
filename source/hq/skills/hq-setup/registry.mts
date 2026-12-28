import {
  directory,
  fields,
  location,
  type Entry,
  type Json,
  type Fields,
} from "./onboard.mts";
export type Api = (path: string, body?: Fields) => Json;
const index = "repos/ByteDeskAI/bytedesk-hq-marketplace-public/issues";
const proof = "/contents/.bytedesk/hq.json";
const repoPattern = /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9][a-z0-9._-]{0,99}$/i;
interface Projection extends Entry {
  repo: string;
}
function* requests(api: Api): Generator<Fields> {
  for (let page = 1; ; page++) {
    const rows = api(index + "?state=open&per_page=100&page=" + page);
    if (!Array.isArray(rows)) throw Error("Cannot read the directory.");
    for (const row of rows) {
      const item = fields(row);
      if (
        !item.pull_request &&
        item.title === "ByteDesk HQ registration" &&
        typeof item.body === "string"
      )
        yield item;
    }
    if (rows.length < 100) return;
  }
}
function manifest(api: Api, path: string): string {
  const data = fields(api(path));
  if (typeof data.content !== "string" || data.content.length > 4096)
    throw Error("Invalid public manifest.");
  return Buffer.from(data.content, "base64").toString("utf8");
}
function canonical(entry: Projection): string {
  return JSON.stringify(entry, null, 2) + "\n";
}
export function register(
  api: Api,
  operator: number,
  hq: string,
  publish: boolean,
  repo: string,
  country: string,
  region: string,
  city: string,
): Projection {
  if (!repoPattern.test(repo)) throw Error("Provide an owner/repository.");
  const path = "repos/" + repo;
  const info = fields(api(path));
  if (
    info.private !== false ||
    fields(info.permissions).admin !== true ||
    typeof info.id !== "number"
  )
    throw Error("Use a public repository you administer.");
  const entry = {
    hq,
    operator,
    repository: info.id,
    repo,
    ...location(country, region, city),
  };
  if (!publish) return entry;
  const data = canonical(entry);
  let prior: string | undefined;
  try {
    prior = manifest(api, path + proof);
  } catch {
    /* create-only PUT never supplies an overwrite SHA */
  }
  if (prior === undefined)
    api(path + proof, {
      message: "Register public HQ location",
      content: Buffer.from(data).toString("base64"),
    });
  if (manifest(api, path + proof) !== data)
    throw Error("Manifest conflict. Review the existing listing in GitHub.");
  const body = JSON.stringify({ repo, repository: info.id });
  for (const item of requests(api))
    if (item.body === body && fields(item.user).id === operator) return entry;
  api(index, { title: "ByteDesk HQ registration", body });
  return entry;
}
export function discover(api: Api): ReturnType<typeof directory> {
  const entries: Projection[] = [];
  for (const item of requests(api)) {
    try {
      const { repo, repository } = fields(JSON.parse(String(item.body)));
      const operator = fields(item.user).id;
      if (
        typeof operator !== "number" ||
        typeof repo !== "string" ||
        !repoPattern.test(repo)
      )
        continue;
      const path = "repos/" + repo,
        info = fields(api(path));
      if (
        info.id !== repository ||
        typeof repository !== "number" ||
        info.private !== false
      )
        continue;
      const data = manifest(api, path + proof),
        m = fields(JSON.parse(data));
      if (typeof m.hq !== "string" || !/^([a-z][a-z0-9_-]{0,31})$/.test(m.hq))
        continue;
      const entry = {
        hq: m.hq,
        operator,
        repository,
        repo,
        ...location(String(m.country), String(m.subdivision), String(m.city)),
      };
      if (data === canonical(entry)) entries.push(entry);
    } catch {
      continue;
    }
  }
  return directory(entries);
}
