ARG BASE=ghcr.io/chamvi/sandbox-dev:trixie
FROM ${BASE}

LABEL org.opencontainers.image.source="https://github.com/chamvi/chamvi" \
      org.opencontainers.image.description="chamvi sandbox workspace with the Claude Code CLI at a pinned version" \
      org.opencontainers.image.licenses="Apache-2.0 AND LicenseRef-Anthropic-Claude-Code"

# a new version changes these three together; the checksums are those of
# https://downloads.claude.ai/claude-code-releases/<version>/manifest.json
ARG CLAUDE_VERSION=2.1.358
ARG CLAUDE_SHA256_AMD64=b4867406bbf4053e627d466a46dde08b509962e4f0cd240deefc08ed440617d5
ARG CLAUDE_SHA256_ARM64=8e28298e689f84b8fbe66f09ecf9acade601a50383a2bf4631bb33dd1c21c401

RUN case "$(dpkg --print-architecture)" in \
        amd64) platform=linux-x64 checksum="$CLAUDE_SHA256_AMD64" ;; \
        arm64) platform=linux-arm64 checksum="$CLAUDE_SHA256_ARM64" ;; \
        *) echo 'no Claude Code build for this architecture' >&2; exit 1 ;; \
    esac \
    && curl -fsSL "https://downloads.claude.ai/claude-code-releases/$CLAUDE_VERSION/$platform/claude" -o /usr/local/bin/claude \
    && echo "$checksum  /usr/local/bin/claude" | sha256sum -c - \
    && chmod 0755 /usr/local/bin/claude

# the version is the image's: the CLI must not replace itself in a workspace
ENV DISABLE_AUTOUPDATER=1
