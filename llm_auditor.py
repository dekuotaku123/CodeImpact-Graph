import ollama
import logging
from typing import Dict, Any

class RiskAuditor:
    def __init__(self, model_name: str = "llama3.1:latest"):
        self.model_name = model_name

    def generate_audit(self, blast_radius_result: Dict[str, Any]) -> str:
        target = blast_radius_result.get("target")
        impacted = blast_radius_result.get("impacted_nodes", [])
        
        if not impacted:
            return "No internal dependencies impacted. Safe to refactor without breaking local API."

        # Construct a lean prompt strictly bounded by the AST graph data
        prompt = (
            f"You are a strict Senior Software Engineer reviewing a refactor.\n"
            f"The target function `{target}` is being modified.\n"
            f"Our deterministic AST traversal confirms the following functions depend on it and are at risk of regression:\n\n"
        )
        
        for node in impacted:
            prompt += f"- {node['id']}\n  Signature: {node['signature']}\n"
            
        prompt += (
            "\nAnalyze the potential breaking changes. Output your response as a concise Markdown brief with:\n"
            "1. **Core Risks:** What breaks if the return type or behavior changes?\n"
            "2. **Cascading Updates:** Which of the listed signatures will need parameter updates if the target's signature changes?\n"
            "3. **Testing Strategy:** Edge cases to verify in the impacted functions.\n"
            "Do not hallucinate files or dependencies outside this exact list."
        )

        try:
            logging.info(f"Generating LLM audit using {self.model_name}...")
            response = ollama.chat(
                model=self.model_name,
                messages=[{"role": "user", "content": prompt}],
                options={
                    "num_ctx": 4096,     # Restored back to 4K for larger blast radiuses
                    "temperature": 0.1,
                }
            )
            return response['message']['content']
        except Exception as e:
            logging.error(f"Ollama generation failed: {e}")
            return f"Error: Could not generate audit. Is Ollama running with the `{self.model_name}` model installed?"