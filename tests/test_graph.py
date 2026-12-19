"""Tests for graph accuracy: nested scopes, inheritance, dotted imports, test-file filter."""
import sys
import textwrap
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import retrieval  # noqa: E402
from ast_parser import parse_file_definitions  # noqa: E402
from call_mapper import analyze_file  # noqa: E402
from graph_engine import DependencyGraph  # noqa: E402
from import_resolver import extract_file_imports  # noqa: E402
from ingester import RepositoryIngester, is_test_file  # noqa: E402

FILES = {
    "pkg/__init__.py": "",
    "pkg/base.py": """
        class Model:
            def save(self):
                return self.validate()

            def validate(self):
                return True
        """,
    "pkg/models.py": """
        from pkg.base import Model


        class User(Model):
            def register(self):
                return self.save()


        class Admin(User):
            def promote(self):
                self.save()
                return self.register()
        """,
    "pkg/util.py": """
        def helper():
            return 1


        def outer():
            def helper():
                return 2
            return helper()


        class Outer:
            class Inner:
                def run(self):
                    return self.step()

                def step(self):
                    return 3
        """,
    "pkg/latest.py": """
        import pkg.util


        def newest():
            return pkg.util.helper()
        """,
}


@pytest.fixture(scope="module")
def graph(tmp_path_factory):
    root = tmp_path_factory.mktemp("repo")
    for rel, src in FILES.items():
        p = root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(textwrap.dedent(src).lstrip(), encoding="utf-8")
    defs, edges, bases = {}, [], {}
    for pf in sorted(root.rglob("*.py")):
        defs.update(parse_file_definitions(pf, root))
        e, b = analyze_file(pf, extract_file_imports(pf, root), root)
        edges.extend(e)
        bases.update(b)
    engine = DependencyGraph()
    engine.build_graph(defs, edges, bases)
    return engine.graph


def test_nested_function_does_not_overwrite_top_level(graph):
    top = graph.nodes["pkg/util.py::helper"]
    nested = graph.nodes["pkg/util.py::outer.helper"]
    assert "return 1" in top["source"] and "return 2" in nested["source"]
    assert nested["type"] == "function"


def test_nested_class_methods_and_self_calls(graph):
    assert graph.nodes["pkg/util.py::Outer.Inner.run"]["type"] == "method"
    assert graph.has_edge("pkg/util.py::Outer.Inner.run", "pkg/util.py::Outer.Inner.step")


def test_self_call_resolves_to_inherited_method(graph):
    assert graph.has_edge("pkg/models.py::User.register", "pkg/base.py::Model.save")
    # two levels of inheritance: Admin -> User -> Model
    assert graph.has_edge("pkg/models.py::Admin.promote", "pkg/base.py::Model.save")
    assert graph.has_edge("pkg/models.py::Admin.promote", "pkg/models.py::User.register")
    assert not graph.has_node("pkg/models.py::User.save")


def test_blast_radius_follows_inheritance(graph):
    engine = DependencyGraph()
    engine.graph = graph
    ids = {n["id"] for n in engine.get_blast_radius("pkg/base.py::Model.save")["impacted_nodes"]}
    assert {"pkg/models.py::User.register", "pkg/models.py::Admin.promote"} <= ids


def test_dotted_import_call_resolves(graph):
    assert graph.has_edge("pkg/latest.py::newest", "pkg/util.py::helper")


@pytest.mark.parametrize("name,expected", [
    ("test_app.py", True), ("app_test.py", True), ("conftest.py", True), ("tests.py", True),
    ("latest.py", False), ("contest.py", False), ("attestation.py", False), ("testing.py", False),
])
def test_is_test_file(name, expected):
    assert is_test_file(name) is expected


def test_ingester_keeps_files_with_test_in_name(tmp_path):
    ing = RepositoryIngester("https://github.com/x/y.git")
    try:
        ing.repo_path = tmp_path
        for name in ("latest.py", "test_latest.py"):
            (tmp_path / name).write_text("x = 1\n", encoding="utf-8")
        assert [p.name for p in ing.get_python_files()] == ["latest.py"]
    finally:
        ing.temp_dir.cleanup()


def test_diff_path_ambiguity_is_not_guessed(graph):
    diff = "--- a/base.py\n+++ b/base.py\n@@ -2,1 +2,1 @@\n-x\n+y\n"
    assert retrieval.nodes_for_diff(graph, diff) == ["pkg/base.py::Model.save"]
    # Two files end in "/util.py" -> ambiguous, so nothing is matched.
    import networkx as nx
    g = nx.DiGraph(graph)
    g.add_node("other/util.py::helper", type="function", file="other/util.py", line_start=1, line_end=2,
               source="def helper(): pass", qualname="helper")
    diff2 = "--- a/util.py\n+++ b/util.py\n@@ -1,1 +1,1 @@\n-x\n+y\n"
    assert retrieval.nodes_for_diff(g, diff2) == []
