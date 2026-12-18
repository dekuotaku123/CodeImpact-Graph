"""Request guardrails: repo URL validation, per-IP rate limiting, admin tokens."""
import base64
import hashlib
import hmac
import re
import threading
import time
from collections import defaultdict, deque

from fastapi import Request

# Only public GitHub repos over HTTPS. This blocks file://, ssh, internal hosts
# (SSRF) and git option injection such as "--upload-pack=...".
_GITHUB_RE = re.compile(
    r"^https://github\.com/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))/([A-Za-z0-9._-]{1,100}?)(?:\.git)?/?$"
)


def validate_repo_url(url: str) -> tuple[str, str, str]:
    """Returns (canonical_url, owner, repo) or raises ValueError."""
    url = (url or "").strip()
    m = _GITHUB_RE.match(url)
    if not m:
        raise ValueError("Only public GitHub repositories are supported, e.g. https://github.com/owner/repo")
    owner, repo = m.group(1), m.group(2)
    if repo in {".", ".."} or repo.startswith("."):
        raise ValueError("Invalid repository name.")
    return f"https://github.com/{owner}/{repo}.git", owner, repo


def client_ip(request: Request) -> str:
    """Best-effort client IP behind Render's proxy (Cloudflare in front)."""
    for header in ("cf-connecting-ip", "true-client-ip"):
        if request.headers.get(header):
            return request.headers[header].strip()
    xff = request.headers.get("x-forwarded-for")
    if xff:
        # The right-most entry is the one our own proxy observed.
        return xff.split(",")[-1].strip()
    return request.client.host if request.client else "unknown"


def ip_hash(ip: str) -> str:
    """Short, non-reversible id for logs so raw IPs never reach the admin UI."""
    return hashlib.sha256(f"codeimpact:{ip}".encode()).hexdigest()[:8]


class RateLimiter:
    """In-memory sliding-window limiter. Fine for a single instance."""

    def __init__(self):
        self._hits: dict[str, deque] = defaultdict(deque)
        self._lock = threading.Lock()

    def hit(self, key: str, limit: int, window_s: int) -> int:
        """Records a hit. Returns 0 if allowed, else seconds until retry."""
        now = time.monotonic()
        with self._lock:
            q = self._hits[key]
            while q and now - q[0] > window_s:
                q.popleft()
            if len(q) >= limit:
                return int(window_s - (now - q[0])) + 1
            q.append(now)
            if len(self._hits) > 50_000:  # crude memory guard
                self._hits = defaultdict(deque, {k: v for k, v in self._hits.items() if v})
            return 0


class TokenSigner:
    """Stateless HMAC tokens for the admin session."""

    def __init__(self, secret: str):
        self._key = secret.encode()

    def issue(self, ttl_s: int = 12 * 3600) -> str:
        exp = str(int(time.time()) + ttl_s)
        sig = hmac.new(self._key, exp.encode(), hashlib.sha256).hexdigest()
        return base64.urlsafe_b64encode(f"{exp}.{sig}".encode()).decode()

    def verify(self, token: str) -> bool:
        try:
            exp, sig = base64.urlsafe_b64decode(token.encode()).decode().split(".", 1)
            good = hmac.new(self._key, exp.encode(), hashlib.sha256).hexdigest()
            return hmac.compare_digest(sig, good) and int(exp) > time.time()
        except Exception:
            return False


def secret_equals(given: str, expected: str) -> bool:
    return bool(expected) and hmac.compare_digest(
        hashlib.sha256((given or "").encode()).digest(),
        hashlib.sha256(expected.encode()).digest(),
    )
