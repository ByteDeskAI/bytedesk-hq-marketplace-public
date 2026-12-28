# ByteDesk HQ marketplace

Install the HQ onboarding skill and its Agent Bus dependency from one repository. You need Git, Node.js 22.18 or later and a current supported client. Check for a previously enabled Agent Bus plugin before installing. Avoid two active copies of the same MCP server.

## Claude Code

```sh
claude plugin marketplace add ByteDeskAI/bytedesk-hq-marketplace-public
claude plugin install hq@bytedesk-hq
```

Claude Code installs Agent Bus as a dependency. Reload plugins, then run `/hq:setup`. Use `/hq:doctor` to check a connection.

## Codex

```sh
codex plugin marketplace add ByteDeskAI/bytedesk-hq-marketplace-public
codex plugin add agent-bus@bytedesk-hq
codex plugin add hq@bytedesk-hq
```

Start a new session if needed and invoke `$hq-setup`.

## Instructions for an installing agent

Use the commands for the active client with the user's authorization. Respect trust prompts. If a reload is necessary, tell the user the resume command. Continue into the [setup skill](plugins/hq/skills/hq-setup/SKILL.md) using the original request. Ask about the role only if it is unclear. Keep server setup private by default. For other clients, use the portable skill if the client supports it and verify the Agent Bus CLI separately. Automatic installation is tested on Claude Code and Codex only.

The bundled Agent Bus plugin uses explicit setup by default. Do not use its upstream automatic first-run instructions for this distribution. Do not set AGENT_BUS_AUTO_SETUP for a guest. Installation alone does not create an operator, expose a broker, grant access or publish an HQ.

## Onboarding

Tell the skill “create a private HQ named orchard”, “manage orchard”, or “join as an agent with my invitation”. It only asks which path to take if you leave that out. It runs the Node CLI in the installed skill directory. Agent Bus 2.18 or newer in the 2.x series is required. On an empty machine the included installer verifies a signed release before installing it for your account.

- **Create** uses the authenticated GitHub CLI account and its numeric ID to register the owner. It provisions a private TLS NATS server with JetStream, a messaging authority and a lobby, then checks owner membership. Host data and private keys stay in the owner's home directory under `.bytedesk-hq`. Keep that directory private and backed up.
- **Manage** verifies the original GitHub user and existing local host. Use `--start` after reboot. A remote operator can connect using an invitation and their own authorized login. An operator mailbox does not grant host administration.
- **Join** verifies the pinned broker address, CA, identity and room membership. Use a private channel for invitations and a secret manager for the login. Agents never need to start their own NATS server.

The default host listens on loopback. Remote users need a reachable TLS address set up separately. The CLI launches a background process, not a login service. See the [command guide](plugins/hq/skills/hq-setup/SKILL.md) for previews, operator approval and post-reboot recovery.

## Optional public listing

Registration previews a public file in a dedicated repository you administer and a [directory issue](https://github.com/ByteDeskAI/bytedesk-hq-marketplace-public/issues) in this marketplace. Only publish after reviewing the exact location and identifiers. The directory command reads open issues and checks matching repository IDs, authors and public manifests. Results are grouped by country, subdivision and city. This establishes a repository link. It does not verify physical presence. Close your issue to delist. Never include broker addresses or credentials.

## Rebuild the marketplace

The HQ source is in `source/hq`. Agent Bus is vendored from the [Helms AI marketplace](https://github.com/Helms-AI/marketplace/tree/a503538d19e79e76c2b9bf229e796e29baba36c9/plugins/agent-bus) under its [MIT license](plugins/agent-bus/LICENSE). The build changes the setup default in detect-state.mjs so first-run role selection can happen before provisioning. Upstream changes require review of the workflow revision and the plugin tree ID in vendor.go.

```sh
mkdir -p .build
git clone --filter=blob:none --no-checkout https://github.com/Helms-AI/marketplace.git .build/helms
git -C .build/helms sparse-checkout set plugins/agent-bus
git -C .build/helms checkout --detach a503538d19e79e76c2b9bf229e796e29baba36c9
go run . .build/rebuilt
diff -ru plugins .build/rebuilt
go test -count=1 ./...
npm ci --ignore-scripts
npm test
node tests/live.mts
```

Use a fresh output directory on each build. Review differences and include updated snapshots with source changes. CI regenerates both packages, rejects drift and uploads a self-contained marketplace archive. No private HQ checkout or publishing token is needed.

The live test needs Go, a supported macOS, Windows or Linux environment, internet access to the signed Agent Bus release and a current Node runtime. It uses temporary homes, starts and stops an actual broker, and replaces GitHub API calls with a local fixture so tests cannot publish a listing. Pass an installed skill’s absolute run.mts path to test that installation.

## Private gateway compatibility

The HQ skill supports a non-consuming TLS check against the paired Agent Bus gateway. Confirm the public CA PEM digest through a trusted channel. See [device pairing](plugins/hq/skills/hq-setup/SKILL.md#private-tailscale-gateway) for the commands. macOS and Linux can use device pickup. Windows pickup requires Agent Bus 2.19 or later in the 2.x series. Use a secret manager with 2.18. Workshop supports paired invitations that include a pickup URL.

After an abrupt shutdown, manage --start can quarantine a stale service lock for a host started by this version. It requires a recorded process and matching directory identity, expired heartbeat, free listener and no other lock contents. Unknown locks or unconfirmed changes require inspection. This is not a substitute for an operating system startup service.
