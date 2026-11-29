# kirocrew

Custom [Kiro Crew](https://github.com/kirodotdev/KiroCrew) container image built
**on top of the official Kiro Crew image**
(`ghcr.io/kirodotdev/kirocrew:0.13.1`), adding the extra toolchain the agent
needs to execute every embedded tool. The upstream gateway, its entrypoint and
Python 3.12 come from the base image — this image only layers tools on top.

## Base image

`FROM ghcr.io/kirodotdev/kirocrew:0.13.1` (pinned by digest). The image version
(`image-specs.json`) tracks the pinned kirocrew base version. The image keeps
the base's non-root `kirocrew` user (UID 1000) and `gateway` command, so it
still runs the Kiro Crew gateway — now with the extra tooling added. The
entrypoint is a thin `kirocrew-image-entrypoint` wrapper that runs
`kirocrew-strands-venv` and then execs the base `kirocrew-entrypoint` unchanged.

### Strands harness venv (on the volume)

Kiro Crew runs the Strands CLI only with `~/.kiro/crew/pi-gate/strands/.venv`
holding the exact `strands-harness` release it verified (0.3.3 for Kiro Crew
0.13.1). That path is on the mounted volume, so it cannot be baked into the
image. The build downloads the matching wheels to `/opt/strands-harness/wheels`
(the requirement is read from the installed `kiro_crew`), and at every start
`kirocrew-strands-venv` recreates the venv offline if it is missing, has a
dangling interpreter, or holds another release. Run it by hand with
`docker exec <container> kirocrew-strands-venv`.

### Where the tooling lives (important)

All added runtimes are installed **outside** the `/home/kirocrew` data-home and
symlinked into `/usr/local/bin`:

- Node.js/nvm → `/opt/nvm`; `node`/`npm`/`npx` symlinked to `/usr/local/bin`.
- Corepack `yarn`/`pnpm` shims → `/usr/local/bin`.
- Global CLIs (`playwright`, `playwright-cli`, `likec4`, `calm`, `openspec`, `bmad`, `codegraph`, `strands`, `pi`, `opencode`, `claude`, `codex`, `copilot`, `codex-acp`, `claude-agent-acp`, `pi-acp`, `dsh`) →
  nvm global under `/opt`, symlinked to `/usr/local/bin`.
- AI-DLC → `/opt/aidlc`; `aidlc` symlinked to `/usr/local/bin`.
- Bun → `/opt/bun`; TinyTeX → `/opt/.TinyTeX`; Playwright browsers →
  `/opt/ms-playwright` (`PLAYWRIGHT_BROWSERS_PATH`).

This matters because the recommended run mounts a volume at `/home/kirocrew`
(`kirocrew-home:/home/kirocrew`). Installing under the home dir would let that
volume **shadow** the toolchain; keeping it in `/opt` + `/usr/local/bin` means
the tools survive a mounted data home **and** resolve on the default `PATH` —
including a stripped `nerdctl`/`kata exec` shell that doesn't inherit the image
`ENV`. `/etc/profile.d/99-kirocrew-tools.sh` additionally exports `NVM_DIR` so
the `nvm` command can switch Node versions.

## Embedded tooling (added on top of the base)

| Tool | Provided by | Notes |
| --- | --- | --- |
| Python 3.12 | base image (`python:3.12`) | Already present upstream — no conda/micromamba layer. |
| Node.js 22 | `nvm` | The agent can `nvm install`/`nvm use` another version if needed. |
| Yarn 4.x / pnpm | Corepack | `corepack enable` manages the `yarn` (4.x) and `pnpm` shims. |
| Playwright | `npm -g playwright` + `@playwright/cli` + browsers | Chromium, Firefox, WebKit + OS deps. `@playwright/cli` provides the `playwright-cli` command KiroCrew's browser rendering drives. |
| LikeC4 CLI | `npm -g likec4` | Architecture-as-code diagrams. |
| CALM CLI | `npm -g @finos/calm-cli` | FINOS Common Architecture Language Model. |
| OpenSpec CLI | `npm -g @fission-ai/openspec` | Spec-driven development: draft/review reviewable change specs before coding (`openspec`). |
| BMAD Method CLI | `npm -g bmad-method` | Breakthrough Method of Agile AI-Driven Development: installs its workflow/agent bundles into a project (`bmad`, `bmad-method`). |
| AI-DLC | official native installer (`awslabs/aidlc-workflows`) | AI-Driven Life Cycle workflow steering for coding agents (`aidlc`) → `/opt/aidlc`, symlinked to `/usr/local/bin`. Installed with all harness runtimes; `aidlc config` wires a project. |
| CodeGraph CLI | `npm -g @colbymchenry/codegraph` | Local pre-indexed code knowledge graph (symbols, call/import edges) exposed to agents via MCP (`codegraph`). |
| Strands CLI | `npm -g @strands-agents/cli` | Strands Agents command-line interface (`strands`). |
| Coding-agent CLIs | `npm -g` `@mariozechner/pi-coding-agent`, `opencode-ai`, `@anthropic-ai/claude-code`, `@openai/codex`, `@github/copilot` | Alternative agent harnesses: `pi`, `opencode`, `claude`, `codex`, `copilot`. |
| ACP adapters | `npm -g` `@zed-industries/codex-acp`, `@agentclientprotocol/claude-agent-acp`, `pi-acp` | Agent Client Protocol bridges for Codex, Claude and pi: `codex-acp`, `claude-agent-acp`, `pi-acp`. |
| DeepSeek harness | `npm -g @deepseek-ai/dsh` (0.2.0-rc.2) | DeepSeek harness CLI (`dsh`). |
| pdftotext | `poppler-utils` | PDF text extraction. |
| git-forge CLIs | `gh` / `glab` / `acli` (official releases) | Drive pull/merge requests across GitHub / GitLab / Bitbucket. |
| Tailscale | official static release tarball | `tailscale` CLI + `tailscaled` daemon → `/opt/tailscale`, symlinked to `/usr/local/bin`. Running `tailscaled` needs the host to grant `NET_ADMIN` + `/dev/net/tun`. |
| hadolint | official static binary | Dockerfile linter (`hadolint`) → `/usr/local/bin`; same tool the repo's CI gate uses. |
| goose | official release tarball (`goose-*-unknown-linux-gnu`) | Block's open-source AI agent CLI (`goose`) → `/usr/local/bin`. |
| go-task | official release tarball (`task_linux_*.tar.gz`) | Taskfile runner (`task`) → `/usr/local/bin`. |
| LaTeX (TinyTeX) | `tlmgr` package set | `lualatex` + `xelatex` for compiling CVs / cover letters. |
| Bun | official installer | Runtime for the ai-job-search job-portal CLIs. |
| Voice (KiroCrew) | `ffmpeg` + `pip` `[voice]` extra + `piper-tts` | ffmpeg decoder, `pywhispercpp`/`boto3`/`amazon-transcribe` (STT) and `piper-tts` (TTS) in the gateway Python. |
| faiss-cpu | `pip` (gateway Python) | Optional vector-search accelerator for episodic memory recall (else stdlib fallback). |

## ai-job-search extra dependencies

The LaTeX toolchain and Bun cover the
[ai-job-search SETUP.md](https://github.com/fjudith/ai-job-search/blob/master/SETUP.md#minimal-tex-install-tinytexbasictex)
prerequisites for compiling CVs / cover letters and running the job-portal CLIs:

- **TinyTeX** (minimal, user-level TeX Live) providing `lualatex` (CV) and
  `xelatex` (cover letter), plus the template CTAN packages:
  `moderncv fontawesome5 fontawesome6 academicons import luatexbase pgf titlesec textpos xltxtra xunicode cite realscripts needspace`.
- **pdftotext** (poppler-utils) for the `/apply` ATS parseability check.
- **Bun** for the TypeScript job-portal CLIs.

## Voice mode

KiroCrew's **voice** feature (dashboard) does speech-to-text with a local,
in-process provider (`pywhispercpp`) and text-to-speech with Piper — both run on
the machine and download their own models on first use. Microphone capture
happens in the **browser** (the dashboard mic button), not on the server, so no
ALSA/PulseAudio device is needed in the container.

The KiroCrew **`[voice]` Python extra** is installed into the gateway's own
interpreter (`/usr/local/bin/python`, where `kiro_crew` lives), so the STT/TTS
providers resolve without any extra step:

- `pywhispercpp` (`>=1.5,<2`) — local whisper.cpp STT;
- `boto3` (`>=1.34,<2`) + `amazon-transcribe` (`>=0.6,<1`) — the optional AWS
  Transcribe cloud provider (`voice-aws`);
- `piper-tts` (`>=1.3,<2`) — the default local Piper **text-to-speech** (voice
  output); it provides the `piper` binary on `PATH` that the gateway probes.

`pip install "kirocrew[voice]"` cannot be used (KiroCrew is not on PyPI), so the
image installs the extra's own distributions directly, matching the exact
version ranges the wheel's metadata declares.

The STT path also needs an **audio decoder**: whisper decodes incoming audio
(e.g. voice memos) through **ffmpeg**. KiroCrew can auto-download a verified
decoder, but the image ships `ffmpeg` so it works offline out of the box.

> Note: this is distinct from the *kiro-cli* `/voice` mode, which uses cpal/ALSA
> — that is a separate feature from KiroCrew's dashboard voice.

## Acceptance criteria coverage

- **Settings/Browser** — Playwright, `@playwright/cli` (`playwright-cli`) and the
  browsers are pre-installed, so KiroCrew browser rendering works out of the box.
- **JavaScript execution** — Node.js 22 is available through `nvm`, letting the
  agent target the adequate version.
- **Python execution** — Python 3.12 is available on the `PATH` from the base image.

## Build

```bash
docker image build \
  --build-arg VERSION="$(jq -r .version image-specs.json)" \
  --build-arg VCS_REF="$(git rev-parse HEAD)" \
  --build-arg BUILD_DATE="$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  -t oci.local/kirocrew:latest \
  ./
```

Or, from the repository root, using the Taskfile:

```bash
task build:kirocrew
```

## Running the dashboard (avoiding the "blank screen")

This image inherits the upstream entrypoint and runs the Kiro Crew **gateway**
(dashboard on port `5476`). The gateway serves a token-authenticated SPA whose
`Content-Security-Policy` `connect-src` only allows `localhost` / `127.0.0.1` /
`0.0.0.0` origins by default. A **blank dashboard** almost always means the
browser was pointed at the gateway **without a token** or **via a host that is
not in the allowed origins** (a LAN IP, a hostname, or a reverse proxy) — the
React app then cannot call its own `/api/*` (HTTP 403) or open its WebSocket
(blocked by CSP), so it renders nothing. This behaviour comes from upstream and
is identical in the official `ghcr.io/kirodotdev/kirocrew:stable` image.

Correct local run:

```bash
docker run -d --name kirocrew \
  -p 127.0.0.1:5476:5476 \
  -v kirocrew-home:/home/kirocrew \
  oci.local/kirocrew:latest

# mint a fresh dashboard login link, then open the printed URL
docker exec kirocrew kirocrew token --ttl 2h
# -> open http://localhost:5476/?token=...
```

Reaching it from another host or behind a reverse proxy requires telling the
gateway which origin you browse from, otherwise the CSP/Host checks reject the
app's requests and the page stays blank:

- set `dashboard.url` in `~/.kiro/crew/config.json` (inside the volume), or
- set `KIROCREW_CORS_ORIGINS` to that origin,

ideally behind a TLS reverse proxy. See the upstream
[docker guide](https://github.com/kirodotdev/KiroCrew/blob/main/docs/guides/docker.md)
("Networking and security"). Agent command execution additionally needs either
the upstream seccomp profile (`--security-opt seccomp=...`) or
`-e KIROCREW_ALLOW_UNSANDBOXED=1`; the dashboard itself works without it.

## Security hardening

The image follows the [OWASP Docker Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Docker_Security_Cheat_Sheet.html):

- Keeps the base image's non-root `kirocrew` user (UID `1000`).
- Pinned base image (by digest) and tool versions for reproducible builds.
- No secrets baked into layers — build args carry only public metadata.
- Preserves the upstream entrypoint that runs the gateway.
- `HEALTHCHECK` validating the added core toolchain.

## Traceability

The image exposes the standard
[OCI image annotations](https://specs.opencontainers.org/image-spec/annotations/)
(`org.opencontainers.image.*`), including `base.name`. `revision`, `created` and
`version` are fed by build args (`VCS_REF`, `BUILD_DATE`, `VERSION`) for
automatic CI/CD traceability.
