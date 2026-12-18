"""LLM relay: forwards AI jobs to the owner's PC agent over an outbound WebSocket.

The PC is never contacted unless (a) the agent itself has dialled in with the
AGENT_TOKEN and (b) the admin has switched AI on. The switch starts OFF on
every server boot.
"""
import asyncio
import datetime as dt
import logging
import time
import uuid
from collections import deque
from typing import Any, Optional

from fastapi import WebSocket


class AIUnavailable(Exception):
    pass


class AgentHub:
    MAX_PENDING = 4          # jobs waiting on the PC at once
    JOB_TIMEOUT_S = 240

    def __init__(self):
        self.enabled = False
        self.model: Optional[str] = None
        self.daily_cap = 150
        self.limits = {"chat_per_hour": 20, "audit_per_hour": 8, "ingest_per_hour": 10}

        self._ws: Optional[WebSocket] = None
        self._send_lock = asyncio.Lock()
        self.agent_models: list[str] = []
        self.agent_info: dict[str, Any] = {}
        self.agent_connected_at: Optional[float] = None
        self.agent_last_seen: Optional[float] = None

        self._pending: dict[str, asyncio.Future] = {}
        self._day = dt.date.today()
        self.jobs_today = 0
        self.recent: deque = deque(maxlen=40)

    # ---------- public state ----------
    @property
    def agent_online(self) -> bool:
        return self._ws is not None

    @property
    def ai_online(self) -> bool:
        return self.enabled and self.agent_online and bool(self.model)

    def public_status(self) -> dict:
        return {"ai_online": self.ai_online, "model": self.model if self.ai_online else None,
                "busy": len(self._pending)}

    def admin_state(self) -> dict:
        self._roll_day()
        return {
            "enabled": self.enabled,
            "model": self.model,
            "daily_cap": self.daily_cap,
            "limits": self.limits,
            "jobs_today": self.jobs_today,
            "pending": len(self._pending),
            "agent": {
                "online": self.agent_online,
                "models": self.agent_models,
                "info": self.agent_info,
                "connected_at": self.agent_connected_at,
                "last_seen": self.agent_last_seen,
            },
            "recent": list(self.recent)[::-1],
        }

    def update(self, settings: dict):
        if "enabled" in settings:
            self.enabled = bool(settings["enabled"])
        if settings.get("model"):
            if self.agent_models and settings["model"] not in self.agent_models:
                raise ValueError("That model is not installed on the agent.")
            self.model = settings["model"]
        if "daily_cap" in settings:
            self.daily_cap = max(0, min(int(settings["daily_cap"]), 5000))
        for k in self.limits:
            if k in settings:
                self.limits[k] = max(0, min(int(settings[k]), 500))
        logging.info("Admin settings updated: enabled=%s model=%s", self.enabled, self.model)

    # ---------- jobs ----------
    def _roll_day(self):
        if dt.date.today() != self._day:
            self._day, self.jobs_today = dt.date.today(), 0

    async def run(self, kind: str, messages: list[dict], options: dict, who: str) -> str:
        self._roll_day()
        if not self.enabled:
            raise AIUnavailable("AI is switched off by the owner right now.")
        if not self.agent_online or not self.model:
            raise AIUnavailable("The owner's AI machine is offline right now.")
        if len(self._pending) >= self.MAX_PENDING:
            raise AIUnavailable("The AI is busy. Please try again in a minute.")
        if self.jobs_today >= self.daily_cap:
            raise AIUnavailable("Today's AI quota is used up. Please come back tomorrow.")

        job_id = uuid.uuid4().hex
        fut = asyncio.get_running_loop().create_future()
        self._pending[job_id] = fut
        self.jobs_today += 1
        entry = {"ts": time.time(), "kind": kind, "who": who, "status": "running", "ms": None}
        self.recent.append(entry)
        started = time.monotonic()
        try:
            async with self._send_lock:
                if self._ws is None:
                    raise AIUnavailable("The owner's AI machine went offline.")
                await self._ws.send_json({"type": "job", "id": job_id, "model": self.model,
                                          "messages": messages, "options": options})
            result = await asyncio.wait_for(fut, timeout=self.JOB_TIMEOUT_S)
            entry["status"] = "ok"
            return result
        except asyncio.TimeoutError:
            entry["status"] = "timeout"
            raise AIUnavailable("The AI took too long to answer.")
        except AIUnavailable:
            entry["status"] = "failed"
            raise
        finally:
            entry["ms"] = int((time.monotonic() - started) * 1000)
            self._pending.pop(job_id, None)

    # ---------- agent socket ----------
    async def serve_agent(self, ws: WebSocket):
        if self._ws is not None:
            try:
                await self._ws.close(code=4000, reason="replaced by a new agent")
            except Exception:
                pass
        self._ws = ws
        self.agent_connected_at = self.agent_last_seen = time.time()
        logging.info("LLM agent connected.")
        try:
            while True:
                msg = await ws.receive_json()
                self.agent_last_seen = time.time()
                kind = msg.get("type")
                if kind == "hello":
                    models = [m for m in msg.get("models", []) if isinstance(m, str)][:50]
                    self.agent_models = models
                    self.agent_info = {"version": str(msg.get("version", ""))[:20]}
                    if self.model not in models:
                        self.model = models[0] if models else None
                elif kind == "result":
                    fut = self._pending.get(str(msg.get("id")))
                    if fut and not fut.done():
                        if msg.get("ok"):
                            fut.set_result(str(msg.get("content", ""))[:40_000])
                        else:
                            fut.set_exception(AIUnavailable(str(msg.get("error", "AI error"))[:300]))
        finally:
            if self._ws is ws:
                self._ws = None
                for fut in self._pending.values():
                    if not fut.done():
                        fut.set_exception(AIUnavailable("The owner's AI machine disconnected."))
                logging.info("LLM agent disconnected.")

    async def kick_agent(self):
        if self._ws is not None:
            await self._ws.close(code=4001, reason="disconnected by admin")
