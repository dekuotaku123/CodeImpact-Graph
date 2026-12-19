# 🕸️ CodeImpact-Graph: AI-Augmented Static Analysis

[![Live Demo](https://img.shields.io/badge/Live_Demo-codeimpact--b71u.onrender.com-a78bfa.svg)](https://codeimpact-b71u.onrender.com/)
[![Python](https://img.shields.io/badge/Python-3.10+-blue.svg)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688.svg)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-Frontend-61DAFB.svg)](https://react.dev/)
[![Ollama](https://img.shields.io/badge/Ollama-Local_LLM-black.svg)](https://ollama.com/)

CodeImpact-Graph performs deterministic Abstract Syntax Tree (AST) parsing on Python repositories and turns them into an interactive, rotatable 3D dependency graph. A small local LLM (Qwen via Ollama) acts as an AI pair programmer: it generates hallucination-resistant risk audits, predicts the blast radius of a refactor, and answers context-aware questions, **strictly within a 6GB VRAM hardware limit.**

The app is hosted publicly, but the AI still runs on my own GPU: a small agent on my PC dials out to the server, and an admin switch decides whether visitors' AI requests are allowed to reach it.

### 🔗 Live demo: **[codeimpact-b71u.onrender.com](https://codeimpact-b71u.onrender.com/)**

> Graph exploration is always available. AI chat and audits show **AI online** only while my PC agent is connected and switched on.
> The free Render instance sleeps when idle, so the first visit can take ~50 s to wake up.

---

## 🚀 Key Features

* **Deterministic AST Mapping:** Recursively parses Python source to track functions, classes, methods and call relationships without executing the code.
* **3D / 2D Architecture Graph:** A force-directed graph of folders → files → classes → functions, with call edges as directional arrows. Drag to rotate, scroll to zoom, click a node to fly the camera to it. Switch to a flat 2D view at any time.
* **Focus & Search:** Hovering or selecting a node fades everything except its direct callers and callees. Global search highlights matches and flies to the first hit.
* **File Tree Explorer:** A sidebar tree of the repository's Python structure that stays in sync with the graph.
* **Source Inspector:** Click any definition to read its syntax-highlighted source with exact file and line numbers.
* **Graph-RAG retrieval:** Every parsed definition doubles as a retrieval chunk. Context for the LLM is assembled graph-first (the selected node, what it calls, who calls it) and then topped up with a code-aware BM25 search, all packed into a fixed budget that fits the 4K context window.
* **Context-Aware AI Chat:** Ask anything, with or without a node selected. Answers cite definitions by id; citations are clickable and the retrieved nodes light up in the graph.
* **AI Risk Audits:** Feeds the blast radius (callers up to depth 3) plus the *source* of the target and its nearest callers to the LLM for a Markdown impact analysis, downloadable as `.md` for PR attachments.
* **PR Review:** Paste a unified diff. Hunks are mapped to the innermost changed definitions, their callers are pulled from the graph, and the model reviews the change with severity-tagged issues, impacted callers and a verdict.
* **Self-Hosted AI with an Admin Switch:** A password-protected admin panel controls whether AI requests reach the owner's PC, which model is used, and how much each visitor can do.

---

## 🧠 System Architecture & Workflow

```
visitor ──► Render (website + AST graph API) ◄── outbound WebSocket ── agent.py on my PC ──► Ollama
```

1. **Ingestion:** The FastAPI backend validates the URL (public GitHub only) and shallow-clones it into a temporary directory with a timeout and size cap.
2. **AST Parsing:** Python's built-in `ast` module walks every file. A custom `CallVisitor` tracks class state to map `self.method()` calls to their real class.
3. **Graph Construction:** Definitions and call edges are stored in a NetworkX graph and returned as nodes and edges under a per-visitor graph ID.
4. **Force-Directed Rendering:** The React frontend turns file paths into a hierarchy (folders → files → classes → functions) and lays it out with a d3-force physics simulation, rendered in WebGL (3D) or on a canvas (2D).
5. **Indexing:** While still in the worker thread, every class / function / method is indexed with BM25 over a code-aware tokenizer (`camelCase` / `snake_case` splitting, light stemming), so questions like "where are passwords checked?" reach `verify_password`.
6. **Graph-RAG context (`retrieval.py`):** Chat, audit and review build their context graph-first. Graph facts are labelled `graph` (confirmed call edges) and keyword hits `bm25` (possibly related) so the model knows which to trust, and every response returns its sources to the UI.
7. **Relayed Inference:** The server forwards the job over a WebSocket that `agent.py` opened from my PC. The agent runs it on the local Ollama model with a capped 4K context and sends the answer back. If the admin switch is off or the agent is disconnected, the server answers "AI offline" and nothing reaches my PC.

---

## 🛠️ Overcoming Engineering Challenges

This project was built to run its AI entirely on highly constrained hardware **(Nvidia GPU with 6GB VRAM limit)**. This required solving several bottlenecks:

### 1. Mitigating CUDA Stack Buffer Overruns (OOM)
Initial attempts to pass the entire AST graph to Llama 3.1 8B caused fatal C++ `0xc0000409` memory errors and CUDA shared object initialization failures.
* **The Fix:** Switched to a **~4B Qwen model** (optimized for code reasoning at ~2.5–3.5GB VRAM) and enforced a hard `num_ctx: 4096` cap, now applied again by the agent on the PC. This leaves a safe VRAM buffer for context and eliminated GPU crashes while keeping solid reasoning.

### 2. The "Self" Resolution Problem in AST
Standard Python AST parsing sees `self.sign_payload()` simply as a call to `self`, which orphans the dependency graph.
* **The Fix:** A stateful AST visitor tracks `self.current_class` during traversal. When an `ast.Attribute` matches `"self"`, the parser translates it to `ClassName.sign_payload()` at parse time, preserving the exact blast radius for OOP code.

### 3. Rendering Large Graphs Smoothly
Rendering hundreds of nodes and labels as DOM elements lags badly.
* **The Fix:** Moved rendering to canvas (2D) and WebGL via three.js (3D). Labels are created once per graph, and hover or selection only updates their visibility in place instead of rebuilding objects. Function labels appear only when zoomed in or focused, and the 3D engine is lazy-loaded so the homepage stays light.

### 4. Retrieval That Fits in 4K Tokens
Generic RAG assumes a large context window; this one has ~2.6K tokens of prompt to spend.
* **The Fix:** The AST graph does the heavy lifting. Call edges select the most relevant code deterministically, BM25 only fills the remaining budget, class bodies are reduced to header and docstring (their methods are separate nodes), and snippets are truncated per priority. No embedding model is needed, so retrieval runs on the free hosted instance and the GPU is reserved for generation.

### 5. Lending a Home GPU to a Public Website Safely
Opening a port on a home PC for strangers is risky.
* **The Fix:** The PC never accepts inbound connections. `agent.py` dials **out** to the server with a secret token and will only run `ollama chat` on allowed models with clamped settings. The server cannot make it pull, delete or run anything else. The admin switch starts **off** on every restart.

---

## 🔒 Guardrails (hosted version)

| Area | Protection |
| --- | --- |
| Repo input | Only `https://github.com/owner/repo` URLs. This blocks `file://`, SSH, internal hosts (SSRF) and git option injection |
| Cloning | Shallow clone, 90 s timeout, 300 MB checkout cap, symlinks disabled, `file` protocol disabled, no credential prompts |
| Parsing | Max 1,500 Python files, files over 512 KB skipped, 20,000 definitions max |
| Per visitor (hourly, adjustable) | 20 chats · 8 audits · 10 repo analyses |
| Global | Daily AI job cap (default 150), max 4 queued AI jobs, 240 s job timeout |
| Prompts | Questions capped at 1,500 chars, diffs at 12,000 (4,500 sent to the model); code context is taken from the server's own graph and index, never from the client |
| Admin | Password (12+ chars) login throttled to 5 tries / 15 min, signed session tokens, AI switch defaults to off |
| Agent | 32+ char token required for the WebSocket; model allow-list, 4K context and output caps enforced again on the PC |
| Privacy | Visitors appear in the admin log only as short anonymous hashes, never raw IPs |

---

## 💻 Tech Stack

**Backend:** Python 3.12 · FastAPI / Uvicorn · `ast` · NetworkX · Pydantic · WebSockets

**Frontend:** React 19 / Vite · react-force-graph (2D canvas + 3D WebGL / three.js) · Tailwind CSS v4 · React-Markdown · react-syntax-highlighter

**AI Engine:** Ollama (local inference) · Qwen ~4B (any installed model can be offered by the agent)

**Hosting:** Docker · Render (free web service) · outbound WebSocket agent on the owner's PC

---

## ⚙️ Local Setup & Installation

### Prerequisites
* Python 3.10+
* Node.js 18+
* Git
* [Ollama](https://ollama.com/) installed and running

### 1. Pull a model
```bash
ollama pull qwen3.5:4b      # or any small code-capable model
```

### 2. Install and run
```bash
python -m venv venv
venv\Scripts\pip install -r requirements.txt -r agent-requirements.txt

# Terminal 1: API on :8000 (set secrets to enable admin + AI)
set ADMIN_PASSWORD=choose-a-12+-char-password
set AGENT_TOKEN=a-random-string-of-at-least-32-characters
venv\Scripts\python api.py

# Terminal 2: UI on :5173 (proxies /api to :8000)
cd frontend && npm install && npm run dev

# Terminal 3: lend your local Ollama to the app
set AGENT_TOKEN=<same token as above>
venv\Scripts\python agent.py --server ws://127.0.0.1:8000
```
Open http://localhost:5173, then go to `#/admin`, sign in and flip **Allow AI requests to my PC**.

---

## ☁️ Deploying Your Own Copy (Render)

1. Fork this repo, then on Render choose **New → Blueprint** and pick it. `render.yaml` builds the `Dockerfile`, which serves both the API and the built frontend.
2. When prompted, set `ADMIN_PASSWORD` (12+ chars) and `AGENT_TOKEN` (32+ chars). `SECRET_KEY` is generated automatically.
3. On your PC, create `.secrets.env` (git-ignored):
   ```
   ADMIN_PASSWORD=...
   AGENT_TOKEN=...
   SERVER_URL=wss://<your-app>.onrender.com
   ```
4. Run `.\start-agent.ps1` and keep the window open.
5. Open `https://<your-app>.onrender.com/#/admin`, sign in, check the agent shows **Connected**, and flip the switch on. It resets to off after every restart or redeploy.
