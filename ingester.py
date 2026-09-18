import os
import tempfile
import logging
from pathlib import Path
from typing import List, Generator
from git import Repo, exc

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
        """Clones the repository into the temporary directory."""
        logging.info(f"Cloning {self.repo_url} into {self.repo_path}...")
        try:
            Repo.clone_from(self.repo_url, self.repo_path, depth=1) # Shallow clone for speed
            logging.info("Clone successful.")
            return True
        except exc.GitCommandError as e:
            logging.error(f"Failed to clone repository: {e}")
            return False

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
                    if "test" not in file.lower():
                        valid_files.append(Path(root) / file)
                        
        return valid_files

    def cleanup(self):
        """Cleans up the temporary directory."""
        logging.info("Cleaning up temporary directory...")
        self.temp_dir.cleanup()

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