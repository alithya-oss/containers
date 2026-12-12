# syntax=docker/dockerfile:1
# =============================================================================
# Kirocrew custom container image
#
# Built on the official Kiro Crew base image (gateway, entrypoint, Python 3.12),
# layering the extra tooling the agent needs:
#   - Node.js 22 (nvm) + Corepack Yarn 4.x / pnpm
#   - Playwright + browsers, @playwright/cli (browser rendering)
#   - LikeC4 CLI, CALM CLI (@finos/calm-cli)
#   - OpenSpec CLI (@fission-ai/openspec) — spec-driven development
#   - BMAD Method CLI (bmad-method) — agile AI-driven development workflows
#   - CodeGraph CLI (@colbymchenry/codegraph) — local code knowledge graph (MCP)
#   - Strands Agents CLI (@strands-agents/cli)
#   - Coding-agent harness CLIs: pi, opencode, claude, codex, copilot
#   - ACP adapters (codex-acp, claude-agent-acp, pi-acp) and DeepSeek harness (dsh)
#   - pdftotext (poppler-utils), TinyTeX (lualatex/xelatex)
#   - Bun (ai-job-search CLIs), ffmpeg (voice STT decoder)
#   - gh / glab / acli git-forge CLIs (GitHub / GitLab / Bitbucket)
#   - Tailscale (tailscale CLI + tailscaled daemon)
#   - hadolint (Dockerfile linter)
#   - goose (Block's open-source AI agent CLI)
#   - go-task (`task`, Taskfile runner)
#   - AI-DLC (awslabs/aidlc-workflows) — AI-Driven Life Cycle workflow CLI
#   - AWS Session Manager plugin (aws ssm start-session)
#   - KiroCrew [voice] Python extra (pywhispercpp/boto3/amazon-transcribe + piper-tts)
#   - faiss-cpu (episodic-memory accelerator)
#
# Hardening: keeps the base non-root `kirocrew` user (UID 1000), pinned base
# image + tool versions, no secrets in layers, preserves the upstream entrypoint.
# =============================================================================

# renovate: datasource=docker depName=ghcr.io/kirodotdev/kirocrew
ARG KIROCREW_BASE_TAG='0.14.3'
FROM ghcr.io/kirodotdev/kirocrew:${KIROCREW_BASE_TAG}@sha256:81581a6f110985a12a0435090f2cdb1f5bca9f2f9ec001067cbd9a6bd3ab3947

ARG APP_USER="kirocrew"
ARG APP_UID="1000"

# Fix: https://github.com/hadolint/hadolint/wiki/DL4006
SHELL ["/bin/bash", "-o", "pipefail", "-c"]

# -----------------------------------------------------------------------------
# Additional OS dependencies (installed as root).
#   - poppler-utils -> pdftotext; perl/xz-utils -> TinyTeX installer
#   - ffmpeg -> KiroCrew voice STT audio decoder
# -----------------------------------------------------------------------------
USER root
ENV DEBIAN_FRONTEND=noninteractive
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update -yqq \
    && apt-get install -yqq --no-install-recommends \
        'ca-certificates' \
        'curl' \
        'wget' \
        'unzip' \
        'git' \
        'perl' \
        'xz-utils' \
        'poppler-utils' \
        'ffmpeg' \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# -----------------------------------------------------------------------------
# AWS Session Manager plugin (required by `aws ssm start-session`). AWS only
# publishes a rolling "latest" .deb per architecture, so it cannot be pinned.
# -----------------------------------------------------------------------------
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    case "$(dpkg --print-architecture)" in \
        amd64) SSM_ARCH='ubuntu_64bit' ;; \
        arm64) SSM_ARCH='ubuntu_arm64' ;; \
        *) echo "Unsupported architecture for session-manager-plugin" >&2; exit 1 ;; \
    esac \
    && curl -fsSL -o /tmp/session-manager-plugin.deb \
        "https://s3.amazonaws.com/session-manager-downloads/plugin/latest/${SSM_ARCH}/session-manager-plugin.deb" \
    && apt-get update -yqq \
    && apt-get install -yqq --no-install-recommends /tmp/session-manager-plugin.deb \
    && rm -f /tmp/session-manager-plugin.deb \
    && session-manager-plugin --version \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# -----------------------------------------------------------------------------
# Python packages for the gateway, installed into its interpreter via
# `/usr/local/bin/python3.12 -m pip` so they land in the gateway site-packages
# (importable by KiroCrew). One resolver pass and one layer for all of them, so
# shared dependencies (numpy, boto3/botocore, ...) cannot end up with
# conflicting pins, and `pip check` verifies the final set.
#   - KiroCrew [voice] extra: KiroCrew is not on PyPI, so install the extra's
#     distributions with the ranges the wheel metadata declares (voice +
#     voice-aws), plus piper-tts for local Text-to-Speech.
#   - faiss-cpu: optional vector-search accelerator for episodic memory recall
#     (kiro_crew falls back to a slower stdlib path without it).
#   - strands-harness: Strands agent harness.
# All resolve to prebuilt wheels.
# -----------------------------------------------------------------------------
# renovate: datasource=pypi depName=pywhispercpp
ARG PYWHISPERCPP_SPEC='pywhispercpp>=1.5,<2'
# renovate: datasource=pypi depName=boto3
ARG BOTO3_SPEC='boto3>=1.34,<2'
# renovate: datasource=pypi depName=amazon-transcribe
ARG AMAZON_TRANSCRIBE_SPEC='amazon-transcribe>=0.6,<1'
# renovate: datasource=pypi depName=piper-tts
ARG PIPER_TTS_SPEC='piper-tts>=1.3,<2'
# renovate: datasource=pypi depName=faiss-cpu
ARG FAISS_CPU_SPEC='faiss-cpu>=1.9,<2'
# renovate: datasource=pypi depName=strands-harness
ARG STRANDS_HARNESS_VERSION='0.6.0'
RUN /usr/local/bin/python3.12 -m pip install --no-cache-dir --root-user-action=ignore \
        "${PYWHISPERCPP_SPEC}" \
        "${BOTO3_SPEC}" \
        "${AMAZON_TRANSCRIBE_SPEC}" \
        "${PIPER_TTS_SPEC}" \
        "${FAISS_CPU_SPEC}" \
        "strands-harness==${STRANDS_HARNESS_VERSION}" \
    && /usr/local/bin/python3.12 -m pip check \
    && /usr/local/bin/python3.12 -c 'import pywhispercpp, boto3, amazon_transcribe, piper, faiss' \
    && command -v piper > /dev/null \
    && /usr/local/bin/python3.12 -m pip show strands-harness > /dev/null

# -----------------------------------------------------------------------------
# Wheels for the Strands harness venv Kiro Crew actually runs. Kiro Crew only
# launches the Strands CLI with <config dir>/pi-gate/strands/.venv holding the
# exact strands-harness release it verified (STRANDS_PYTHON_REQUIREMENT, read
# from the installed kiro_crew so it follows base-image bumps). That path is on
# the mounted /home/kirocrew volume, so it cannot be baked: the wheels are
# downloaded here and `kirocrew-strands-venv` builds the venv offline at
# container start (see kirocrew-image-entrypoint). Since kirocrew 0.14.1 the
# requirement carries extras (e.g.
# strands-harness[anthropic,gemini,litellm,ollama,openai]==0.6.0), so the
# sanity check below accepts an optional [extras] group.
# -----------------------------------------------------------------------------
RUN mkdir -p /opt/strands-harness \
    && /usr/local/bin/python3.12 -c 'from kiro_crew.agent_sdk.backends import STRANDS_PYTHON_REQUIREMENT as r; print(r)' \
        > /opt/strands-harness/requirement.txt \
    && grep -Eqx 'strands-harness(\[[A-Za-z0-9_,.-]+\])?==[0-9][A-Za-z0-9.]*' /opt/strands-harness/requirement.txt \
    && /usr/local/bin/python3.12 -m pip download --no-cache-dir --only-binary=:all: \
        --dest /opt/strands-harness/wheels "$(cat /opt/strands-harness/requirement.txt)" \
    && chmod -R a+rX /opt/strands-harness
# -----------------------------------------------------------------------------
# Node.js 22 via nvm, installed to /opt/nvm (not the user's home) so a mounted
# /home/kirocrew volume cannot shadow it. node/npm/npx are symlinked into
# /usr/local/bin so they resolve on the default PATH, even in a stripped exec
# shell. Global npm packages use /usr/local as prefix for the same reason.
# -----------------------------------------------------------------------------
USER root

# renovate: datasource=node-version depName=node
ARG NODE_VERSION='22.23.5'
# renovate: datasource=github-tags depName=nvm-sh/nvm extractVersion=^v(?<version>.+)$
ARG NVM_VERSION='0.40.8'
# renovate: datasource=npm depName=playwright
ARG PLAYWRIGHT_VERSION='1.65.1'

ENV NVM_DIR="/opt/nvm"
RUN mkdir -p "${NVM_DIR}" \
    && curl -o- "https://raw.githubusercontent.com/nvm-sh/nvm/v${NVM_VERSION}/install.sh" | bash \
    && . "${NVM_DIR}/nvm.sh" \
    && nvm install "${NODE_VERSION}" \
    && nvm alias default "${NODE_VERSION}" \
    && nvm use default \
    && ln -sf "${NVM_DIR}/versions/node/v${NODE_VERSION}/bin/node" /usr/local/bin/node \
    && ln -sf "${NVM_DIR}/versions/node/v${NODE_VERSION}/bin/npm" /usr/local/bin/npm \
    && ln -sf "${NVM_DIR}/versions/node/v${NODE_VERSION}/bin/npx" /usr/local/bin/npx \
    && node --version && npm --version

ENV NODE_PATH="${NVM_DIR}/versions/node/v${NODE_VERSION}/lib/node_modules"
ENV PATH="${NVM_DIR}/versions/node/v${NODE_VERSION}/bin:${PATH}"

# -----------------------------------------------------------------------------
# Corepack-managed Yarn 4.x and pnpm; shims written to /usr/local/bin.
# -----------------------------------------------------------------------------
# renovate: datasource=npm depName=@yarnpkg/cli-dist
ARG YARN_VERSION='4.18.1'
# renovate: datasource=npm depName=pnpm
ARG PNPM_VERSION='12.21.0'
RUN . "${NVM_DIR}/nvm.sh" \
    && corepack enable --install-directory /usr/local/bin \
    && corepack prepare "yarn@${YARN_VERSION}" --activate \
    && corepack prepare "pnpm@${PNPM_VERSION}" --activate \
    && /usr/local/bin/yarn --version \
    && /usr/local/bin/pnpm --version

# -----------------------------------------------------------------------------
# Global Node CLIs (Playwright, LikeC4, CALM, @playwright/cli, OpenSpec, BMAD),
# installed under /opt and symlinked into /usr/local/bin so they resolve on the
# default PATH. OpenSpec (@fission-ai/openspec) is the spec-driven development
# CLI the agent uses to draft/review reviewable change specs before coding.
# BMAD (bmad-method) installs its agile AI-driven workflow bundles into a
# project (`bmad install`), alongside OpenSpec and AI-DLC.
# -----------------------------------------------------------------------------
# renovate: datasource=npm depName=likec4
ARG LIKEC4_VERSION='1.61.0'
# renovate: datasource=npm depName=@finos/calm-cli
ARG CALM_CLI_VERSION='1.72.0'
# renovate: datasource=npm depName=@playwright/cli
ARG PLAYWRIGHT_CLI_VERSION='0.1.24'
# renovate: datasource=npm depName=@fission-ai/openspec
ARG OPENSPEC_VERSION='1.17.0'
# renovate: datasource=npm depName=bmad-method
ARG BMAD_METHOD_VERSION='6.12.4'
# renovate: datasource=npm depName=@colbymchenry/codegraph
ARG CODEGRAPH_VERSION='1.6.4'
# renovate: datasource=npm depName=@strands-agents/cli
ARG STRANDS_CLI_VERSION='0.6.0'
# renovate: datasource=npm depName=@mariozechner/pi-coding-agent
ARG PI_CODING_AGENT_VERSION='0.73.1'
# renovate: datasource=npm depName=opencode-ai
ARG OPENCODE_VERSION='1.19.5'
# renovate: datasource=npm depName=@anthropic-ai/claude-code
ARG CLAUDE_CODE_VERSION='2.1.326'
# renovate: datasource=npm depName=@openai/codex
ARG CODEX_VERSION='0.169.0'
# renovate: datasource=npm depName=@github/copilot
ARG COPILOT_CLI_VERSION='1.0.100'
# renovate: datasource=npm depName=@zed-industries/codex-acp
ARG CODEX_ACP_VERSION='0.16.0'
# renovate: datasource=npm depName=@agentclientprotocol/claude-agent-acp
ARG CLAUDE_AGENT_ACP_VERSION='0.107.3'
# renovate: datasource=npm depName=pi-acp
ARG PI_ACP_VERSION='0.0.34'
# renovate: datasource=npm depName=@deepseek-ai/dsh
ARG DSH_VERSION='0.2.0-rc.2'
RUN . "${NVM_DIR}/nvm.sh" \
    && npm install -g \
        "playwright@${PLAYWRIGHT_VERSION}" \
        "likec4@${LIKEC4_VERSION}" \
        "@finos/calm-cli@${CALM_CLI_VERSION}" \
        "@playwright/cli@${PLAYWRIGHT_CLI_VERSION}" \
        "@fission-ai/openspec@${OPENSPEC_VERSION}" \
        "bmad-method@${BMAD_METHOD_VERSION}" \
        "@colbymchenry/codegraph@${CODEGRAPH_VERSION}" \
        "@strands-agents/cli@${STRANDS_CLI_VERSION}" \
        "@mariozechner/pi-coding-agent@${PI_CODING_AGENT_VERSION}" \
        "opencode-ai@${OPENCODE_VERSION}" \
        "@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}" \
        "@openai/codex@${CODEX_VERSION}" \
        "@github/copilot@${COPILOT_CLI_VERSION}" \
        "@zed-industries/codex-acp@${CODEX_ACP_VERSION}" \
        "@agentclientprotocol/claude-agent-acp@${CLAUDE_AGENT_ACP_VERSION}" \
        "pi-acp@${PI_ACP_VERSION}" \
        "@deepseek-ai/dsh@${DSH_VERSION}" \
    && npm cache clean --force \
    && nvm_bin="${NVM_DIR}/versions/node/v${NODE_VERSION}/bin" \
    && for c in playwright playwright-cli likec4 calm openspec bmad bmad-method codegraph strands pi opencode claude codex copilot codex-acp claude-agent-acp pi-acp dsh; do \
         [ -e "${nvm_bin}/${c}" ] && ln -sf "${nvm_bin}/${c}" "/usr/local/bin/${c}"; \
       done \
    && command -v playwright playwright-cli likec4 openspec bmad codegraph strands pi opencode claude codex copilot codex-acp claude-agent-acp pi-acp dsh > /dev/null

# Playwright browsers live outside the home volume, at a fixed path.
ENV PLAYWRIGHT_BROWSERS_PATH="/opt/ms-playwright"

# Browser OS dependencies (apt), driven by the pinned Playwright.
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update -yqq \
    && playwright install-deps chromium firefox webkit \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# Browser binaries into the fixed non-volume cache (as root). Hand ownership to
# the non-root runtime user: playwright / @playwright/cli write a browser
# registry + lock files (.links, per-browser markers) into
# PLAYWRIGHT_BROWSERS_PATH at runtime even when the binary already exists, so a
# read-only (chmod a+rX) tree causes EACCES. chown lets the user write those
# metadata files while keeping the pre-installed browsers.
RUN playwright install chromium firefox webkit \
    && playwright-cli install-browser chromium \
    && chown -R "${APP_UID}:${APP_UID}" /opt/ms-playwright \
    && chmod -R u+rwX /opt/ms-playwright

# -----------------------------------------------------------------------------
# LaTeX toolchain (TinyTeX) for compiling CVs / cover letters.
# ref: https://github.com/fjudith/ai-job-search/blob/master/SETUP.md
# Minimal TeX Live providing `lualatex` (CV) and `xelatex` (cover letter) plus
# the CTAN packages the stock templates require. The installer creates
# ${TINYTEX_DIR}/.TinyTeX, so TINYTEX_DIR=/opt yields /opt/.TinyTeX.
# -----------------------------------------------------------------------------
# renovate: datasource=github-releases depName=rstudio/tinytex-releases versioning=loose extractVersion=^v(?<version>.+)$
ARG TINYTEX_VERSION='2026.11'
ENV PATH="/opt/.TinyTeX/bin/x86_64-linux:${PATH}"
RUN set -e \
    && wget -qO /tmp/install-tinytex.sh "https://yihui.org/tinytex/install-bin-unix.sh" \
    && TINYTEX_VERSION="${TINYTEX_VERSION}" TINYTEX_DIR=/opt sh /tmp/install-tinytex.sh \
    && rm -f /tmp/install-tinytex.sh \
    && export PATH="/opt/.TinyTeX/bin/x86_64-linux:${PATH}" \
    && command -v tlmgr \
    && tlmgr update --self \
    && tlmgr install \
        moderncv fontawesome5 fontawesome6 academicons import luatexbase pgf \
        titlesec textpos xltxtra xunicode cite realscripts needspace \
    && for b in /opt/.TinyTeX/bin/x86_64-linux/*; do ln -sf "$b" "/usr/local/bin/$(basename "$b")"; done \
    && lualatex --version > /dev/null \
    && xelatex --version > /dev/null

# -----------------------------------------------------------------------------
# Bun (runtime for the ai-job-search job-portal CLIs), pinned.
# -----------------------------------------------------------------------------
# renovate: datasource=github-releases depName=oven-sh/bun extractVersion=^bun-v(?<version>.+)$
ARG BUN_VERSION='1.4.4'
ENV BUN_INSTALL="/opt/bun"
ENV PATH="${BUN_INSTALL}/bin:${PATH}"
RUN curl -fsSL https://bun.sh/install | bash -s "bun-v${BUN_VERSION}" \
    && ln -sf "${BUN_INSTALL}/bin/bun" /usr/local/bin/bun \
    && ln -sf "${BUN_INSTALL}/bin/bun" /usr/local/bin/bunx \
    && /usr/local/bin/bun --version

# -----------------------------------------------------------------------------
# Git-forge CLIs, so the agent can drive pull/merge requests across providers:
#   - gh   -> GitHub CLI       (cli/cli, official release tarball)
#   - glab -> GitLab CLI       (gitlab-org/cli, official release tarball)
#   - acli -> Atlassian CLI    (official; covers Bitbucket + Jira/Confluence)
# gh/glab are extracted under /opt and their binaries symlinked into
# /usr/local/bin. acli is a single binary installed straight into
# /usr/local/bin. All resolve on the default PATH (incl. stripped exec) and live
# outside the /home/kirocrew volume. Atlassian only publishes a `latest` binary
# (no per-version URL), so acli cannot be URL-pinned like the others.
# -----------------------------------------------------------------------------
USER root
# renovate: datasource=github-releases depName=cli/cli extractVersion=^v(?<version>.+)$
ARG GH_VERSION='2.104.0'
# renovate: datasource=gitlab-releases depName=gitlab-org/cli registryUrl=https://gitlab.com extractVersion=^v(?<version>.+)$
ARG GLAB_VERSION='1.130.0'
RUN set -e \
    && arch="$(dpkg --print-architecture)" \
    # --- GitHub CLI (gh) ---
    && curl -fsSL -o /tmp/gh.tar.gz \
        "https://github.com/cli/cli/releases/download/v${GH_VERSION}/gh_${GH_VERSION}_linux_${arch}.tar.gz" \
    && mkdir -p /opt/gh \
    && tar --no-same-owner -xzf /tmp/gh.tar.gz -C /opt/gh --strip-components=1 \
    && ln -sf /opt/gh/bin/gh /usr/local/bin/gh \
    # --- GitLab CLI (glab) ---
    && curl -fsSL -o /tmp/glab.tar.gz \
        "https://gitlab.com/gitlab-org/cli/-/releases/v${GLAB_VERSION}/downloads/glab_${GLAB_VERSION}_linux_${arch}.tar.gz" \
    && mkdir -p /opt/glab \
    && tar --no-same-owner -xzf /tmp/glab.tar.gz -C /opt/glab \
    && ln -sf /opt/glab/bin/glab /usr/local/bin/glab \
    # --- Atlassian CLI (acli): Bitbucket + Jira/Confluence ---
    && acli_arch="$(case "${arch}" in arm64) echo arm64;; *) echo amd64;; esac)" \
    && curl -fsSL -o /usr/local/bin/acli \
        "https://acli.atlassian.com/linux/latest/acli_linux_${acli_arch}/acli" \
    && chmod 0755 /usr/local/bin/acli \
    && rm -f /tmp/gh.tar.gz /tmp/glab.tar.gz \
    # The gh/glab release tarballs bake a non-root uploader uid/gid into their
    # entries; even extracted as root (with --no-same-owner) the dirs/files must
    # end up owned by the runtime user, because the Kiro Crew gateway refuses a
    # gh/glab binary owned by a DIFFERENT user than the one it runs as (UID 1000)
    # or one that is world-writable. Normalise ownership + perms on everything
    # the gateway resolves (the /opt trees and the real acli binary).
    && chown -R "${APP_UID}:${APP_UID}" /opt/gh /opt/glab /usr/local/bin/acli \
    && chmod -R go-w /opt/gh /opt/glab \
    && gh --version \
    && glab --version \
    && acli --version
USER ${APP_UID}

# -----------------------------------------------------------------------------
# AWS CLI v2 — installed under /opt (outside the /home/kirocrew volume) with its
# `aws` entrypoint symlinked into /usr/local/bin so it resolves on the default
# PATH, incl. a stripped exec shell. Uses AWS's official bundled installer.
# -----------------------------------------------------------------------------
USER root
# renovate: datasource=github-releases depName=aws/aws-cli extractVersion=^(?<version>.+)$
ARG AWSCLI_VERSION='2.40.3'
RUN set -e \
    && arch="$(case "$(dpkg --print-architecture)" in arm64) echo aarch64;; *) echo x86_64;; esac)" \
    && curl -fsSL -o /tmp/awscliv2.zip \
        "https://awscli.amazonaws.com/awscli-exe-linux-${arch}-${AWSCLI_VERSION}.zip" \
    && unzip -q /tmp/awscliv2.zip -d /tmp \
    && /tmp/aws/install --install-dir /opt/aws-cli --bin-dir /usr/local/bin \
    && rm -rf /tmp/awscliv2.zip /tmp/aws \
    && aws --version
USER ${APP_UID}

# -----------------------------------------------------------------------------
# Tailscale (tailscale CLI + tailscaled daemon), from the official static
# release tarball. Same pattern as gh/glab above: an arch-aware download of the
# pinned `.tgz`, extracted under /opt with the two binaries symlinked into
# /usr/local/bin so they resolve on the default PATH (incl. a stripped exec
# shell) and live outside the /home/kirocrew volume. The tarball's top-level
# dir is flattened with --strip-components=1; its bundled systemd units are not
# extracted (a container runs tailscaled directly, not under systemd).
#
# Running tailscaled still needs the host to grant NET_ADMIN + /dev/net/tun at
# RUN time — this layer only ships the binaries.
# -----------------------------------------------------------------------------
USER root
# renovate: datasource=github-releases depName=tailscale/tailscale extractVersion=^v(?<version>.+)$
ARG TAILSCALE_VERSION='1.104.7'
RUN set -e \
    && arch="$(dpkg --print-architecture)" \
    && curl -fsSL -o /tmp/tailscale.tgz \
        "https://pkgs.tailscale.com/stable/tailscale_${TAILSCALE_VERSION}_${arch}.tgz" \
    && mkdir -p /opt/tailscale \
    && tar -xzf /tmp/tailscale.tgz -C /opt/tailscale --strip-components=1 \
        "tailscale_${TAILSCALE_VERSION}_${arch}/tailscale" \
        "tailscale_${TAILSCALE_VERSION}_${arch}/tailscaled" \
    && ln -sf /opt/tailscale/tailscale /usr/local/bin/tailscale \
    && ln -sf /opt/tailscale/tailscaled /usr/local/bin/tailscaled \
    && rm -f /tmp/tailscale.tgz \
    && tailscale --version \
    && tailscaled --version
USER ${APP_UID}

# -----------------------------------------------------------------------------
# hadolint — Dockerfile linter, so the agent can lint Dockerfiles at runtime
# (same tool the repo's CI gate uses). Single static binary (like acli),
# installed straight into /usr/local/bin so it resolves on the default PATH
# (incl. a stripped exec shell) and lives outside the /home/kirocrew volume.
# Upstream publishes per-arch binaries named hadolint-linux-{x86_64,arm64}.
# -----------------------------------------------------------------------------
USER root
# renovate: datasource=github-releases depName=hadolint/hadolint extractVersion=^v(?<version>.+)$
ARG HADOLINT_VERSION='2.15.1'
RUN set -e \
    && arch="$(case "$(dpkg --print-architecture)" in arm64) echo arm64;; *) echo x86_64;; esac)" \
    && curl -fsSL -o /usr/local/bin/hadolint \
        "https://github.com/hadolint/hadolint/releases/download/v${HADOLINT_VERSION}/hadolint-linux-${arch}" \
    && chmod 0755 /usr/local/bin/hadolint \
    && hadolint --version
USER ${APP_UID}

# -----------------------------------------------------------------------------
# goose — Block's open-source AI agent CLI (block/goose). Single binary
# shipped in a tarball (entry `./goose`), installed straight into
# /usr/local/bin so it resolves on the default PATH (incl. a stripped exec
# shell) and lives outside the /home/kirocrew volume. Upstream names per-arch
# builds goose-{x86_64,aarch64}-unknown-linux-gnu.tar.gz (glibc, matches the
# Debian base).
# -----------------------------------------------------------------------------
USER root
# renovate: datasource=github-releases depName=block/goose extractVersion=^v(?<version>.+)$
ARG GOOSE_VERSION='1.59.1'
RUN set -e \
    && arch="$(case "$(dpkg --print-architecture)" in arm64) echo aarch64;; *) echo x86_64;; esac)" \
    && curl -fsSL -o /tmp/goose.tar.gz \
        "https://github.com/block/goose/releases/download/v${GOOSE_VERSION}/goose-${arch}-unknown-linux-gnu.tar.gz" \
    && tar --no-same-owner -xzf /tmp/goose.tar.gz -C /usr/local/bin ./goose \
    && chmod 0755 /usr/local/bin/goose \
    && rm -f /tmp/goose.tar.gz \
    && goose --version
USER ${APP_UID}

# -----------------------------------------------------------------------------
# go-task (`task`) — Taskfile runner (go-task/task). Single static binary in a
# tarball (entry `task`), installed straight into /usr/local/bin so it
# resolves on the default PATH (incl. a stripped exec shell) and lives outside
# the /home/kirocrew volume. Upstream names per-arch builds
# task_linux_{amd64,arm64}.tar.gz.
# -----------------------------------------------------------------------------
USER root
# renovate: datasource=github-releases depName=go-task/task extractVersion=^v(?<version>.+)$
ARG GO_TASK_VERSION='3.54.0'
RUN set -e \
    && arch="$(dpkg --print-architecture)" \
    && curl -fsSL -o /tmp/task.tar.gz \
        "https://github.com/go-task/task/releases/download/v${GO_TASK_VERSION}/task_linux_${arch}.tar.gz" \
    && tar --no-same-owner -xzf /tmp/task.tar.gz -C /usr/local/bin task \
    && chmod 0755 /usr/local/bin/task \
    && rm -f /tmp/task.tar.gz \
    && task --version
USER ${APP_UID}

# -----------------------------------------------------------------------------
# AI-DLC (awslabs/aidlc-workflows) — AI-Driven Life Cycle workflow CLI that
# steers coding agents through plan/design/build stages (`aidlc`).
#
# Upstream ships no npm package: the native installer downloads the per-arch
# binary plus the matching harness-runtime tarball, verifies both against the
# release checksums, and applies them through the binary's own lifecycle
# command. That installer is per-user by design — it refuses root unless
# `--allow-root` is passed, and even then requires HOME to be root-owned and
# both destinations to live inside it. So HOME is pointed at /opt/aidlc for
# this layer, which also keeps the install off the /home/kirocrew volume.
#
# The generated launcher bakes in absolute paths, so the tree cannot be moved
# afterwards; it is installed straight at its final location. The installer
# writes 0600/0700 (per-user install), so ownership is handed to the non-root
# runtime user, which also keeps `aidlc update`/`use`/`rollback` usable.
# -----------------------------------------------------------------------------
USER root
# renovate: datasource=github-releases depName=awslabs/aidlc-workflows extractVersion=^v(?<version>.+)$
ARG AIDLC_VERSION='2.11.5'
RUN set -e \
    && mkdir -p /opt/aidlc \
    && curl -fsSL -o /tmp/aidlc-install.sh \
        "https://github.com/awslabs/aidlc-workflows/releases/download/v${AIDLC_VERSION}/install.sh" \
    && HOME=/opt/aidlc \
       AIDLC_ALLOW_ROOT=1 \
       AIDLC_BIN_DIR=/opt/aidlc/bin \
       AIDLC_INSTALL_ROOT=/opt/aidlc/share/aidlc \
       sh /tmp/aidlc-install.sh --version "${AIDLC_VERSION}" --quiet \
    && rm -f /tmp/aidlc-install.sh \
    && chown -R "${APP_UID}:${APP_UID}" /opt/aidlc \
    && chmod -R u+rwX,go+rX /opt/aidlc \
    && ln -sf /opt/aidlc/bin/aidlc /usr/local/bin/aidlc \
    && aidlc --version
USER ${APP_UID}

# -----------------------------------------------------------------------------
# Tool env: exports NVM_DIR + the /opt bin dirs on PATH and sources nvm.sh so
# the `nvm` shell function is defined. Shipped as a dedicated script (see
# files/etc/profile.d/99-kirocrew-tools.sh) copied into the image.
#
# profile.d is read only by LOGIN shells, so a plain `nerdctl exec kirocrew
# bash` (non-login) would not get `nvm`. The script is sourced from BOTH:
#   - /etc/profile.d/99-kirocrew-tools.sh -> login shells (bash -l, ssh)
#   - /etc/bash.bashrc                    -> interactive non-login bash (exec -it)
# node/npm/bun/latex binaries are also symlinked into /usr/local/bin, so they
# resolve even in a non-interactive stripped exec shell that reads neither file.
# -----------------------------------------------------------------------------
USER root
COPY files/etc/profile.d/99-kirocrew-tools.sh /etc/profile.d/99-kirocrew-tools.sh
RUN chmod a+r /etc/profile.d/99-kirocrew-tools.sh \
    && printf '%s\n' \
        '' \
        '# Added by the kirocrew custom image (see images/kirocrew/Dockerfile)' \
        '[ -r /etc/profile.d/99-kirocrew-tools.sh ] && . /etc/profile.d/99-kirocrew-tools.sh' \
        >> /etc/bash.bashrc
# Startup hook that (re)creates the Strands harness venv on the mounted volume.
COPY files/usr/local/bin/kirocrew-strands-venv files/usr/local/bin/kirocrew-image-entrypoint /usr/local/bin/
RUN chmod 0755 /usr/local/bin/kirocrew-strands-venv /usr/local/bin/kirocrew-image-entrypoint
USER ${APP_UID}

# -----------------------------------------------------------------------------
# OCI traceability annotations. Fed by CI:
#   --build-arg VCS_REF=$(git rev-parse HEAD) --build-arg BUILD_DATE=...
# -----------------------------------------------------------------------------
# Re-declare after FROM so the base tag is in scope for the LABEL below.
ARG KIROCREW_BASE_TAG
ARG VERSION="0.0.1"
ARG VCS_REF="unknown"
ARG BUILD_DATE="unknown"
LABEL org.opencontainers.image.title="kirocrew" \
      org.opencontainers.image.description="Custom Kiro Crew image built on the official kirocrew base, adding Node.js 22 (nvm), Corepack Yarn 4.x/pnpm, Playwright + @playwright/cli (browser rendering), LikeC4 CLI, CALM CLI, OpenSpec CLI (spec-driven development), the gh/glab/acli git-forge CLIs (GitHub/GitLab/Bitbucket), Tailscale (tailscale CLI + tailscaled daemon), the AWS CLI v2, hadolint (Dockerfile linter), pdftotext, TinyTeX (lualatex/xelatex), Bun, the ffmpeg audio decoder, the KiroCrew [voice] Python extra (pywhispercpp/boto3/amazon-transcribe + piper-tts) and faiss-cpu (episodic-memory accelerator)." \
      org.opencontainers.image.base.name="ghcr.io/kirodotdev/kirocrew:${KIROCREW_BASE_TAG}" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${VCS_REF}" \
      org.opencontainers.image.created="${BUILD_DATE}" \
      org.opencontainers.image.source="https://github.com/alithya-oss/containers" \
      org.opencontainers.image.url="https://github.com/alithya-oss/containers" \
      org.opencontainers.image.documentation="https://github.com/alithya-oss/containers/blob/main/images/kirocrew/README.md" \
      org.opencontainers.image.authors="Alithya Open Source Software" \
      org.opencontainers.image.vendor="Alithya" \
      org.opencontainers.image.licenses="Apache-2.0"

# Liveness check: confirm the added core toolchain is reachable.
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD node --version && python --version || exit 1

# Point the gateway at kiro-cli by ABSOLUTE path: unattended spawns do not trust
# PATH, so without this the gateway skips the version check and logs a warning.
ENV KIROCREW_KIRO_BIN=/usr/local/bin/kiro-cli

# Wrap the base image's `kirocrew-entrypoint` (exec'd unchanged, so its
# credential scrub and tini handling are preserved) with a hook that prepares
# the Strands venv on the volume. Redeclaring ENTRYPOINT resets the inherited
# CMD, so `gateway` is set again explicitly.
USER ${APP_UID}
WORKDIR /home/${APP_USER}
ENTRYPOINT ["/usr/local/bin/kirocrew-image-entrypoint"]
CMD ["gateway"]
