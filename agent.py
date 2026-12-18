"""CodeImpact LLM agent: runs on YOUR PC and lends your local Ollama to the hosted site.

It dials OUT to the server (no open ports on your machine). It only ever runs
`ollama chat` with clamped settings; the server cannot make it pull, delete or
run anything else. Jobs only arrive while the admin switch is ON. Stop it any
time with Ctrl+C.

Usage (PowerShell):
    $env:AGENT_TOKEN = "<same token as on Render>"
    python agent.py --server wss://your-app.onrender.com
"""
import argparse
import asyncio
import json
import os
import time

import ollama
import websockets

VERSION = "1.0"
ALLOWED_ROLES = {"system", "user"}
MAX_MESSAGES = 4
MAX_CHARS_PER_MESSAGE = 20_000
MAX_JOBS_PER_MINUTE = 20
OPTION_LIMITS = {"temperature": (0.0, 1.0), "num_ctx": (512, 4096), "num_predict": (16, 1200)}


def log(msg: str):
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def clamp_options(raw: dict) -> dict:
    opts = {"num_ctx": 4096, "num_predict": 1200, "temperature": 0.2}
    for key, (lo, hi) in OPTION_LIMITS.items():
        if isinstance(raw.get(key), (int, float)):
            opts[key] = type(lo)(min(max(raw[key], lo), hi))
    return opts


def validate_messages(messages) -> list[dict]:
    if not isinstance(messages, list) or not 1 <= len(messages) <= MAX_MESSAGES:
        raise ValueError("bad message list")
    clean = []
    for m in messages:
        if not isinstance(m, dict) or m.get("role") not in ALLOWED_ROLES or not isinstance(m.get("content"), str):
            raise ValueError("bad message")
        clean.append({"role": m["role"], "content": m["content"][:MAX_CHARS_PER_MESSAGE]})
    return clean


class Agent:
    def __init__(self, server: str, token: str, ollama_host: str, allow_models: set[str] | None):
        self.url = server.rstrip("/") + "/api/agent/ws"
        self.token = token
        self.client = ollama.AsyncClient(host=ollama_host)
        self.allow_models = allow_models
        self.models: list[str] = []
        self.lock = asyncio.Lock()          # one generation at a time on your GPU
        self.recent: list[float] = []

    async def installed_models(self) -> list[str]:
        resp = await self.client.list()
        names = [m.model for m in resp.models if m.model]
        if self.allow_models:
            names = [n for n in names if n in self.allow_models]
        return names

    async def handle_job(self, ws, job: dict):
        job_id = str(job.get("id", ""))[:64]
        try:
            now = time.monotonic()
            self.recent = [t for t in self.recent if now - t < 60]
            if len(self.recent) >= MAX_JOBS_PER_MINUTE:
                raise ValueError("local rate limit reached")
            self.recent.append(now)

            model = job.get("model")
            if model not in self.models:
                raise ValueError(f"model {model!r} is not allowed on this machine")
            messages = validate_messages(job.get("messages"))
            options = clamp_options(job.get("options") or {})

            async with self.lock:
                started = time.monotonic()
                log(f"job {job_id[:6]}: {model}, {sum(len(m['content']) for m in messages)} chars in")
                resp = await self.client.chat(model=model, messages=messages, options=options, think=False)
                content = resp.message.content or ""
                log(f"job {job_id[:6]}: done in {time.monotonic() - started:.1f}s, {len(content)} chars out")
            await ws.send(json.dumps({"type": "result", "id": job_id, "ok": True, "content": content}))
        except Exception as e:
            log(f"job {job_id[:6]}: rejected/failed: {e}")
            await ws.send(json.dumps({"type": "result", "id": job_id, "ok": False, "error": "The AI machine could not complete this request."}))

    async def run_once(self):
        self.models = await self.installed_models()
        if not self.models:
            raise RuntimeError("No allowed Ollama models found. Is Ollama running? (ollama list)")
        async with websockets.connect(
            self.url,
            additional_headers={"Authorization": f"Bearer {self.token}"},
            max_size=2 * 1024 * 1024,
            ping_interval=20,
            open_timeout=60,               # Render free tier may need to wake up
        ) as ws:
            await ws.send(json.dumps({"type": "hello", "models": self.models, "version": VERSION}))
            log(f"connected to {self.url} — offering {', '.join(self.models)}")
            log("waiting for jobs (they only arrive while the admin switch is ON). Ctrl+C to stop.")
            tasks = set()
            async for raw in ws:
                if len(raw) > 2 * 1024 * 1024:
                    continue
                msg = json.loads(raw)
                if msg.get("type") == "job":
                    t = asyncio.create_task(self.handle_job(ws, msg))
                    tasks.add(t)
                    t.add_done_callback(tasks.discard)

    async def run_forever(self):
        delay = 2
        while True:
            try:
                await self.run_once()
                delay = 2
            except websockets.InvalidStatus as e:
                log(f"server refused the connection ({e.response.status_code}). Check AGENT_TOKEN and the server URL.")
                delay = 60
            except websockets.ConnectionClosed as e:
                if e.rcvd and e.rcvd.code == 4003:
                    log("server rejected the token. Check AGENT_TOKEN.")
                    delay = 60
                else:
                    log(f"disconnected ({e.rcvd.reason if e.rcvd else 'no reason'}); reconnecting…")
            except Exception as e:
                log(f"connection problem: {e}")
            await asyncio.sleep(delay)
            delay = min(delay * 2, 30)


def main():
    p = argparse.ArgumentParser(description="Lend your local Ollama to a hosted CodeImpact server.")
    p.add_argument("--server", default=os.environ.get("CODEIMPACT_SERVER", "ws://127.0.0.1:8000"),
                   help="wss://your-app.onrender.com (or ws://127.0.0.1:8000 for local testing)")
    p.add_argument("--ollama", default=os.environ.get("OLLAMA_HOST", "http://127.0.0.1:11434"))
    p.add_argument("--allow-model", action="append", help="only offer these models (repeatable)")
    args = p.parse_args()

    token = os.environ.get("AGENT_TOKEN", "")
    if len(token) < 32:
        raise SystemExit("Set AGENT_TOKEN (32+ chars, same value as on the server) before starting the agent.")
    if args.server.startswith("ws://") and "127.0.0.1" not in args.server and "localhost" not in args.server:
        raise SystemExit("Refusing to send the token over plain ws:// to a remote host. Use wss://.")

    agent = Agent(args.server, token, args.ollama, set(args.allow_model) if args.allow_model else None)
    try:
        asyncio.run(agent.run_forever())
    except KeyboardInterrupt:
        log("agent stopped.")


if __name__ == "__main__":
    main()
