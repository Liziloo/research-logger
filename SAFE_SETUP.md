# Safe Local Setup & Sandbox Guide

This guide walks through running **Research Logger** with **LM Studio** or **OpenRouter**, **Obsidian**, and **Cline** while keeping coding agents strictly contained to this repository.

> **Important:** `.clineignore`, `.clinerules`, and VS Code workspace boundaries are *soft guardrails*. They reduce mistakes, but a terminal command executed by an agent can still read or write outside the folder unless you enforce **OS-level isolation** (Option 1 or Option 2 below).

---

## 1. Choose Your Sandbox Level

### Option A: Dev Container (Recommended)

This repository includes `.devcontainer/devcontainer.json`, which runs VS Code and Cline inside an isolated Node.js 22 container:

- Only this repository folder is mounted inside the container. Your home directory, SSH keys, browser profiles, and main Obsidian vault are not accessible.
- Runs as the non-root `node` user with dropped Linux capabilities (`--cap-drop=ALL`) and `--security-opt=no-new-privileges`.
- Forwards only port `3000`.
- Maps `host.docker.internal` so the app can still reach **LM Studio** running on your host machine.

**Setup steps:**
1. Install Docker (or Podman/OrbStack) and the VS Code **Dev Containers** extension.
2. Clone this repo and immediately create a working branch:
   ```bash
   git clone https://github.com/Liziloo/research-logger.git
   cd research-logger
   git checkout -b agent-sandbox
   ```
3. Open the folder in VS Code and run **Dev Containers: Reopen in Container** from the Command Palette (`Ctrl/Cmd+Shift+P`).
4. Inside the container, copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
5. To reach LM Studio running on your host machine, set in `.env`:
   ```ini
   LM_STUDIO_BASE_URL=http://host.docker.internal:1234/v1
   ```
   In LM Studio, start the **Local Server** and enable **Serve on Local Network** (or bind to the container bridge interface) if it only listens on `127.0.0.1`.
6. Start the server:
   ```bash
   npm run dev
   ```
7. Use the local `./vault/PA-Zone` folder inside the sandbox while developing, and only copy or point to your real Obsidian vault on your host machine when running outside the agent sandbox.

### Option B: Dedicated OS User + Git Worktree (No Docker)

If you prefer not to use containers:

1. Create a separate low-privilege OS user (no `sudo` rights) used only for running Cline.
2. Give that user access **only** to a cloned repo or dedicated git worktree:
   ```bash
   git worktree add ../research-logger-sandbox -b agent-sandbox
   ```
3. Ensure that user has no read/write permissions to your main home directory, `~/.ssh`, browser profiles, or full Obsidian vault.
4. Run `npm install && npm run dev` as that user with a separate `.env` file containing only the keys needed for development.

---

## 2. Configure Cline Safety Settings

This repo ships with two workspace guardrail files:

- **`.clineignore`**: Hides `.env`, keys/certificates, `llm_config.json`, `session_state.json`, `vault/`, `.git/`, `node_modules/`, and `dist/`.
- **`.clinerules`**: Instructs Cline to stay inside the repo, never touch secrets, avoid destructive commands, and preserve auth/path checks.

In Cline's settings inside VS Code, **also enforce these manually**:

1. **Open only this repository folder** as your VS Code workspace (never open `~` or a parent directory containing multiple repos or your vault).
2. **Turn OFF auto-approve** for:
   - Terminal / shell command execution
   - Editing or reading files outside the workspace
   - Browser/MCP actions that aren't required
3. **Use a dedicated branch** (e.g. `agent-sandbox`) and review `git diff` before merging into `main`.
4. **Separate coding from secrets:** If you're letting an agent iterate on code, don't put your real production `OPENROUTER_API_KEY` or `API_SECRET_TOKEN` in the sandbox `.env`. Leave them blank so the logger exercises its offline direct-extract fallback during dev.

---

## 3. Configure Environment & Network Safely (`.env`)

### Local-only vs. LAN browser extension access

- **Same machine only (safest default):**
  ```ini
  HOST=127.0.0.1
  PORT=3000
  ```
- **Accepting captures from another device on your LAN:**
  ```ini
  HOST=0.0.0.0
  PORT=3000
  API_SECRET_TOKEN=<generated-token>
  ```
  Generate a strong token with:
  ```bash
  openssl rand -hex 32
  ```
  Never leave `API_SECRET_TOKEN` blank when binding to `0.0.0.0` on a shared network. Also restrict firewall access on port `3000` to your local subnet only (e.g. `sudo ufw allow from 192.168.0.0/16 to any port 3000 proto tcp`).

### Model providers

- **LM Studio:** Keep `LM_STUDIO_BASE_URL` pointed at your local/LAN LM Studio server (default `http://localhost:1234/v1`, or `http://host.docker.internal:1234/v1` inside Docker).
- **OpenRouter:** Store `OPENROUTER_API_KEY` strictly in server-side `.env` (never in the browser extension or frontend code). Set a **monthly credit limit** on your OpenRouter API key so runaway requests are capped.

### Never commit local data

`.gitignore` excludes:
- `.env` and `.env.*` (except `.env.example`)
- `llm_config.json` and `session_state.json`
- `vault/`

Check `git status` before pushing to verify none of these files are staged.

---

## 4. Protect Your Obsidian Vault

1. **Use a dedicated inbox subfolder**, not your vault root:
   ```ini
   VAULT_DIR=~/Obsidian/Research-Inbox
   ```
   Research Logger enforces path containment (`ensureSafeChildPath` in `server/vault.ts`) so API requests cannot escape `VAULT_DIR` via `../`, and blocks deleting `_Index.md`.
2. **Back up your vault separately** (Obsidian Sync, git repo, or scheduled snapshot).
3. **Don't mount your real vault into the coding-agent container.** Only point `VAULT_DIR` at your real vault when running the server directly for actual research logging.
4. **If using Cline to query your research notes**, open the dedicated inbox subfolder in read-focused mode with auto-approve off rather than opening your entire Obsidian vault.

---

## 5. Browser Extension (`research-copilot/`) Checklist

- Keep the sensitive-domain blocklist in `research-copilot/background.js` up to date for banking, email, and login domains.
- Use `http://localhost:3000` when the server runs on the same machine.
- Only enter your `API_SECRET_TOKEN` in **Connection Settings** when connecting over your LAN.
- Remember the extension queues captures locally if the server is offline, so avoid visiting sensitive pages while recording is active (`REC` badge is green).

---

## 6. Quick Pre-Flight Checklist

Before letting an agent edit code or starting a LAN server:

- [ ] Working on a non-`main` branch (e.g. `agent-sandbox`)
- [ ] Running inside the Dev Container or restricted OS user account
- [ ] Cline auto-approve is **off** for terminal commands and outside-workspace access
- [ ] Real `OPENROUTER_API_KEY` and `API_SECRET_TOKEN` are omitted from the dev sandbox `.env`
- [ ] `HOST=127.0.0.1` for local-only dev, or `API_SECRET_TOKEN` set with `openssl rand -hex 32` for LAN use
- [ ] `VAULT_DIR` points to a sandbox folder during dev, or a dedicated inbox subfolder during real research
- [ ] `git status` shows no `.env`, `llm_config.json`, `session_state.json`, or `vault/` files
