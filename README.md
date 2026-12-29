# Research Logger & Copilot

A self-hosted, privacy-first research logging pipeline for genealogists, historians, and researchers. It captures records, archive image viewers, and articles from the browser extension or web dashboard, formats them using either **LM Studio** (local OpenAI-compatible server) or **OpenRouter**, and writes atomic Markdown notes directly into an **Obsidian** vault folder.

Designed to work smoothly with **Cline** reading your Obsidian vault folder directly (no OpenClaw required).

## Quick Start

```bash
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:3000` in your browser.

## Safe Setup & Agent Sandboxing

See **[SAFE_SETUP.md](./SAFE_SETUP.md)** for full instructions on running safely with Cline and protecting your host machine and Obsidian vault. This repo includes:

- **`.devcontainer/devcontainer.json`** — isolated Node.js 22 Dev Container mounting only this repo (reaches LM Studio on your host via `http://host.docker.internal:1234/v1`).
- **`.clineignore`** — blocks Cline from reading or modifying `.env`, keys, runtime state, and `vault/`.
- **`.clinerules`** — workspace guardrails requiring branch isolation, secret protection, and confirmation for risky commands.

## Environment Configuration (`.env`)

```ini
API_SECRET_TOKEN=
HOST=127.0.0.1
PORT=3000
VAULT_DIR=./vault/PA-Zone

# Active AI provider: "lmstudio" or "openrouter"
LLM_PROVIDER=lmstudio

# LM Studio (OpenAI-compatible local or LAN server)
LM_STUDIO_BASE_URL=http://localhost:1234/v1
LM_STUDIO_MODEL=
LM_STUDIO_API_KEY=lm-studio

# OpenRouter
OPENROUTER_API_KEY=
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
OPENROUTER_MODEL=openai/gpt-4o-mini
```

## Browser Extension (`research-copilot/`)

1. Open `vivaldi://extensions` or `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and choose the `research-copilot/` subfolder.
3. Expand **Connection Settings** in the popup and set:
   - **Server URL:** `http://localhost:3000` (or your host LAN IP)
   - **Secret Token:** optional; must match `API_SECRET_TOKEN` if configured in `.env`.

## API Endpoints

When `API_SECRET_TOKEN` is set, external requests must include `Authorization: Bearer <API_SECRET_TOKEN>`.

| Endpoint | Method | Description |
| --- | --- | --- |
| `/session/status` | `GET` | Returns current session state, topic, and active folder. |
| `/session/start` | `POST` | Starts a session folder with `{ "topic": "..." }`. |
| `/session/stop` | `POST` | Concludes the active session in `_Index.md`. |
| `/capture` | `POST` | Queues extraction, LM Studio/OpenRouter formatting, and atomic note write. |
