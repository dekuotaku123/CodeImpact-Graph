import ast
import logging
from pathlib import Path
from typing import Dict, List, Optional, Tuple, Union

# Marks a `super().attr` call: "file::Cls.<super>.attr". The graph engine resolves
# it against Cls's base classes once every file has been parsed.
SUPER_MARKER = "<super>"


class CallVisitor(ast.NodeVisitor):
    def __init__(self, file_path: str, local_imports: Dict[str, Path], repo_root: Path):
        self.file_path = file_path
        self.local_imports = local_imports
        self.repo_root = repo_root

        # Enclosing scopes as (kind, name); must match ast_parser.DefinitionVisitor
        # so caller ids line up with definition ids.
        self.scope: List[Tuple[str, str]] = []
        self.current_caller: Optional[str] = None
        # Qualname of the nearest enclosing class (e.g. "Outer.Inner"), for `self.` calls.
        self.current_class: Optional[str] = None

        # List of edges: (caller_id, callee_id)
        self.edges: List[Tuple[str, str]] = []
        # class_id -> ids of its base classes, used to resolve inherited methods
        self.bases: Dict[str, List[str]] = {}

    def _qualname(self, name: str) -> str:
        return ".".join([n for _, n in self.scope] + [name])

    def visit_ClassDef(self, node: ast.ClassDef):
        qualname = self._qualname(node.name)
        base_ids = []
        for base in node.bases:
            base_name = self._get_call_name(base)
            if base_name and base_name != "object":
                base_ids.append(self._resolve_callee_id(base_name))
        if base_ids:
            self.bases[f"{self.file_path}::{qualname}"] = base_ids

        prev_class = self.current_class
        self.current_class = qualname
        self.scope.append(("class", node.name))
        self.generic_visit(node)
        self.scope.pop()
        self.current_class = prev_class

    def visit_FunctionDef(self, node: ast.FunctionDef):
        self._handle_function(node)

    def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef):
        self._handle_function(node)

    def _handle_function(self, node: Union[ast.FunctionDef, ast.AsyncFunctionDef]):
        prev_caller = self.current_caller
        self.current_caller = f"{self.file_path}::{self._qualname(node.name)}"
        self.scope.append(("function", node.name))
        self.generic_visit(node)
        self.scope.pop()
        self.current_caller = prev_caller

    def visit_Call(self, node: ast.Call):
        if not self.current_caller:
            self.generic_visit(node)
            return

        callee_name = self._get_call_name(node.func)
        if callee_name:
            callee_id = self._resolve_callee_id(callee_name)
            if callee_id:
                self.edges.append((self.current_caller, callee_id))

        self.generic_visit(node)

    def _get_call_name(self, node: ast.AST) -> Optional[str]:
        """Extracts the string representation of the called function/method."""
        if isinstance(node, ast.Name):
            return node.id
        elif isinstance(node, ast.Attribute):
            if (isinstance(node.value, ast.Call) and isinstance(node.value.func, ast.Name)
                    and node.value.func.id == "super" and self.current_class):
                return f"{self.current_class}.{SUPER_MARKER}.{node.attr}"
            value_name = self._get_call_name(node.value)
            if value_name:
                # Translate `self.` to the actual Class name
                if value_name == "self" and self.current_class:
                    return f"{self.current_class}.{node.attr}"
                return f"{value_name}.{node.attr}"
            return node.attr
        return None

    def _resolve_callee_id(self, callee_name: str) -> str:
        """Maps a called name to a definition id, using the file's local imports.

        The longest imported prefix wins, so `import pkg.mod` followed by
        `pkg.mod.func()` resolves to `pkg/mod.py::func`.
        """
        if f".{SUPER_MARKER}." in callee_name:
            return f"{self.file_path}::{callee_name}"
        parts = callee_name.split(".")
        for i in range(len(parts), 0, -1):
            alias = ".".join(parts[:i])
            if alias in self.local_imports:
                rel_target = self.local_imports[alias].relative_to(self.repo_root).as_posix()
                entity = ".".join(parts[i:]) or parts[-1]
                return f"{rel_target}::{entity}"

        return f"{self.file_path}::{callee_name}"


def analyze_file(file_path: Path, local_imports: Dict[str, Path], repo_root: Path
                 ) -> Tuple[List[Tuple[str, str]], Dict[str, List[str]]]:
    """Returns (call edges, class bases) for one Python file."""
    try:
        source_code = file_path.read_text(encoding="utf-8")
        tree = ast.parse(source_code, filename=str(file_path))
        rel_path = file_path.relative_to(repo_root).as_posix()

        visitor = CallVisitor(rel_path, local_imports, repo_root)
        visitor.visit(tree)

        return visitor.edges, visitor.bases
    except Exception as e:
        logging.warning(f"Failed to map calls in {file_path}: {e}")
        return [], {}


def map_file_calls(file_path: Path, local_imports: Dict[str, Path], repo_root: Path) -> List[Tuple[str, str]]:
    """Reads a Python file and returns a list of (caller_id, callee_id) dependency edges."""
    return analyze_file(file_path, local_imports, repo_root)[0]

# ==========================================
# Day 4 Execution & Testing
# ==========================================
if __name__ == "__main__":
    from ingester import RepositoryIngester
    from import_resolver import extract_file_imports
    
    TARGET_REPO = "https://github.com/pallets/flask.git"
    ingester = RepositoryIngester(TARGET_REPO)
    
    if ingester.clone():
        py_files = ingester.get_python_files()
        all_edges = []
        
        print("\nMapping AST calls to build dependency edges...")
        
        for pf in py_files:
            local_imports = extract_file_imports(pf, ingester.repo_path)
            file_edges = map_file_calls(pf, local_imports, ingester.repo_path)
            all_edges.extend(file_edges)
            
        print(f"Successfully mapped {len(all_edges)} call edges.\n")
        
        for caller, callee in all_edges[:10]:
            print(f"Caller: {caller}\n └── Calls: {callee}\n")
            
    ingester.cleanup()