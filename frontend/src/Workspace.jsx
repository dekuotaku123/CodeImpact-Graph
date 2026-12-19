import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import Sidebar from './Sidebar';
import ForceGraph from './ForceGraph';

const ForceGraph3DView = lazy(() => import('./ForceGraph3DView'));
import CodeViewer from './CodeViewer';
import ChatPanel from './ChatPanel';
import { NODE_STYLES, buildModel, buildTree, repoNameFromUrl } from './graphModel';
import { apiFetch } from './api';
import AiBadge from './AiBadge';


function Workspace({ initialUrl, onHome, ai, onAiChanged }) {
  const [repoUrl, setRepoUrl] = useState(initialUrl);
  const [repoName, setRepoName] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [graphData, setGraphData] = useState({ nodes: [], edges: [] });
  const [graphId, setGraphId] = useState(null);

  const [selectedId, setSelectedId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showUnresolved, setShowUnresolved] = useState(false);
  const [showCalls, setShowCalls] = useState(true);
  const [viewMode, setViewMode] = useState(() => localStorage.getItem('codeimpact.view') || '3d');
  const [autoRotate, setAutoRotate] = useState(true);
  useEffect(() => localStorage.setItem('codeimpact.view', viewMode), [viewMode]);

  const [chatOpen, setChatOpen] = useState(true);
  const [rightTab, setRightTab] = useState('chat');
  const [messages, setMessages] = useState([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [audit, setAudit] = useState({ report: '', error: '', target: '', sources: [] });
  const [auditLoading, setAuditLoading] = useState(false);
  const [review, setReview] = useState({ report: '', error: '', changed: [], sources: [] });
  const [reviewLoading, setReviewLoading] = useState(false);
  // Node ids retrieved for the latest answer; they glow in the graph.
  const [highlightIds, setHighlightIds] = useState(() => new Set());
  const highlight = (ids) => setHighlightIds(new Set(ids || []));

  const model = useMemo(
    () => buildModel(graphData.nodes, graphData.edges, repoName || 'repo'),
    [graphData, repoName],
  );
  const tree = useMemo(() => (graphData.nodes.length ? buildTree(model) : null), [model, graphData]);
  const nodeById = useMemo(() => new Map(model.nodes.map((n) => [n.id, n])), [model]);
  const selectedNode = selectedId ? nodeById.get(selectedId) : null;
  const focusNode = (id) => { if (nodeById.has(id)) setSelectedId(id); };

  const stats = useMemo(() => ({
    files: model.nodes.filter((n) => n.kind === 'file').length,
    defs: model.nodes.filter((n) => ['class', 'function', 'method'].includes(n.kind)).length,
    calls: model.links.filter((l) => l.type === 'calls').length,
  }), [model]);

  // Bumped on every (re-)analysis so replies for a previous repo are dropped.
  const genRef = useRef(0);

  const handleIngest = async (url = repoUrl) => {
    const gen = ++genRef.current;
    setLoading(true);
    setRepoName(repoNameFromUrl(url));
    setStatus('Cloning & parsing AST…');
    setGraphData({ nodes: [], edges: [] });
    setGraphId(null);
    setSelectedId(null);
    setSearchQuery('');
    setMessages([]);
    setAudit({ report: '', error: '', target: '', sources: [] });
    setReview({ report: '', error: '', changed: [], sources: [] });
    setHighlightIds(new Set());

    try {
      const data = await apiFetch('/api/ingest', { method: 'POST', body: { repo_url: url } });
      if (gen !== genRef.current) return;
      setGraphId(data.graph_id);
      setGraphData({ nodes: data.nodes, edges: data.edges });
      setStatus(`${data.nodes.length} nodes · ${data.edges.length} edges`);
    } catch (err) {
      if (gen === genRef.current) setStatus(`Error: ${err.message}`);
    } finally {
      if (gen === genRef.current) setLoading(false);
    }
  };

  // Kick off analysis for the URL chosen on the homepage (once, even in StrictMode).
  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current || !initialUrl) return;
    startedRef.current = true;
    handleIngest(initialUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAudit = async () => {
    if (!selectedNode || !graphId) return;
    setChatOpen(true);
    setRightTab('audit');
    setAuditLoading(true);
    setAudit({ report: '', error: '', target: selectedNode.name, sources: [] });
    const gen = genRef.current;

    try {
      const data = await apiFetch('/api/audit', {
        method: 'POST',
        body: { graph_id: graphId, target_node_id: selectedNode.id },
      });
      if (gen !== genRef.current) return;
      setAudit({ report: data.audit_report, error: '', target: selectedNode.name, sources: data.sources || [] });
      highlight((data.sources || []).map((s) => s.id));
    } catch (err) {
      if (gen !== genRef.current) return;
      setAudit({ report: '', error: err.message, target: selectedNode.name, sources: [] });
      onAiChanged();
    } finally {
      setAuditLoading(false);
    }
  };

  const handleChat = async (query) => {
    const node = selectedNode?.data?.source ? selectedNode : null;
    setMessages((m) => [...m, { role: 'user', content: query, node: node?.name }]);
    setChatLoading(true);
    const gen = genRef.current;

    try {
      const data = await apiFetch('/api/chat', {
        method: 'POST',
        body: { query, graph_id: graphId, node_id: node?.id || null },
      });
      if (gen !== genRef.current) return;
      setMessages((m) => [...m, { role: 'assistant', content: data.reply, sources: data.sources || [] }]);
      highlight((data.sources || []).map((s) => s.id));
    } catch (err) {
      if (gen !== genRef.current) return;
      setMessages((m) => [...m, { role: 'assistant', content: `⚠️ ${err.message}`, error: true }]);
      onAiChanged();
    } finally {
      setChatLoading(false);
    }
  };

  const handleReview = async (diff) => {
    if (!graphId) return;
    setChatOpen(true);
    setRightTab('review');
    setReviewLoading(true);
    setReview({ report: '', error: '', changed: [], sources: [] });
    const gen = genRef.current;
    try {
      const data = await apiFetch('/api/review', { method: 'POST', body: { graph_id: graphId, diff } });
      if (gen !== genRef.current) return;
      setReview({ report: data.review, error: '', changed: data.changed || [], sources: data.sources || [], truncated: data.truncated });
      highlight([...(data.changed || []), ...(data.sources || [])].map((s) => s.id));
    } catch (err) {
      if (gen !== genRef.current) return;
      setReview({ report: '', error: err.message, changed: [], sources: [] });
      onAiChanged();
    } finally {
      setReviewLoading(false);
    }
  };

  const downloadAudit = () => {
    if (!audit.report) return;
    const blob = new Blob([`# Risk Audit: ${audit.target}\n\n${audit.report}`], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `audit_${audit.target.replace(/[^a-zA-Z0-9]/g, '_')}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="ci-frame">
    <div className="ci-shell flex flex-col text-gray-200">
      {/* Top bar */}
      <header className="app-header h-12 shrink-0 flex items-center gap-4 px-4 border-b border-[var(--line)]">
        <button
          onClick={onHome}
          title="Back to home"
          className="flex items-center gap-2 text-[15px] font-bold text-gray-100 w-64 shrink-0 cursor-pointer hover:opacity-80"
        >
          <span className="text-violet-400">&gt;_</span> CodeImpact
        </button>
        <form
          onSubmit={(e) => { e.preventDefault(); if (!loading) handleIngest(); }}
          className="flex-1 flex items-center gap-2 max-w-xl px-2 py-1 bg-[var(--bg)] border border-[var(--line)] rounded focus-within:border-violet-400/60"
        >
          <span className="text-violet-400 text-[12px]">$</span>
          <input
            value={repoUrl}
            onChange={(e) => setRepoUrl(e.target.value)}
            placeholder="https://github.com/owner/repo.git"
            className="flex-1 min-w-0 bg-transparent py-0.5 text-[12px] focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-3 py-0.5 text-violet-300 disabled:text-gray-500 text-[12px] font-semibold cursor-pointer whitespace-nowrap hover:text-violet-200"
          >
            {loading ? 'Analyzing…' : 'Re-analyze ↵'}
          </button>
        </form>
        <div className="ml-auto flex items-center gap-2 text-[11px]">
          {status && (
            <span className={`px-2.5 py-1 rounded border border-[var(--line)] ${status.startsWith('Error') ? 'text-red-400 border-red-400/30' : 'text-gray-400'}`}>
              {status}
            </span>
          )}
          <AiBadge ai={ai} />
          {!chatOpen && (
            <button
              onClick={() => setChatOpen(true)}
              className="px-2.5 py-1 rounded border border-[var(--line)] text-violet-300 hover:bg-white/5 cursor-pointer"
            >
              Ask AI
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 flex min-h-0">
        <Sidebar
          repoName={repoName}
          stats={stats}
          tree={tree}
          selectedId={selectedId}
          onSelect={setSelectedId}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          showUnresolved={showUnresolved}
          setShowUnresolved={setShowUnresolved}
          showCalls={showCalls}
          setShowCalls={setShowCalls}
        />

        <main className="flex-1 flex flex-col min-w-0">
          <div className="px-6 pt-5 pb-3 border-b border-[var(--line)] flex items-end gap-4">
            <div>
              <p className="text-[11px] text-gray-500">
                <button onClick={onHome} className="hover:text-violet-300 cursor-pointer">home</button>
                {' / '}
                <span className="text-gray-400">{repoName || '—'}</span>
              </p>
              <h1 className="mt-1 text-xl font-bold text-gray-100 tracking-tight whitespace-nowrap">Repository Architecture</h1>
            </div>
            {graphData.nodes.length > 0 && (
              <div className="ml-auto flex flex-wrap justify-end gap-x-4 gap-y-1 whitespace-nowrap text-[11px] text-gray-500">
                <span><span className="text-gray-200">{stats.files}</span> files</span>
                <span><span className="text-gray-200">{stats.defs}</span> definitions</span>
                <span><span className="text-gray-200">{stats.calls}</span> call edges</span>
              </div>
            )}
          </div>
          <div className="relative flex-1 min-h-0 graph-bg">
            {graphData.nodes.length ? (
              <>
                {viewMode === '3d' ? (
                  <Suspense fallback={<div className="absolute inset-0 flex items-center justify-center text-[12px] text-gray-500">Loading 3D engine…</div>}>
                    <ForceGraph3DView
                      model={model}
                      selectedId={selectedId}
                      onSelect={setSelectedId}
                      searchQuery={searchQuery}
                      highlightIds={highlightIds}
                      showUnresolved={showUnresolved}
                      showCalls={showCalls}
                      autoRotate={autoRotate}
                    />
                  </Suspense>
                ) : (
                  <ForceGraph
                    model={model}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    searchQuery={searchQuery}
                    highlightIds={highlightIds}
                    showUnresolved={showUnresolved}
                    showCalls={showCalls}
                  />
                )}
                <div className="absolute top-3 right-3 z-10 flex items-center gap-2 text-[11px]">
                  {viewMode === '3d' && (
                    <button
                      onClick={() => setAutoRotate(!autoRotate)}
                      title="Toggle auto-rotate"
                      className={`px-2.5 py-1.5 rounded border cursor-pointer bg-[var(--panel)] ${autoRotate ? 'border-violet-400/50 text-violet-300' : 'border-[var(--line)] text-gray-400 hover:text-gray-200'}`}
                    >
                      ⟳ Auto-rotate
                    </button>
                  )}
                  <div className="flex rounded border border-[var(--line)] bg-[var(--panel)] overflow-hidden">
                    {['2d', '3d'].map((m) => (
                      <button
                        key={m}
                        onClick={() => setViewMode(m)}
                        className={`px-3 py-1.5 uppercase cursor-pointer ${viewMode === m ? 'bg-violet-400 text-gray-950 font-semibold' : 'text-gray-400 hover:text-gray-200'}`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
                {highlightIds.size > 0 && (
                  <div className="absolute top-12 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 px-3 py-1.5 rounded-full border border-violet-400/40 bg-[var(--panel)] text-[11px] text-violet-200 shadow-lg">
                    <span className="w-1.5 h-1.5 rounded-full bg-violet-300 animate-pulse" />
                    {highlightIds.size} retrieved node{highlightIds.size === 1 ? '' : 's'} highlighted
                    <button onClick={() => highlight([])} className="ml-1 text-gray-400 hover:text-gray-100 cursor-pointer">clear ✕</button>
                  </div>
                )}
                {viewMode === '3d' && (
                  <p className="absolute top-3 left-4 right-[290px] z-10 truncate text-[11px] text-gray-600 pointer-events-none">
                    Drag to rotate · right-drag to pan · scroll to zoom · click a node to fly to it
                  </p>
                )}
              </>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center">
                {loading ? (
                  <div className="w-80 p-5 bg-[var(--panel)] border border-[var(--line)] rounded-lg text-[12px] space-y-2.5">
                    <div className="flex items-center gap-2 text-gray-200 font-semibold">
                      <span className="w-3 h-3 rounded-full border-2 border-violet-400 border-t-transparent animate-spin" />
                      Analyzing {repoName}
                    </div>
                    {['Cloning repository', 'Parsing Python AST', 'Resolving imports & calls', 'Building dependency graph'].map((s, i) => (
                      <p key={s} className="text-gray-500 animate-pulse" style={{ animationDelay: `${i * 0.25}s` }}>
                        <span className="text-violet-400">&gt;</span> {s}…
                      </p>
                    ))}
                  </div>
                ) : status.startsWith('Error') ? (
                  <div className="w-96 p-5 bg-[var(--panel)] border border-red-400/30 rounded-lg text-[12px]">
                    <p className="text-red-400 font-semibold">Analysis failed</p>
                    <p className="mt-2 text-gray-400">{status.replace(/^Error: /, '')}</p>
                    <div className="mt-4 flex gap-2">
                      <button onClick={() => handleIngest()} className="px-3 py-1.5 bg-violet-400 text-gray-950 font-semibold rounded cursor-pointer">Retry</button>
                      <button onClick={onHome} className="px-3 py-1.5 border border-[var(--line)] rounded text-gray-300 cursor-pointer">Back home</button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2 text-gray-600 text-[13px]">
                    <span className="text-3xl text-violet-400/40">◎</span>
                    {graphData.nodes.length === 0 && status ? 'No Python definitions found in this repository.' : 'Enter a Git URL above to analyze.'}
                  </div>
                )}
              </div>
            )}
            <CodeViewer
              node={selectedNode}
              onClose={() => setSelectedId(null)}
              onAudit={handleAudit}
              auditLoading={auditLoading}
              aiOnline={ai.online}
            />
            <div className="absolute left-4 bottom-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-gray-500">
              {Object.entries(NODE_STYLES)
                .filter(([k]) => k !== 'root')
                .map(([kind, s]) => (
                  <span key={kind} className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full" style={{ background: s.color }} />
                    {s.label}
                  </span>
                ))}
            </div>
          </div>
        </main>

        {chatOpen && (
          <ChatPanel
            repoName={repoName}
            selectedNode={selectedNode}
            messages={messages}
            chatLoading={chatLoading}
            onSend={handleChat}
            audit={audit}
            auditLoading={auditLoading}
            onDownloadAudit={downloadAudit}
            review={review}
            reviewLoading={reviewLoading}
            onReview={handleReview}
            knownIds={nodeById}
            onFocusNode={focusNode}
            onHighlight={highlight}
            hasGraph={Boolean(graphId)}
            tab={rightTab}
            setTab={setRightTab}
            onClose={() => setChatOpen(false)}
            ai={ai}
          />
        )}
      </div>
    </div>
    </div>
  );
}

export default Workspace;
