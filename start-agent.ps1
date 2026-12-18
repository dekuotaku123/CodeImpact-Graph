# Starts the CodeImpact LLM agent: lends your local Ollama to the hosted site.
# Reads AGENT_TOKEN and SERVER_URL from .secrets.env (never committed).
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
Get-Content .secrets.env | Where-Object { $_ -match '^\s*([A-Z_]+)=(.*)$' } | ForEach-Object {
    [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2].Trim(), "Process")
}
if (-not $env:SERVER_URL) { throw "Set SERVER_URL in .secrets.env (e.g. wss://codeimpact.onrender.com)" }
& .\venv\Scripts\python.exe agent.py --server $env:SERVER_URL
