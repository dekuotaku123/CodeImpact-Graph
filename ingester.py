import os
import tempfile
import logging
from pathlib import Path
import shutil
import subprocess
from typing import List

# Hard limits so a hostile or huge repo can't exhaust the server.
CLONE_TIMEOUT_S = 90
MAX_CHECKOUT_MB = 300
MAX_PY_FILES = 1500
MAX_PY_FILE_BYTES = 512 * 1024


class IngestError(Exception):
    pass


def is_test_file(filename: str) -> bool:
    """pytest/unittest naming only, so files like latest.py or contest.py are kept."""
    name = filename.lower()
    return (name.startswith("test_") or name.endswith("_test.py")
            or name in {"test.py", "tests.py", "conftest.py"})

# Configure basic logging for visibility
logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")

class RepositoryIngester:
    def __init__(self, repo_url: str):
        self.repo_url = repo_url
        self.temp_dir = tempfile.TemporaryDirectory()
        self.repo_path = Path(self.temp_dir.name)
        
        # Directories and files to exclude from AST analysis
        self.ignore_dirs = {
            ".git", ".github", "__pycache__", "venv", ".venv", 
            "env", ".env", "node_modules", "tests", "test", "docs"
        }
        self.ignore_prefixes = (".",)

    def clone(self) -> bool:
        """Shallow-clones the repository with a timeout. Raises IngestError on failure."""
        logging.info(f"Cloning {self.repo_url} into {self.repo_path}...")
        env = {
            **os.environ,
            "GIT_TERMINAL_PROMPT": "0",     # never hang asking for credentials
            "GIT_LFS_SKIP_SMUDGE": "1",     # don't download LFS blobs
            "GIT_CONFIG_NOSYSTEM": "1",
        }
        cmd = [
            "git",
            "-c", "protocol.file.allow=never",
            "-c", "core.symlinks=false",      # symlinks become plain files: no escaping the repo
            "clone", "--depth", "1", "--single-branch", "--no-tags", "--quiet",
            "--", self.repo_url, str(self.repo_path),
        ]
        try:
            subprocess.run(cmd, env=env, check=True, timeout=CLONE_TIMEOUT_S,
                           stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        except subprocess.TimeoutExpired:
            raise IngestError("Cloning took too long. The repository may be too large.")
        except subprocess.CalledProcessError:
            raise IngestError("Could not clone the repository. Is it public and spelled correctly?")

        size_mb = sum(f.stat().st_size for f in self.repo_path.rglob("*") if f.is_file() and not f.is_symlink()) / 1e6
        if size_mb > MAX_CHECKOUT_MB:
            raise IngestError(f"Repository is too large ({size_mb:.0f} MB, limit {MAX_CHECKOUT_MB} MB).")
        logging.info("Clone successful.")
        return True

    def get_python_files(self) -> List[Path]:
        """Walks the repo and yields paths to valid Python files."""
        valid_files = []
        
        for root, dirs, files in os.walk(self.repo_path):
            # Mutate dirs in-place to prevent os.walk from entering ignored directories
            dirs[:] = [
                d for d in dirs 
                if d not in self.ignore_dirs and not d.startswith(self.ignore_prefixes)
            ]
            
            for file in files:
                if file.endswith(".py") and not file.startswith(self.ignore_prefixes):
                    # Exclude test files specifically
                    if not is_test_file(file):
                        path = Path(root) / file
                        # Never follow links out of the checkout; skip huge generated files.
                        if path.is_symlink() or not path.resolve().is_relative_to(self.repo_path.resolve()):
                            continue
                        if path.stat().st_size > MAX_PY_FILE_BYTES:
                            continue
                        valid_files.append(path)
                        if len(valid_files) >= MAX_PY_FILES:
                            logging.warning("Python file limit reached; truncating analysis.")
                            return valid_files
                        
        return valid_files

    def cleanup(self):
        """Cleans up the temporary directory."""
        logging.info("Cleaning up temporary directory...")
        shutil.rmtree(self.repo_path, ignore_errors=True)
        try:
            self.temp_dir.cleanup()
        except Exception:
            pass

# ==========================================
# Day 1 Execution & Testing
# ==========================================
if __name__ == "__main__":
    # Test with a lightweight public repository, like Flask or a personal repo
    TARGET_REPO = "https://github.com/pallets/flask.git"
    
    ingester = RepositoryIngester(TARGET_REPO)
    
    if ingester.clone():
        py_files = ingester.get_python_files()
        
        print(f"\nFound {len(py_files)} valid Python files for AST parsing:")
        for pf in py_files[:10]:  # Print first 10 to verify
            # Print relative paths for cleaner output
            print(f" - {pf.relative_to(ingester.repo_path)}")
            
        if len(py_files) > 10:
            print(f" ... and {len(py_files) - 10} more.")
            
    # Clean up the temp directory when done
    ingester.cleanup()