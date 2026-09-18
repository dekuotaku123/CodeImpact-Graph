import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import GraphHUD from './GraphHUD';
import CodeViewer from './CodeViewer';

function App() {
  // Ingestion & Graph State
  const [repoUrl, setRepoUrl] = useState('https://github.com/pallets/itsdangerous.git');
  const [status, setStatus] = useState('');
  const [graphData, setGraphData] = useState({ nodes: [], edges: [] });
  const [loading, setLoading] = useState(false);
  
  // Selection & Search State
  const [selectedNode, setSelectedNode] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  // LLM Audit State
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditReport, setAuditReport] = useState('');
  const [auditError, setAuditError] = useState('');

  // LLM Chat State
  const [chatQuery, setChatQuery] = useState('');
  const [chatResponse, setChatResponse] = useState('');
  const [chatLoading, setChatLoading] = useState(false);

  const handleIngest = async () => {
    setLoading(true);
    setStatus('Cloning and mapping AST...');
    setGraphData({ nodes: [], edges: [] });
    setSelectedNode(null);
    setAuditReport('');
    setSearchQuery('');
    setChatResponse('');
    setChatQuery('');
    
    try {
      const res = await fetch('http://127.0.0.1:8000/api/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repo_url: repoUrl })
      });
      
      if (!res.ok) throw new Error('Ingestion failed');
      
      setStatus('Fetching graph topology...');
      const graphRes = await fetch('http://127.0.0.1:8000/api/graph');
      const data = await graphRes.json();
      
      setGraphData(data);
      setStatus(`Success! Loaded ${data.nodes.length} nodes and ${data.edges.length} edges.`);
    } catch (err) {
      setStatus(`Error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleAudit = async (nodeId) => {
    setAuditLoading(true);
    setAuditReport('');
    setAuditError('');

    try {
      const res = await fetch('http://127.0.0.1:8000/api/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target_node_id: nodeId,
          max_depth: 3,
          model: 'qwen3:4b'
        })
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || 'Audit failed');
      }

      const data = await res.json();
      setAuditReport(data.audit_report);
    } catch (err) {
      setAuditError(`Error generating audit: ${err.message}`);
    } finally {
      setAuditLoading(false);
    }
  };

  const handleChat = async () => {
    if (!chatQuery.trim()) return;
    setChatLoading(true);
    setChatResponse('');

    try {
      const res = await fetch('http://127.0.0.1:8000/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: chatQuery,
          // Pass the selected node's code so the AI knows what you are looking at
          context_code: selectedNode?.data?.source || null, 
          node_name: selectedNode?.data?.name || null,
          model: 'qwen3:4b'
        })
      });

      if (!res.ok) throw new Error('Chat failed to connect.');

      const data = await res.json();
      setChatResponse(data.reply);
    } catch (err) {
      setChatResponse(`Error: ${err.message}`);
    } finally {
      setChatLoading(false);
    }
  };

  const downloadMarkdown = () => {
    if (!auditReport || !selectedNode) return;
    
    const fileContent = `# Risk Audit: ${selectedNode.data.name}\n\n${auditReport}`;
    const blob = new Blob([fileContent], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    
    const safeName = selectedNode.data.name.replace(/[^a-zA-Z0-9]/g, '_');
    link.href = url;
    link.download = `audit_${safeName}.md`;
    
    document.body.appendChild(link);
    link.click();
    
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-200 p-6 flex flex-col gap-6 font-sans">
      <header className="border-b border-slate-700 pb-4">
        <h1 className="text-3xl font-bold text-blue-400 tracking-tight">CodeImpact-Graph</h1>
        <p className="text-sm text-slate-400 mt-1">Deterministic AST Traversal & AI Impact Auditor</p>
      </header>

      <main className="flex-1 grid grid-cols-1 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        
        {/* Left Column: Ingestion, Search & Interactive Code Viewer */}
        <div className="bg-slate-800 rounded-xl border border-slate-700 p-4 flex flex-col gap-6 xl:col-span-1">
          <div>
            <h2 className="text-lg font-semibold text-slate-300 mb-3">1. Ingestion</h2>
            <div className="flex flex-col gap-2">
              <input 
                type="text" 
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                className="px-3 py-2 bg-slate-900 border border-slate-600 rounded text-sm focus:outline-none focus:border-blue-500"
              />
              <button 
                onClick={handleIngest}
                disabled={loading || auditLoading}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-700 rounded font-medium transition-colors text-sm cursor-pointer"
              >
                {loading ? 'Processing...' : 'Ingest Repository'}
              </button>
              {status && <p className="text-xs text-slate-400 mt-1">{status}</p>}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-700">
            <h2 className="text-sm font-semibold text-slate-300 mb-2">Find Node</h2>
            <input 
              type="text" 
              placeholder="e.g. sign_payload..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full px-3 py-2 bg-slate-900 border border-slate-600 rounded text-sm focus:outline-none focus:border-emerald-500 transition-colors placeholder:text-slate-600"
            />
          </div>

          <div className="flex-1 flex flex-col overflow-hidden">
            <h2 className="text-lg font-semibold text-slate-300 mb-3">2. Node Inspector</h2>
            <CodeViewer selectedNode={selectedNode} />
            
            {selectedNode && selectedNode.data?.source && (
              <button 
                disabled={auditLoading}
                className="mt-4 px-4 py-3 bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-800 rounded font-semibold transition-colors text-sm shadow-lg flex items-center justify-center cursor-pointer"
                onClick={() => handleAudit(selectedNode.id)}
              >
                {auditLoading ? (
                  <span className="animate-pulse">Analyzing Deterministic Blast Radius...</span>
                ) : (
                  <span>Run AI Risk Audit on {selectedNode.data.name}</span>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Right Column: React Flow HUD */}
        <div className="bg-slate-800 rounded-xl border border-slate-700 p-4 lg:col-span-2 xl:col-span-3 flex flex-col gap-4">
          <h2 className="text-lg font-semibold text-slate-300">3. Dependency Graph</h2>
          <GraphHUD 
            rawNodes={graphData.nodes} 
            rawEdges={graphData.edges} 
            onNodeSelect={setSelectedNode} 
            searchQuery={searchQuery}
          />
        </div>

        {/* Bottom Span: LLM Audit Output */}
        <div className="bg-slate-800 rounded-xl border border-slate-700 p-4 lg:col-span-3 xl:col-span-4 flex flex-col gap-4">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-semibold text-slate-300">4. AI Risk Audit (qwen3:4b)</h2>
            {auditReport && !auditLoading && !auditError && (
              <button 
                onClick={downloadMarkdown}
                className="px-3 py-1 bg-slate-700 hover:bg-slate-600 border border-slate-600 rounded text-sm text-slate-200 transition-colors shadow cursor-pointer"
              >
                ↓ Download .md
              </button>
            )}
          </div>
          <div className="p-6 border border-slate-600 bg-slate-900 rounded-lg min-h-[250px] shadow-inner overflow-auto">
            {auditLoading && (
              <div className="text-emerald-400 font-mono text-sm animate-pulse flex flex-col gap-2">
                <p>&gt; Initializing deterministic blast radius...</p>
                <p>&gt; Calculating depth ≤ 3 dependencies...</p>
                <p>&gt; Passing context to local qwen3:4b model...</p>
              </div>
            )}
            
            {auditError && (
              <p className="text-red-400 font-mono text-sm">{auditError}</p>
            )}
            
            {!auditLoading && !auditError && auditReport && (
              <div className="prose prose-invert prose-emerald max-w-none prose-sm font-sans">
                <ReactMarkdown>{auditReport}</ReactMarkdown>
              </div>
            )}

            {!auditLoading && !auditError && !auditReport && (
              <div className="text-slate-500 text-sm h-full flex items-center justify-center">
                Select a local node and click "Run AI Risk Audit" to generate an assessment.
              </div>
            )}
          </div>
        </div>

        {/* Bottom Span 2: AI Chat / Q&A Panel */}
        <div className="bg-slate-800 rounded-xl border border-slate-700 p-4 lg:col-span-3 xl:col-span-4 flex flex-col gap-4 mb-10">
          <h2 className="text-lg font-semibold text-slate-300">5. Ask Qwen About the Code</h2>
          
          <div className="flex gap-3">
            <input 
              type="text" 
              placeholder={selectedNode ? `Ask a question about ${selectedNode.data.name}...` : "Ask a general question about the repository..."}
              value={chatQuery}
              onChange={(e) => setChatQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleChat()}
              className="flex-1 px-4 py-3 bg-slate-900 border border-slate-600 rounded-lg text-sm focus:outline-none focus:border-blue-500 transition-colors"
            />
            <button 
              onClick={handleChat}
              disabled={chatLoading || !chatQuery.trim()}
              className="px-6 py-3 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-700 rounded-lg font-medium transition-colors cursor-pointer shadow-lg"
            >
              {chatLoading ? 'Thinking...' : 'Ask AI'}
            </button>
          </div>

          <div className="p-6 border border-slate-600 bg-slate-900 rounded-lg min-h-[150px] shadow-inner overflow-auto">
            {chatLoading && (
              <div className="text-blue-400 font-mono text-sm animate-pulse">
                &gt; Analyzing query and context...
              </div>
            )}
            
            {!chatLoading && chatResponse && (
              <div className="prose prose-invert prose-blue max-w-none prose-sm font-sans">
                <ReactMarkdown>{chatResponse}</ReactMarkdown>
              </div>
            )}

            {!chatLoading && !chatResponse && (
              <div className="text-slate-500 text-sm h-full flex items-center justify-center">
                Your conversation with the AI will appear here. It automatically reads your currently selected node!
              </div>
            )}
          </div>
        </div>

      </main>
    </div>
  );
}

export default App;