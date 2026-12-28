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
```

Use a fresh output directory on each build. Review differences and include updated snapshots with source changes. CI regenerates both packages, rejects drift and uploads a self-contained marketplace archive. No private HQ checkout or publishing token is needed.
