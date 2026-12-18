# 🕸️ CodeImpact-Graph: AI-Augmented Static Analysis

[![Python](https://img.shields.io/badge/Python-3.10+-blue.svg)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688.svg)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-Frontend-61DAFB.svg)](https://reactjs.org/)
[![Ollama](https://img.shields.io/badge/Ollama-Local_LLM-black.svg)](https://ollama.com/)

CodeImpact-Graph is a local-first, full-stack application that performs deterministic Abstract Syntax Tree (AST) parsing on Python repositories to generate interactive dependency graphs. It integrates with a local LLM (Qwen 3 4B via Ollama) to act as an AI Pair Programmer—generating hallucination-free risk audits, predicting refactoring blast radiuses, and answering context-aware questions **strictly within a 6GB VRAM hardware limit.**

---

## 📸 See It In Action

<!-- 
  TIP FOR YOU: Record a 15-second screen recording (using Loom or ScreenToGif) 
  showing you zooming around the graph, searching for a node, and generating an audit. 
  Save it as 'demo.gif' in your repo and uncomment the line below! 
-->
**[ Watch the 2-Minute Architecture Walkthrough on YouTube ](YOUR_YOUTUBE_LINK_HERE)**

![CodeImpact-Graph Demo Walkthrough](docs/demo.gif) 
*(Above: Real-time DAG rendering, syntax highlighting, and local LLM context injection)*

---

## 🚀 Key Features

* **Deterministic AST Mapping:** Recursively parses Python source code to track functional dependencies, class methods, and external imports without executing the actual code.
* **Interactive DAG Visualization:** Renders massive dependency trees smoothly using React Flow and Dagre layout engines. Features global node search with real-time visual dimming and highlight tracking.
* **Local AI Risk Audits:** Feeds precisely bounded graph context (Depth ≤ 3) into local LLMs to generate highly accurate, markdown-formatted impact analyses for safe refactoring.
* **Context-Aware AI Chat:** Injects the currently selected node's exact source code into the LLM's context window, allowing for targeted Q&A about specific functions.
* **Exportable Reports:** One-click downloads of LLM audits into `.md` files for Pull Request attachments.

---

## 🧠 System Architecture & Workflow

How the application processes a repository from zero to AI Audit:

1. **Ingestion:** FastAPI backend clones the target Git repository into a temporary local directory.
2. **AST Parsing:** Python's built-in `ast` module traverses the syntax tree. A custom `CallVisitor` tracks class states to accurately map internal `self.method()` calls to their true class origin.
3. **Graph Construction:** The backend formats the relationships into a Directed Acyclic Graph (DAG) JSON payload (Nodes and Edges).
4. **Headless Layout Routing:** The React frontend receives the graph. Before rendering, the `Dagre` algorithm calculates the X/Y coordinates for all nodes headlessly to prevent UI freezing on massive repositories.
5. **Context Injection:** When an audit or chat is triggered, the backend culls the graph to a localized blast radius (max depth = 3) and injects only the relevant source code into the prompt.
6. **Hardware-Bound Inference:** The Ollama API triggers the local Qwen 3 4B model with a strictly throttled context window, streaming the response back to the React UI.

---

## 🛠️ Overcoming Engineering Challenges

This project was built to run entirely locally on highly constrained hardware **(Nvidia GPU with 6GB VRAM limit)**. This required solving several complex bottlenecks:

### 1. Mitigating CUDA Stack Buffer Overruns (OOM)
Initial attempts to pass the entire AST graph to Llama 3.1 8B caused fatal C++ `0xc0000409` memory leaks and CUDA shared object initialization failures. 
* **The Fix:** Transitioned the LLM engine to **Qwen 3 4B** (optimized for code reasoning at ~2.5GB VRAM) and implemented a hard `num_ctx: 4096` cap in the API pipeline. This left a safe 2GB VRAM buffer for context generation, permanently eliminating GPU crashes while retaining deep logical reasoning.

### 2. The "Self" Resolution Problem in AST
Standard Python AST parsing sees `self.sign_payload()` simply as a call to `self`, which orphans the dependency graph.
* **The Fix:** Engineered a stateful AST node visitor that tracks `self.current_class` during traversal. When an `ast.Attribute` matches `"self"`, the parser dynamically translates it to `ClassName.sign_payload()` at parse-time, preserving the exact local blast radius for OOP architectures.

### 3. Rendering Performance for 1000+ Nodes
Rendering large codebases causes standard DOM elements to lag severely.
* **The Fix:** Offloaded node positioning math to `Dagre` (calculating the DAG structure headlessly), stripped unnecessary React Flow animations, and implemented strict CSS transition bounds during Search queries to keep FPS high.

---

## 💻 Tech Stack

**Backend:**
* Python 3.10+
* FastAPI / Uvicorn
* `ast` (Python Abstract Syntax Tree)
* Pydantic

**Frontend:**
* React 18 / Vite
* react-force-graph (2D canvas + 3D WebGL graph)
* Tailwind CSS v4
* React-Markdown

**AI Engine:**
* Ollama (Local inference)
* Qwen 3 4B (Optimized code modeling)

---

## ⚙️ Local Setup & Installation

### Prerequisites
* Python 3.10+
* Node.js 18+
* [Ollama](https://ollama.com/) installed and running locally.

### 1. Initialize the Local AI
Open a terminal and pull the lightweight code model:
```bash
ollama run qwen3:4b
```

### 2. Run the backend and frontend
```bash
python -m venv venv && venv\Scripts\pip install -r requirements.txt -r agent-requirements.txt
venv\Scripts\python api.py                 # API on :8000
cd frontend && npm install && npm run dev    # UI on :5173 (proxies /api to :8000)
```
Set `ADMIN_PASSWORD` (12+ chars) and `AGENT_TOKEN` (32+ chars) to use the admin panel and AI locally,
then start the agent with `python agent.py --server ws://127.0.0.1:8000`.

---

## ☁️ Hosting (Render + your own GPU)

```
visitor ──► Render (website + AST graph API) ◄── outbound WebSocket ── agent.py on your PC ──► Ollama
```

* **Render** hosts the website and does cloning/parsing. It never calls into your PC.
* **`agent.py`** runs on your PC, dials *out* to Render, and only runs `ollama chat` with clamped settings.
* **Admin panel** (`/#/admin`): one switch decides whether any AI request is forwarded to your PC. It starts **off** on every deploy/restart.

**Guardrails:** public `https://github.com/owner/repo` URLs only (no SSRF / option injection), 90 s clone timeout,
300 MB checkout cap, symlinks disabled, 1,500 Python files max, per-visitor hourly limits, global daily AI cap,
max 4 queued AI jobs, 1,500-char questions, code context looked up server-side, admin login throttled (5 / 15 min),
agent token required for the WebSocket, model allow-list and 4K context clamp enforced again on your PC.

**Deploy:** Render → *New → Blueprint* → pick this repo (uses `render.yaml`). Set `ADMIN_PASSWORD` and `AGENT_TOKEN`.
Then on your PC put the same values plus `SERVER_URL=wss://<your-app>.onrender.com` in `.secrets.env` and run
`./start-agent.ps1`. Open `/#/admin` and flip the switch.

