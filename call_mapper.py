import ast
import logging
from pathlib import Path
from typing import Dict, List, Tuple, Optional, Union

class CallVisitor(ast.NodeVisitor):
    def __init__(self, file_path: str, local_imports: Dict[str, Path], repo_root: Path):
        self.file_path = file_path
        self.local_imports = local_imports
        self.repo_root = repo_root
        
        self.current_caller: Optional[str] = None
        self.current_class: Optional[str] = None
        
        # List of edges: (caller_id, callee_id)
        self.edges: List[Tuple[str, str]] = []

    def visit_ClassDef(self, node: ast.ClassDef):
        prev_class = self.current_class
        self.current_class = node.name
        self.generic_visit(node)
        self.current_class = prev_class

    def visit_FunctionDef(self, node: ast.FunctionDef):
        self._handle_function(node)

    def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef):
        self._handle_function(node)

    def _handle_function(self, node: Union[ast.FunctionDef, ast.AsyncFunctionDef]):
        prev_caller = self.current_caller
        
        qualname = f"{self.current_class}.{node.name}" if self.current_class else node.name
        self.current_caller = f"{self.file_path}::{qualname}"
        
        self.generic_visit(node)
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
            value_name = self._get_call_name(node.value)
            if value_name:
                # Day 13 Fix: Translate `self.` to the actual Class name
                if value_name == "self" and self.current_class:
                    return f"{self.current_class}.{node.attr}"
                return f"{value_name}.{node.attr}"
            return node.attr
        return None

    def _resolve_callee_id(self, callee_name: str) -> Optional[str]:
        """Attempts to map a called function name to a specific file using local imports."""
        parts = callee_name.split(".")
        base_name = parts[0]

        if base_name in self.local_imports:
            target_file = self.local_imports[base_name]
            rel_target = target_file.relative_to(self.repo_root).as_posix()
            
            if len(parts) > 1:
                entity = ".".join(parts[1:])
                return f"{rel_target}::{entity}"
            else:
                return f"{rel_target}::{base_name}"
        
        return f"{self.file_path}::{callee_name}"

def map_file_calls(file_path: Path, local_imports: Dict[str, Path], repo_root: Path) -> List[Tuple[str, str]]:
    """Reads a Python file and returns a list of (caller_id, callee_id) dependency edges."""
    try:
        source_code = file_path.read_text(encoding="utf-8")
        tree = ast.parse(source_code, filename=str(file_path))
        rel_path = file_path.relative_to(repo_root).as_posix()
        
        visitor = CallVisitor(rel_path, local_imports, repo_root)
        visitor.visit(tree)
        
        return visitor.edges
    except Exception as e:
        logging.warning(f"Failed to map calls in {file_path}: {e}")
        return []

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