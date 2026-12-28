#!/usr/bin/env node
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fields, type Fields } from "../source/hq/skills/hq-setup/onboard.mts";
const endpoint = process.argv[5];
const input = process.argv.includes("--input")
  ? fields(JSON.parse(readFileSync(0, "utf8")))
  : undefined;
const root = process.env.HOME!;
const proof = join(root, "proof.json"),
  issue = join(root, "issue.json");
const user = { type: "User", id: 123456 };
function response(): unknown {
  if (endpoint === "user") return user;
  if (endpoint === "repos/team/docs")
    return { id: 987, private: false, permissions: { admin: true } };
  if (endpoint === "repos/team/docs/contents/.bytedesk/hq.json") {
    if (input)
      writeFileSync(proof, JSON.stringify({ content: input.content }), {
        flag: "wx",
      });
    return JSON.parse(readFileSync(proof, "utf8")) as Fields;
  }
  if (
    endpoint === "repos/ByteDeskAI/bytedesk-hq-marketplace-public/issues" &&
    input
  ) {
    writeFileSync(issue, JSON.stringify({ ...input, user }), { flag: "wx" });
    return { number: 1 };
  }
  if (
    endpoint?.startsWith(
      "repos/ByteDeskAI/bytedesk-hq-marketplace-public/issues?",
    )
  )
    return existsSync(issue)
      ? [JSON.parse(readFileSync(issue, "utf8")) as Fields]
      : [];
  throw Error("Unexpected GitHub API operation.");
}
console.log(JSON.stringify(response()));
