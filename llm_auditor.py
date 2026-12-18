import logging
from typing import Dict, Any

class RiskAuditor:
    def __init__(self, model_name: str = "llama3.1:latest"):
        self.model_name = model_name

    MAX_NODES = 40

    def build_prompt(self, blast_radius_result: Dict[str, Any]) -> str:
        """Builds the audit prompt. Returns "" when nothing is impacted."""
        target = blast_radius_result.get("target")
        impacted = blast_radius_result.get("impacted_nodes", [])
        
        if not impacted:
            return ""
        impacted = impacted[: self.MAX_NODES]

        # Construct a lean prompt strictly bounded by the AST graph data
        prompt = (
            f"You are a strict Senior Software Engineer reviewing a refactor.\n"
            f"The target function `{target}` is being modified.\n"
            f"Our deterministic AST traversal confirms the following functions depend on it and are at risk of regression:\n\n"
        )
        
        for node in impacted:
            prompt += f"- {node['id']}\n  Signature: {node['signature'][:200]}\n"
            
        prompt += (
            "\nAnalyze the potential breaking changes. Output your response as a concise Markdown brief with:\n"
            "1. **Core Risks:** What breaks if the return type or behavior changes?\n"
            "2. **Cascading Updates:** Which of the listed signatures will need parameter updates if the target's signature changes?\n"
            "3. **Testing Strategy:** Edge cases to verify in the impacted functions.\n"
            "Do not hallucinate files or dependencies outside this exact list."
        )

        return prompt
