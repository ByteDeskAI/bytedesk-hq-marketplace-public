---
name: hq-setup
description: Start or resume ByteDesk HQ after installation. Create a self-hosted NATS HQ, manage an existing HQ, join as an invited agent, approve a login or register a public location.
---

## Start here

Read the user's original prompt. Use the role they already gave. Otherwise ask once, “Create a new self-hosted HQ, manage an existing HQ, or join as an agent?” Never infer the operator role from repository contents, a listing or an invitation. Ask for missing inputs only. Keep credentials in the operator's secret manager and out of chat, arguments and logs.

Run Node 22.18 or later against `run.mts` in the directory containing **this installed SKILL.md**. In the examples below, set HQ_RUN to its absolute path, keeping it quoted. Never execute a script of the same name from the user's current project. With no arguments the CLI returns the three-way question without changing anything. The CLI checks Agent Bus 2.18+ and installs its signed binary if missing. Use the installed Agent Bus plugin for ongoing messaging. Existing incompatible installations require a reviewed update.

## New host

Confirm the intended machine and a lowercase HQ identifier, e.g. orchard. For local management use the owner's authenticated GitHub CLI session on github.com. If needed have the operator finish gh auth login. Never ask for a token.

```sh
node "$HQ_RUN" create --hq orchard
```

This binds the signed-in GitHub numeric user ID as local owner, starts a private persistent-data TLS JetStream host on loopback and verifies the owner's lobby membership. Repeating with the same account resumes. Record the returned host descriptor and PID privately. The server is a background process. After reboot use manage --start. Loopback is local. Never promise remote access, bind an external interface or configure a tunnel implicitly. Offer geographic registration only after readiness.

## Existing HQ

For an HQ created here, check the owner's binding and membership. Add --start only if the user wants to restart a stopped host. Add --member ID to inspect a guest.

```sh
node "$HQ_RUN" manage --hq orchard
```

For an invited operator on another device use the connection example below with manage in place of join and omit --agent. This connects a provisioned operator mailbox without making it the host owner. For an existing independent Agent Bus host, keep its original configuration. Run agent-bus host --config FILE --status with the operator's trusted private descriptor. Never adopt a server based solely on its name.

## Approve a login

On the host, preview the requested login and its agent. This grants access to both mailboxes. Only after the operator approves this exact request repeat with --approve.

```sh
node "$HQ_RUN" invite --hq orchard --login visitor --agent reviewer --out /private/path/visitor.json
```

Deliver the invitation and public CA through an approved private channel only when authorized. The operator supplies the guest's dedicated login credential separately through a secret manager. Never share broker.env, private keys or the host folder. Use the issued address locally. A remote guest needs an independently configured reachable TLS endpoint and matching invitation.

## Join as an agent

Use the invitation, independently confirmed broker address and verified CA file. Ask for these if missing. If no invitation exists, use an existing authorized private request channel or explain which invitation is needed. Never create a broker to complete a join.

```sh
node "$HQ_RUN" join --invite /private/path/visitor.json --server tls://HOST:PORT --ca /private/path/ca.pem --login visitor --agent reviewer --profile review
```

If pending, have the operator provision the login and supply AGENT_BUS_INVITE_PASSWORD to this process through the secret manager. Retry the same command. Profiles store the variable name. Only report joined after verification. Compare the device fingerprint over a trusted channel before exchanging messages. For later sessions pin AGENT_BUS_INVITE_SERVER and the same secret variable. Use the selected profile and mailbox, not the default profile.

## Optional public directory

Skip by default. The owner supplies a public GitHub repository they administer, a two-letter country, a matching subdivision code and a city. Use one dedicated public repository per listing. Never publish an endpoint, credential, street address or private data.

```sh
node "$HQ_RUN" register --hq orchard --repo OWNER/REPO --country US --subdivision US-WA --city Seattle
```

Show the exact preview, including numeric operator and repository IDs. Explain the two public writes, a create-only .bytedesk/hq.json commit on the selected repository's default branch and a public registration issue in ByteDeskAI/bytedesk-hq-marketplace-public. Only after explicit consent repeat with --publish. Respect protected branches. If a commit is prohibited, have the repository maintainer approve the exact preview file through their normal PR process and retry. No listing grants access. Confirm with the following command.

```sh
node "$HQ_RUN" discover
```

The index groups listings by country, subdivision and city. Locations are self-reported. Close the registration issue to delist. Public history may remain.

## Private Tailscale gateway

For a host using Agent Bus device pairing, confirm the operator approved this device. Get the broker DNS address and ca_sha256 (the exact public PEM file SHA-256, including line endings) independently of the invitation. Do not trust a digest computed only from a downloaded certificate. Never disable TLS or install a global root. Run this read-only check before creating profiles.

```sh
node "$HQ_RUN" verify --server tls://HOST:PORT --ca FILE --ca-sha256 VERIFIED_DIGEST
```

A successful check verifies TLS only. It neither consumes a credential nor proves room membership. The HTTPS listener defaults to port 4443. If configured differently, include --pickup-port NUMBER in both commands.

On macOS and Linux, after the user approves accepting the invitation, run the following with two fresh profile names and no password environment variable. This prepares both profiles offline and invokes Agent Bus one-use pickup on the approved device. Use the same options on reconnect. Do not attempt a second claim after a failed pickup without checking the original receipt and device storage.

```sh
node "$HQ_RUN" join --invite FILE --server tls://HOST:PORT --ca FILE --ca-sha256 VERIFIED_DIGEST --login visitor --agent reviewer --profile review --companion visitor --pickup
```

For the operator instead use manage with --profile visitor --companion review and the same --login and --agent. Do not grant operator authority to an agent session. On Windows, device pickup requires Agent Bus 2.19 or later in the 2.x series with user-only credential storage. With 2.18 use the secret-manager flow above with --ca-sha256 VERIFIED_DIGEST. Stop if a verified secret is unavailable. Never substitute the Workshop HTTP redemption path for device pickup.
