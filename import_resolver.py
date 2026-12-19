import ast
import logging
from pathlib import Path
from typing import Dict, Optional

class ImportVisitor(ast.NodeVisitor):
    def __init__(self):
        # Maps local namespace alias -> fully qualified module/name string
        # e.g. {"calc": "utils.math.calculate", "np": "numpy"}
        self.imports: Dict[str, str] = {}

    def visit_Import(self, node: ast.Import):
        for alias in node.names:
            if alias.asname:
                self.imports[alias.asname] = alias.name
            else:
                # `import pkg.mod` is used as `pkg.mod.func()`: key it by the full
                # dotted path, and also bind the top-level package name.
                self.imports[alias.name] = alias.name
                top = alias.name.split(".")[0]
                self.imports.setdefault(top, top)
        self.generic_visit(node)

    def visit_ImportFrom(self, node: ast.ImportFrom):
        module = node.module or ""
        
        # Handle relative imports (e.g., from ..utils import helper)
        if node.level > 0:
            module = "." * node.level + module
            
        for alias in node.names:
            local_name = alias.asname or alias.name
            
            if module and not module.endswith("."):
                full_source = f"{module}.{alias.name}"
            else:
                full_source = f"{module}{alias.name}"
                
            self.imports[local_name] = full_source
            
        self.generic_visit(node)

def resolve_module_to_file(module_path: str, current_file: Path, repo_root: Path) -> Optional[Path]:
    """
    Attempts to map a module string (e.g., 'myapp.utils') to a physical local file.
    Returns None if it is a standard library or third-party package (not in repo).
    """
    # 1. Handle explicit relative imports (starts with '.')
    if module_path.startswith("."):
        level = len(module_path) - len(module_path.lstrip("."))
        mod_part = module_path.lstrip(".")
        
        base_dir = current_file.parent
        for _ in range(level - 1):
            base_dir = base_dir.parent
            
        parts = mod_part.split(".") if mod_part else []
    else:
        # 2. Handle absolute imports rooted in the repository
        base_dir = repo_root
        parts = module_path.split(".")
        
    if not parts:
        return None

    # Try mapping to a direct .py file (e.g., myapp/utils/math.py)
    # We slice off the last part iteratively to handle cases where the import 
    # includes the function/class name (e.g., from myapp.utils.math import calculate)
    for i in range(len(parts), 0, -1):
        test_path = base_dir.joinpath(*parts[:i])
        
        py_file = test_path.with_suffix(".py")
        if py_file.is_file():
            return py_file
            
        init_file = test_path / "__init__.py"
        if init_file.is_file():
            return init_file

    return None

def extract_file_imports(file_path: Path, repo_root: Path) -> Dict[str, Path]:
    """Returns a dictionary mapping a local alias to its confirmed local file path."""
    try:
        source = file_path.read_text(encoding="utf-8")
        tree = ast.parse(source, filename=str(file_path))
    except Exception:
        return {}

    visitor = ImportVisitor()
    visitor.visit(tree)
    
    resolved_imports = {}
    for local_alias, module_str in visitor.imports.items():
        resolved_path = resolve_module_to_file(module_str, file_path, repo_root)
        if resolved_path:
            resolved_imports[local_alias] = resolved_path
            
    return resolved_imports

# ==========================================
# Day 3 Execution & Testing
# ==========================================
if __name__ == "__main__":
    from ingester import RepositoryIngester
    
    TARGET_REPO = "https://github.com/pallets/flask.git"
    ingester = RepositoryIngester(TARGET_REPO)
    
    if ingester.clone():
        py_files = ingester.get_python_files()
        
        print("\nResolving local imports for AST linkage...")
        
        # Let's test on just a couple of files to verify
        for pf in py_files[:5]:
            local_imports = extract_file_imports(pf, ingester.repo_path)
            
            if local_imports:
                rel_pf = pf.relative_to(ingester.repo_path)
                print(f"\nFile: {rel_pf}")
                for alias, source_file in local_imports.items():
                    rel_source = source_file.relative_to(ingester.repo_path)
                    print(f"  Alias '{alias}' -> {rel_source}")
                    
    ingester.cleanup()