# sandbox-claude-code

The workspace image for [`@chamvi/coding-claude-code`](../../packages/coding-claude-code): `ghcr.io/chamvi/sandbox-claude-code`.

## What is inside

[`sandbox-dev`](../sandbox-dev/README.md) and the [Claude Code](https://code.claude.com/docs) CLI at a pinned version, as `/usr/local/bin/claude`. The build checks the binary against a checksum in the Dockerfile. Auto-update is off (`DISABLE_AUTOUPDATER=1`): the backend's flags, and the fields and betas the model gateway lets through, are those of this version.

The image holds no credentials. The CLI gets a run token of the model gateway per task.

Claude Code is Anthropic's software under [its own terms](https://code.claude.com/docs/en/legal-and-compliance), not under the Apache-2.0 license of this repository. The image holds it unmodified, as Anthropic publishes it. chamvi is not affiliated with Anthropic.

## Using it

```bash
SANDBOX_PROVIDER=docker
SANDBOX_IMAGE=ghcr.io/chamvi/sandbox-claude-code:trixie
```

## Tags

Built for `linux/amd64` and `linux/arm64` by `.github/workflows/images.yml`, after `sandbox-dev`:

- `trixie`: the latest build, rebuilt weekly
- `<CLI version>`: the latest build with that CLI
- `<CLI version>-<short sha>`: one tag per commit on `master` that changes the images

## A new CLI version

1. Set `CLAUDE_VERSION` and both checksums in the Dockerfile, from `https://downloads.claude.ai/claude-code-releases/<version>/manifest.json`.
2. Compare what the CLI sends (`anthropic-beta`, the body's top-level keys, block types) with `packages/model-gateway/src/rules/constants.ts`: a dropped beta makes the provider refuse the field that needs it.

## Building locally

```bash
docker build -t chamvi/sandbox-claude-code:dev images/sandbox-claude-code
docker run --rm chamvi/sandbox-claude-code:dev claude --version
```
