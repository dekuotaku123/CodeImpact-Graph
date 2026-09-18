import logging
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import Dict, Any, List
import uvicorn
import ollama
from typing import Optional

from ingester import RepositoryIngester
from ast_parser import parse_file_definitions
from import_resolver import extract_file_imports
from call_mapper import map_file_calls
from graph_engine import DependencyGraph
from llm_auditor import RiskAuditor

logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")

app = FastAPI(title="CodeImpact-Graph API")

from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="CodeImpact-Graph API")

# Add this CORS block so Vite can talk to FastAPI
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allows all origins for local development
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.state.graph_engine = None
app.state.active_ingester = None

class IngestRequest(BaseModel):
    repo_url: str

class AnalyzeRequest(BaseModel):

    target_node_id: str
    max_depth: int = 3
    model: str = "qwen3:4b"

class ChatRequest(BaseModel):
    query: str
    context_code: Optional[str] = None
    node_name: Optional[str] = None
    model: str = "qwen3:4b"

@app.post("/api/ingest")
async def ingest_repository(request: IngestRequest):
    if app.state.active_ingester:
        app.state.active_ingester.cleanup()
        
    ingester = RepositoryIngester(request.repo_url)
    if not ingester.clone():
        raise HTTPException(status_code=400, detail="Failed to clone repository.")
        
    app.state.active_ingester = ingester
    py_files = ingester.get_python_files()
    
    all_definitions = {}
    all_edges = []
    
    for pf in py_files:
        defs = parse_file_definitions(pf, ingester.repo_path)
        all_definitions.update(defs)
        
        imports = extract_file_imports(pf, ingester.repo_path)
        edges = map_file_calls(pf, imports, ingester.repo_path)
        all_edges.extend(edges)
        
    engine = DependencyGraph()
    engine.build_graph(all_definitions, all_edges)
    app.state.graph_engine = engine
    
    return {
        "status": "success",
        "message": "Graph built successfully.",
        "nodes": engine.graph.number_of_nodes(),
        "edges": engine.graph.number_of_edges()
    }

@app.get("/api/functions")
async def get_functions():
    """Returns a list of all parsed nodes (classes/functions/methods) for UI selection."""
    engine = app.state.graph_engine
    if not engine:
        raise HTTPException(status_code=400, detail="No repository ingested yet.")
    return {"functions": list(engine.graph.nodes)}

@app.get("/api/graph")
async def get_graph_data():
    engine = app.state.graph_engine
    if not engine:
        raise HTTPException(status_code=400, detail="No repository ingested yet.")
        
    nodes = [{"id": n, "data": d} for n, d in engine.graph.nodes(data=True)]
    edges = [{"source": u, "target": v} for u, v in engine.graph.edges()]
    
    return {"nodes": nodes, "edges": edges}

@app.post("/api/analyze")
async def analyze_impact(request: AnalyzeRequest):
    engine = app.state.graph_engine
    if not engine:
        raise HTTPException(status_code=400, detail="No repository ingested yet.")
        
    target = request.target_node_id.replace("\\", "/")
    result = engine.get_blast_radius(target, request.max_depth)
    
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
        
    return result

@app.post("/api/audit")
async def generate_audit(request: AnalyzeRequest):
    engine = app.state.graph_engine
    if not engine:
        raise HTTPException(status_code=400, detail="No repository ingested yet.")
        
    target = request.target_node_id.replace("\\", "/")
    blast_radius = engine.get_blast_radius(target, request.max_depth)
    
    if "error" in blast_radius:
        raise HTTPException(status_code=404, detail=blast_radius["error"])
        
    auditor = RiskAuditor(model_name=request.model)
    audit_markdown = auditor.generate_audit(blast_radius)
    
    return {
        "target": target,
        "blast_radius": blast_radius,
        "audit_report": audit_markdown
    }

@app.post("/api/chat")
async def chat_with_repo(request: ChatRequest):
    try:
        # Build the prompt. If they have a node selected, inject its code as context.
        if request.context_code and request.node_name:
            system_prompt = f"You are a senior AI developer. The user is currently inspecting the following function '{request.node_name}':\n\n```python\n{request.context_code}\n```\n\nAnswer their question based on this code and general programming knowledge."
        else:
            system_prompt = "You are a senior AI developer analyzing a codebase. Answer the user's question clearly and concisely."

        response = ollama.chat(
            model=request.model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": request.query}
            ],
            options={
                "num_ctx": 4096,
                "temperature": 0.2, # Slightly higher temperature for conversational chat
            }
        )
        return {"reply": response["message"]["content"]}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    uvicorn.run("api:app", host="0.0.0.0", port=8000, reload=True)