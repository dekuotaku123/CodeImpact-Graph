"""Graph-guided retrieval (GraphRAG) over the AST dependency graph.

Every parsed definition (class / function / method) is already a perfect
retrieval chunk: exact boundaries, source, file and line range. This module adds
a code-aware BM25 index over those nodes and a context builder that combines:

  1. graph facts   - the selected node, what it calls, who calls it (deterministic)
  2. lexical hits  - BM25 matches for the question / diff (probabilistic)

The context is packed into a fixed character budget so prompts stay inside the
4096-token window the PC agent enforces.
"""
import math
import re
from collections import Counter

# ~2.6k tokens of prompt leaves room for the 1200-token answer in a 4096 window.
PROMPT_BUDGET_CHARS = 8000
SNIPPET_CHARS = 1400

_IDENT = re.compile(r"[A-Za-z_][A-Za-z0-9_]*|\d+")
_SUBWORD = re.compile(r"[A-Z]?[a-z]+|[A-Z]+(?![a-z])|\d+")
STOPWORDS = {
    "the", "a", "an", "and", "or", "of", "to", "in", "is", "it", "for", "on", "with", "as", "at", "by", "be",
    "this", "that", "if", "else", "elif", "return", "self", "cls", "def", "class", "none", "true", "false",
    "import", "from", "not", "pass", "what", "how", "does", "where", "which", "who", "why", "when", "do", "are",
    "can", "me", "my", "you", "your", "about", "there", "explain", "code", "function", "method", "file",
}

CODE_TYPES = {"class", "function", "method"}


def _stem(word: str) -> str:
    """Tiny suffix stripper so questions ("passwords checked") meet code ("check_password")."""
    for suffix in ("ing", "ed", "es", "s"):
        if len(word) > len(suffix) + 3 and word.endswith(suffix):
            return word[: -len(suffix)]
    return word


def tokenize(text: str) -> list[str]:
    """Identifiers are kept whole and also split on camelCase / snake_case, then lightly stemmed."""
    out: list[str] = []
    for tok in _IDENT.findall(text):
        low = tok.lower()
        if len(low) < 2 or low in STOPWORDS:
            continue
        out.append(_stem(low))
        parts = _SUBWORD.findall(tok)
        if len(parts) > 1:
            out.extend(_stem(p.lower()) for p in parts if len(p) > 1 and p.lower() not in STOPWORDS)
    return out


class BM25Index:
    def __init__(self, ids: list[str], docs: list[list[str]], k1: float = 1.4, b: float = 0.75):
        self.ids, self.k1, self.b = ids, k1, b
        self.tfs = [Counter(d) for d in docs]
        self.lens = [len(d) for d in docs]
        self.avgdl = (sum(self.lens) / len(docs)) if docs else 1.0
        df: Counter = Counter()
        for tf in self.tfs:
            df.update(tf.keys())
        n = len(docs)
        self.idf = {t: math.log(1 + (n - f + 0.5) / (f + 0.5)) for t, f in df.items()}

    def search(self, query: str, k: int = 8, exclude: set[str] | None = None) -> list[tuple[str, float]]:
        terms = sorted({t for t in tokenize(query) if t in self.idf}, key=lambda t: -self.idf[t])[:48]
        if not terms:
            return []
        scored = []
        for i, tf in enumerate(self.tfs):
            if exclude and self.ids[i] in exclude:
                continue
            norm = self.k1 * (1 - self.b + self.b * self.lens[i] / (self.avgdl or 1))
            s = 0.0
            for t in terms:
                f = tf.get(t)
                if f:
                    s += self.idf[t] * f * (self.k1 + 1) / (f + norm)
            if s > 0:
                scored.append((self.ids[i], s))
        scored.sort(key=lambda x: -x[1])
        return scored[:k]


def build_index(graph) -> BM25Index:
    """Index every parsed definition. Class bodies are capped so a big class doesn't swamp its methods."""
    ids, docs = [], []
    for node_id, data in graph.nodes(data=True):
        if data.get("type") not in CODE_TYPES or not data.get("source"):
            continue
        source = data["source"]
        if data["type"] == "class":
            source = "\n".join(source.splitlines()[:30])
        # Name and path count twice: they are the strongest signal for "where is X" questions.
        text = f"{node_id} {data.get('qualname', '')} {data.get('qualname', '')}\n{source}"
        ids.append(node_id)
        docs.append(tokenize(text))
    return BM25Index(ids, docs)


# ---------------------------------------------------------------- context packing
def _snippet(graph, node_id: str, reason: str, limit: int = SNIPPET_CHARS) -> str:
    d = graph.nodes[node_id]
    src = d.get("source") or ""
    if len(src) > limit:
        src = src[:limit] + "\n    # … truncated"
    return f"### `{node_id}` (lines {d.get('line_start')}-{d.get('line_end')}) [{reason}]\n```python\n{src}\n```"


class ContextPack:
    """Collects snippets in priority order until the character budget is spent."""

    def __init__(self, graph, budget: int):
        self.graph, self.budget = graph, budget
        self.parts: list[str] = []
        self.sources: list[dict] = []
        self.seen: set[str] = set()
        self.used = 0

    def add(self, node_id: str, reason: str, score: float | None = None, limit: int = SNIPPET_CHARS) -> bool:
        if node_id in self.seen or not self.graph.has_node(node_id):
            return False
        data = self.graph.nodes[node_id]
        if data.get("type") not in CODE_TYPES or not data.get("source"):
            return False
        if data["type"] == "class" and reason != "selected" and reason != "target":
            # methods are their own nodes; a class header + docstring is enough context
            limit = min(limit, 500)
        block = _snippet(self.graph, node_id, reason, limit)
        if self.used + len(block) > self.budget:
            # try a shorter version before giving up
            block = _snippet(self.graph, node_id, reason, max(300, self.budget - self.used - 200))
            if self.used + len(block) > self.budget:
                return False
        self.parts.append(block)
        self.used += len(block)
        self.seen.add(node_id)
        src = {"id": node_id, "name": data.get("qualname") or data.get("name"), "reason": reason,
               "line_start": data.get("line_start"), "line_end": data.get("line_end")}
        if score is not None:
            src["score"] = round(score, 2)
        self.sources.append(src)
        return True

    def text(self) -> str:
        return "\n\n".join(self.parts) if self.parts else "(no matching code found in the graph)"


def _neighbours(graph, node_id: str, direction: str, limit: int) -> list[str]:
    it = graph.successors(node_id) if direction == "out" else graph.predecessors(node_id)
    out = [n for n in it if graph.nodes[n].get("type") in CODE_TYPES]
    return sorted(out)[:limit]


def chat_context(graph, index: BM25Index, query: str, node_id: str | None,
                 budget: int = PROMPT_BUDGET_CHARS - 1800) -> ContextPack:
    """Graph facts about the selected node first, then BM25 hits for the question."""
    pack = ContextPack(graph, budget)
    if node_id and graph.has_node(node_id):
        pack.add(node_id, "selected", limit=2600)
        for callee in _neighbours(graph, node_id, "out", 3):
            pack.add(callee, "called by selected · graph", limit=900)
        for caller in _neighbours(graph, node_id, "in", 3):
            pack.add(caller, "calls selected · graph", limit=900)
    for rank, (hit, score) in enumerate(index.search(query, k=8, exclude=pack.seen)):
        # with no selection, the best keyword hit is the de-facto focus: give it room
        limit = 2200 if rank == 0 and not node_id else 1000
        pack.add(hit, "related · bm25", score=score, limit=limit)
    return pack


def audit_context(graph, blast: dict, budget: int = PROMPT_BUDGET_CHARS - 2200) -> ContextPack:
    """Target source, then full bodies of the nearest impacted callers."""
    pack = ContextPack(graph, budget)
    pack.add(blast["target"], "target", limit=1800)
    direct = set(graph.predecessors(blast["target"]))
    nodes = sorted(blast.get("impacted_nodes", []), key=lambda n: (n["id"] not in direct, n["id"]))
    for n in nodes:
        pack.add(n["id"], "direct caller · graph" if n["id"] in direct else "indirect caller · graph", limit=800)
    return pack


# ---------------------------------------------------------------- diff → nodes
_FILE = re.compile(r"^\+\+\+ (?:b/)?(.+?)\s*$")
_HUNK = re.compile(r"^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@")


def changed_ranges(diff: str) -> dict[str, list[tuple[int, int]]]:
    """Map each file in a unified diff to the new-file line ranges its hunks touch."""
    ranges: dict[str, list[tuple[int, int]]] = {}
    current = None
    for line in diff.splitlines():
        m = _FILE.match(line)
        if m:
            path = m.group(1).strip()
            current = None if path == "/dev/null" else path.replace("\\", "/")
            continue
        m = _HUNK.match(line)
        if m and current:
            start, length = int(m.group(1)), int(m.group(2) or 1)
            ranges.setdefault(current, []).append((start, start + max(length, 1) - 1))
    return ranges


def _match_file(by_file: dict, path: str) -> list:
    """Diff path vs. repo path when one is a sub-path of the other; [] if ambiguous."""
    longer = [f for f in by_file if f.endswith("/" + path)]   # diff path is shorter
    if len(longer) == 1:
        return by_file[longer[0]]
    if longer:
        return []
    shorter = [f for f in by_file if path.endswith("/" + f)]  # diff has an extra prefix
    if not shorter:
        return []
    best = max(shorter, key=len)
    return by_file[best] if sum(len(f) == len(best) for f in shorter) == 1 else []


def nodes_for_diff(graph, diff: str) -> list[str]:
    """Innermost definitions overlapping each changed hunk (methods win over their class)."""
    ranges = changed_ranges(diff)
    if not ranges:
        return []
    by_file: dict[str, list[tuple[str, dict]]] = {}
    for nid, d in graph.nodes(data=True):
        if d.get("type") in CODE_TYPES and d.get("file"):
            by_file.setdefault(d["file"], []).append((nid, d))
    hits: list[str] = []
    for path, spans in ranges.items():
        candidates = by_file.get(path) or _match_file(by_file, path)
        for start, end in spans:
            overlapping = [(nid, d) for nid, d in candidates
                           if d.get("line_start", 0) <= end and d.get("line_end", 0) >= start]
            # keep only the innermost definitions: drop any that encloses another match
            innermost = [
                (nid, d) for nid, d in overlapping
                if not any(o is not d and d["line_start"] <= o["line_start"] and o["line_end"] <= d["line_end"]
                           for _, o in overlapping)
            ]
            for nid, _ in innermost:
                if nid not in hits:
                    hits.append(nid)
    return hits[:8]


def review_context(graph, index: BM25Index, diff: str, changed: list[str],
                   budget: int = 2600) -> ContextPack:
    """Callers of the changed definitions (they are what can break), then BM25 neighbours of the diff."""
    pack = ContextPack(graph, budget)
    pack.seen.update(changed)  # the diff itself already shows these
    for nid in changed:
        for caller in _neighbours(graph, nid, "in", 3):
            pack.add(caller, f"calls {graph.nodes[nid].get('qualname', nid)} · graph", limit=700)
    added = "\n".join(l[1:] for l in diff.splitlines() if l.startswith("+") and not l.startswith("+++"))
    for hit, score in index.search(added or diff, k=6, exclude=pack.seen):
        pack.add(hit, "related · bm25", score=score, limit=700)
    return pack
