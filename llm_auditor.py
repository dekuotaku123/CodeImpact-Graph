from typing import Any, Dict


class RiskAuditor:
    """Builds the blast-radius audit prompt from deterministic graph data."""

    MAX_NODES = 40

    def build_prompt(self, blast_radius_result: Dict[str, Any], context_text: str = "") -> str:
        """Returns "" when nothing is impacted.

        ``context_text`` holds the source of the target and of the nearest callers,
        packed by ``retrieval.audit_context`` to fit the model's context window.
        """
        target = blast_radius_result.get("target")
        impacted = blast_radius_result.get("impacted_nodes", [])
        if not impacted:
            return ""
        impacted = impacted[: self.MAX_NODES]

        prompt = (
            "You are a strict Senior Software Engineer reviewing a refactor.\n"
            f"The target `{target}` is being modified.\n"
            "Our deterministic AST traversal confirms these definitions depend on it (callers up to depth 3):\n\n"
        )
        for node in impacted:
            prompt += f"- `{node['id']}` — {node['signature'][:160]}\n"

        if context_text:
            prompt += (
                "\nSOURCE CODE (the target, then the nearest callers, as far as fits):\n"
                f"{context_text}\n"
            )

        prompt += (
            "\nAnalyze the potential breaking changes. Output a concise Markdown brief with:\n"
            "1. **Core Risks:** What breaks in the callers above if the target's return value or behavior changes? "
            "Point at the exact lines in the caller source that depend on it.\n"
            "2. **Cascading Updates:** Which callers need parameter or handling updates if the signature changes?\n"
            "3. **Testing Strategy:** Edge cases to verify in the impacted callers.\n"
            "Cite callers by their id in backticks. Do not invent files or dependencies outside this exact list."
        )
        return prompt
