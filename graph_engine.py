import networkx as nx
import logging
from collections import deque
from typing import Any, Dict, List, Optional, Tuple

# Configure logging
logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")

class DependencyGraph:
    def __init__(self):
        # Directed graph: Caller -> Callee (A calls B)
        self.graph = nx.DiGraph()

    def build_graph(self, definitions: Dict[str, Any], edges: List[Tuple[str, str]],
                    bases: Optional[Dict[str, List[str]]] = None):
        """Populates the graph with AST definitions and call edges.

        ``bases`` maps class ids to their base class ids; it lets a call such as
        ``self.save()`` in ``Child`` reach ``Base.save`` when Child doesn't define it.
        """
        bases = bases or {}
        # Add nodes with their AST metadata
        for node_id, data in definitions.items():
            self.graph.add_node(node_id, **data)

        # Add edges (caller -> callee)
        for caller, callee in edges:
            if callee not in definitions:
                callee = self._resolve_inherited(callee, definitions, bases)
            # Ensure nodes exist (some callees might be external libraries or unparsed)
            if not self.graph.has_node(caller):
                self.graph.add_node(caller, type="unknown", name=caller.split("::")[-1])
            if not self.graph.has_node(callee):
                self.graph.add_node(callee, type="unknown", name=callee.split("::")[-1])

            self.graph.add_edge(caller, callee)

    @staticmethod
    def _resolve_inherited(callee: str, definitions: Dict[str, Any], bases: Dict[str, List[str]]) -> str:
        """`file::Cls.attr` -> the first `Base.attr` found walking Cls's bases (breadth-first)."""
        file_path, sep, qual = callee.partition("::")
        if not sep or "." not in qual:
            return callee
        cls_qual, attr = qual.rsplit(".", 1)
        is_super = cls_qual.endswith(".<super>")
        if is_super:
            # super().attr: start at the bases, never the class itself
            cls_qual = cls_qual[: -len(".<super>")]
            unresolved = f"{file_path}::{attr}"
        else:
            unresolved = callee
        queue = deque(bases.get(f"{file_path}::{cls_qual}", []))
        seen = set()
        while queue:
            base_id = queue.popleft()
            if base_id in seen:
                continue
            seen.add(base_id)
            candidate = f"{base_id}.{attr}"
            if candidate in definitions:
                return candidate
            queue.extend(bases.get(base_id, []))
        return unresolved

    def get_blast_radius(self, target_node_id: str, max_depth: int = 3) -> Dict[str, Any]:
        """
        Calculates the reverse blast radius (who is impacted by a change to target).
        Traverses the graph backwards (predecessors) up to max_depth.
        """
        if not self.graph.has_node(target_node_id):
            return {"error": f"Node '{target_node_id}' not found in graph."}

        impacted_nodes = set()
        # Queue stores tuples of (node_id, current_depth)
        queue = deque([(target_node_id, 0)])
        visited = {target_node_id}
        
        while queue:
            current_node, depth = queue.popleft()
            
            if depth > 0:
                impacted_nodes.add(current_node)
                
            if depth < max_depth:
                # Look at who calls the current_node (reverse traversal)
                for predecessor in self.graph.predecessors(current_node):
                    if predecessor not in visited:
                        visited.add(predecessor)
                        queue.append((predecessor, depth + 1))

        # Package the lean payload for the upcoming Ollama AI Layer
        impact_payload = []
        for node_id in impacted_nodes:
            node_data = self.graph.nodes[node_id]
            
            # Skip external/unknown nodes to protect the 4096 context window
            if node_data.get("type") != "unknown":
                source_code = node_data.get("source", "")
                signature = source_code.split("\n")[0] if source_code else ""
                
                impact_payload.append({
                    "id": node_id,
                    "type": node_data.get("type"),
                    "file": node_data.get("file"),
                    "signature": signature,
                    # We send the exact source block to the LLM later
                    "source_body": source_code 
                })

        return {
            "target": target_node_id,
            "total_impacted": len(impact_payload),
            "max_depth_evaluated": max_depth,
            "impacted_nodes": impact_payload
        }

# ==========================================
# Day 5 Execution & Testing
# ==========================================
if __name__ == "__main__":
    from ingester import RepositoryIngester
    from ast_parser import parse_file_definitions
    from import_resolver import extract_file_imports
    from call_mapper import map_file_calls
    
    TARGET_REPO = "https://github.com/pallets/flask.git"
    ingester = RepositoryIngester(TARGET_REPO)
    
    if ingester.clone():
        py_files = ingester.get_python_files()
        
        all_definitions = {}
        all_edges = []
        
        logging.info("Running complete Pipeline (Days 1-4)...")
        for pf in py_files:
            defs = parse_file_definitions(pf, ingester.repo_path)
            all_definitions.update(defs)
            
            imports = extract_file_imports(pf, ingester.repo_path)
            
            edges = map_file_calls(pf, imports, ingester.repo_path)
            all_edges.extend(edges)
            
        logging.info("Pipeline complete. Initializing Graph Engine...")
        
        engine = DependencyGraph()
        engine.build_graph(all_definitions, all_edges)
        
        logging.info(f"Graph created with {engine.graph.number_of_nodes()} nodes and {engine.graph.number_of_edges()} edges.")
        
        # Dynamically find the Flask.run node to bypass Windows/macOS path differences
        test_target = next((node for node in engine.graph.nodes if node.endswith("app.py::Flask.run")), None)
        
        if not test_target:
            logging.error("Could not find the target node in the graph.")
        else:
            logging.info(f"\nSimulating breaking change in: {test_target}")
            blast_radius = engine.get_blast_radius(test_target, max_depth=3)
            
            if "error" in blast_radius:
                print(blast_radius["error"])
            else:
                print(f"Total internal components impacted: {blast_radius['total_impacted']}")
                for impact in blast_radius["impacted_nodes"]:
                    print(f" ⚠️  [Depth <= 3] {impact['id']} \n    Signature: {impact['signature']}...")
                
    ingester.cleanup()