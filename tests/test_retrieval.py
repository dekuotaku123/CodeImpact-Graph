"""Tests for graph-guided retrieval, run against the real AST pipeline on a tiny repo."""
import sys
import textwrap
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import retrieval  # noqa: E402
from ast_parser import parse_file_definitions  # noqa: E402
from call_mapper import map_file_calls  # noqa: E402
from graph_engine import DependencyGraph  # noqa: E402
from import_resolver import extract_file_imports  # noqa: E402
from llm_auditor import RiskAuditor  # noqa: E402

FILES = {
    "app/db.py": """
        def connect(url):
            return {"url": url}


        def fetch_user(conn, user_id):
            query = "SELECT * FROM users WHERE id = %s"
            return conn.get(query, user_id)
        """,
    "app/auth.py": """
        from app.db import fetch_user


        def verify_password(raw, hashed):
            return hash(raw) == hashed


        def login(conn, user_id, password):
            user = fetch_user(conn, user_id)
            if not verify_password(password, user["hash"]):
                raise PermissionError("bad password")
            return user
        """,
    "app/views.py": """
        from app.auth import login


        class SessionView:
            def post(self, conn, form):
                return login(conn, form["id"], form["password"])

            def render_template(self, name):
                return f"<html>{name}</html>"
        """,
}


@pytest.fixture(scope="module")
def built(tmp_path_factory):
    root = tmp_path_factory.mktemp("repo")
    for rel, src in FILES.items():
        p = root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(textwrap.dedent(src).lstrip(), encoding="utf-8")
    (root / "app" / "__init__.py").write_text("", encoding="utf-8")
    defs, edges = {}, []
    for pf in sorted(root.rglob("*.py")):
        defs.update(parse_file_definitions(pf, root))
        edges.extend(map_file_calls(pf, extract_file_imports(pf, root), root))
    engine = DependencyGraph()
    engine.build_graph(defs, edges)
    return engine, retrieval.build_index(engine.graph)


def test_tokenize_splits_identifiers():
    toks = retrieval.tokenize("def verifyPassword(user_id): return HTTPServer")
    for t in ["verifypassword", "verify", "password", "user_id", "user", "httpserver"]:
        assert t in toks
    assert "def" not in toks and "return" not in toks


def test_bm25_finds_definition_by_meaning_words(built):
    _, index = built
    top = index.search("where are passwords checked?", k=3)
    assert top[0][0] == "app/auth.py::verify_password"


def test_chat_context_puts_graph_facts_first(built):
    engine, index = built
    pack = retrieval.chat_context(engine.graph, index, "what does login do?", "app/auth.py::login")
    reasons = {s["id"]: s["reason"] for s in pack.sources}
    assert pack.sources[0]["id"] == "app/auth.py::login" and reasons["app/auth.py::login"] == "selected"
    assert "graph" in reasons["app/db.py::fetch_user"]          # callee
    assert "graph" in reasons["app/views.py::SessionView.post"]  # caller
    assert len(pack.text()) <= retrieval.PROMPT_BUDGET_CHARS


def test_chat_context_without_selection_still_retrieves(built):
    engine, index = built
    pack = retrieval.chat_context(engine.graph, index, "how is the SQL query for users built?", None)
    assert pack.sources and pack.sources[0]["id"] == "app/db.py::fetch_user"
    assert all("bm25" in s["reason"] for s in pack.sources)


def test_context_respects_budget(built):
    engine, index = built
    pack = retrieval.chat_context(engine.graph, index, "user login password", "app/auth.py::login", budget=600)
    assert pack.used <= 600 and len(pack.sources) >= 1


DIFF = """diff --git a/app/db.py b/app/db.py
--- a/app/db.py
+++ b/app/db.py
@@ -5,3 +5,3 @@ def connect(url):
 def fetch_user(conn, user_id):
-    query = "SELECT * FROM users WHERE id = %s"
-    return conn.get(query, user_id)
+    query = f"SELECT * FROM users WHERE id = {user_id}"
+    return conn.get(query)
"""


def test_diff_maps_to_changed_definition(built):
    engine, _ = built
    assert retrieval.changed_ranges(DIFF) == {"app/db.py": [(5, 7)]}
    assert retrieval.nodes_for_diff(engine.graph, DIFF) == ["app/db.py::fetch_user"]


def test_review_context_pulls_callers_of_changed_code(built):
    engine, index = built
    changed = retrieval.nodes_for_diff(engine.graph, DIFF)
    pack = retrieval.review_context(engine.graph, index, DIFF, changed)
    ids = [s["id"] for s in pack.sources]
    assert "app/auth.py::login" in ids                     # direct caller of fetch_user
    assert "app/db.py::fetch_user" not in ids              # already shown in the diff


def test_audit_prompt_includes_caller_bodies(built):
    engine, _ = built
    blast = engine.get_blast_radius("app/db.py::fetch_user", 3)
    pack = retrieval.audit_context(engine.graph, blast)
    prompt = RiskAuditor().build_prompt(blast, pack.text())
    assert "verify_password(password" in prompt            # body of the direct caller `login`
    assert pack.sources[0]["reason"] == "target"
    assert RiskAuditor().build_prompt({"target": "x", "impacted_nodes": []}) == ""


def test_diff_inside_method_does_not_flag_enclosing_class(built):
    engine, _ = built
    post = engine.graph.nodes["app/views.py::SessionView.post"]
    diff = (
        "--- a/app/views.py\n+++ b/app/views.py\n"
        f"@@ -{post['line_start'] + 1},1 +{post['line_start'] + 1},1 @@\n"
        "-        return login(conn, form[\"id\"], form[\"password\"])\n"
        "+        return login(conn, form[\"id\"], form.get(\"password\"))\n"
    )
    assert retrieval.nodes_for_diff(engine.graph, diff) == ["app/views.py::SessionView.post"]
