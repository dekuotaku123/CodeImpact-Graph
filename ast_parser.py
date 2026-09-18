import ast
import logging
from pathlib import Path
from typing import Dict, Any, Union

class DefinitionVisitor(ast.NodeVisitor):
    def __init__(self, file_path: str, source_code: str):
        self.file_path = file_path
        self.source_code = source_code
        self.definitions: Dict[str, Any] = {}
        # Keep track of the current class to identify methods vs standalone functions
        self.current_class = None

    def visit_ClassDef(self, node: ast.ClassDef):
        node_id = f"{self.file_path}::{node.name}"
        self.definitions[node_id] = {
            "type": "class",
            "name": node.name,
            "qualname": node.name,
            "file": self.file_path,
            "line_start": node.lineno,
            "line_end": node.end_lineno,
            # ast.get_source_segment extracts the exact text without manual line math
            "source": ast.get_source_segment(self.source_code, node)
        }
        
        # Track context before visiting children (methods)
        prev_class = self.current_class
        self.current_class = node.name
        self.generic_visit(node)
        self.current_class = prev_class

    def visit_FunctionDef(self, node: ast.FunctionDef):
        self._handle_function(node)

    def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef):
        self._handle_function(node)

    def _handle_function(self, node: Union[ast.FunctionDef, ast.AsyncFunctionDef]):
        node_type = "method" if self.current_class else "function"
        qualname = f"{self.current_class}.{node.name}" if self.current_class else node.name
        node_id = f"{self.file_path}::{qualname}"
        
        self.definitions[node_id] = {
            "type": node_type,
            "name": node.name,
            "qualname": qualname,
            "file": self.file_path,
            "line_start": node.lineno,
            "line_end": node.end_lineno,
            "source": ast.get_source_segment(self.source_code, node)
        }
        # Visit children in case of nested functions
        self.generic_visit(node)

def parse_file_definitions(file_path: Path, repo_root: Path) -> Dict[str, Any]:
    """Reads a Python file and returns a dictionary of its definitions."""
    try:
        source_code = file_path.read_text(encoding="utf-8")
        tree = ast.parse(source_code, filename=str(file_path))
        
        # as_posix() forces forward slashes on Windows
        rel_path = file_path.relative_to(repo_root).as_posix()
        
        visitor = DefinitionVisitor(rel_path, source_code)
        visitor.visit(tree)
        
        return visitor.definitions
    except SyntaxError as e:
        logging.warning(f"Syntax error in {file_path}: {e}")
        return {}
    except Exception as e:
        logging.warning(f"Failed to parse {file_path}: {e}")
        return {}

# ==========================================
# Day 2 Execution & Testing
# ==========================================
if __name__ == "__main__":
    from ingester import RepositoryIngester
    
    TARGET_REPO = "https://github.com/pallets/flask.git"
    ingester = RepositoryIngester(TARGET_REPO)
    
    if ingester.clone():
        py_files = ingester.get_python_files()
        all_definitions = {}
        
        print(f"\nParsing {len(py_files)} files for definitions...")
        
        for pf in py_files:
            file_defs = parse_file_definitions(pf, ingester.repo_path)
            all_definitions.update(file_defs)
            
        print(f"Successfully extracted {len(all_definitions)} definitions (classes/functions/methods).\n")
        
        # Sample the output to verify
        sample_keys = list(all_definitions.keys())[:3]
        for key in sample_keys:
            node_data = all_definitions[key]
            print(f"ID: {key}")
            print(f"  Type: {node_data['type']}")
            print(f"  Lines: {node_data['line_start']} -> {node_data['line_end']}")
            # Print just the first line of the source to verify extraction works
            first_line = node_data['source'].split('\n')[0]
            print(f"  Signature: {first_line} ...\n")
            
    ingester.cleanup()