import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';

const SEV_STYLES = {
  CRITICAL: 'bg-red-500/15 text-red-300',
  HIGH: 'bg-orange-500/15 text-orange-300',
  MEDIUM: 'bg-yellow-500/15 text-yellow-200',
  LOW: 'bg-violet-400/15 text-violet-300',
  INFO: 'bg-sky-400/15 text-sky-300',
};

// Render "[HIGH]" style tags from the model as coloured badges.
function withBadges(children) {
  const walk = (node) => {
    if (typeof node === 'string') {
      const parts = node.split(/\[(CRITICAL|HIGH|MEDIUM|LOW|INFO)\]/g);
      return parts.map((p, i) =>
        i % 2 ? (
          <span key={i} className={`inline-block px-1.5 mr-1 rounded text-[10px] font-bold tracking-wide ${SEV_STYLES[p]}`}>{p}</span>
        ) : p,
      );
    }
    return node;
  };
  return Array.isArray(children) ? children.map(walk) : walk(children);
}

function Markdown({ text, knownIds, onFocusNode }) {
  return (
    <ReactMarkdown
      components={{
        p: ({ children }) => <p>{withBadges(children)}</p>,
        li: ({ children }) => <li>{withBadges(children)}</li>,
        // `pkg/mod.py::fn` citations become clickable when the node exists in the graph.
        code: ({ children, className }) => {
          const text = String(children ?? '');
          if (!className && knownIds?.has(text)) {
            return (
              <button onClick={() => onFocusNode(text)} className="font-mono text-left break-all text-violet-300 underline decoration-dotted underline-offset-2 cursor-pointer hover:text-violet-200">
                {text}
              </button>
            );
          }
          return <code className={className}>{children}</code>;
        },
      }}
    >
      {text}
    </ReactMarkdown>
  );
}

const REASON_STYLE = (reason = '') =>
  reason === 'selected' || reason === 'target' || reason === 'changed'
    ? 'border-violet-400/60 text-violet-200 bg-violet-400/10'
    : reason.includes('graph')
      ? 'border-violet-400/40 text-violet-200 bg-violet-400/10'
      : 'border-[var(--line)] text-gray-400';

function SourceChips({ title, sources, onFocusNode, onHighlight }) {
  if (!sources?.length) return null;
  return (
    <div className="mt-3 pt-3 border-t border-[var(--line)]">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[10.5px] uppercase tracking-wider text-gray-500">{title} ({sources.length})</span>
        {onHighlight && (
          <button onClick={() => onHighlight(sources.map((s) => s.id))} className="text-[10.5px] text-violet-300 hover:text-violet-200 cursor-pointer">
            ◎ show in graph
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {sources.map((s) => (
          <button
            key={s.id}
            onClick={() => onFocusNode(s.id)}
            title={`${s.id}${s.line_start ? ` · lines ${s.line_start}-${s.line_end}` : ''} · ${s.reason}${s.score ? ` · score ${s.score}` : ''}`}
            className={`max-w-full truncate px-2 py-0.5 rounded border text-[11px] font-mono cursor-pointer hover:brightness-125 ${REASON_STYLE(s.reason)}`}
          >
            {s.name || s.id.split('::').pop()}
          </button>
        ))}
      </div>
    </div>
  );
}

const EXAMPLE_DIFF = `--- a/path/to/module.py
+++ b/path/to/module.py
@@ -10,4 +10,4 @@ def some_function(arg):
-    return old_value
+    return new_value`;

export default function ChatPanel({
  repoName, selectedNode, messages, chatLoading, onSend,
  audit, auditLoading, onDownloadAudit, review, reviewLoading, onReview,
  tab, setTab, onClose, ai, knownIds, onFocusNode, onHighlight, hasGraph,
}) {
  const [draft, setDraft] = useState('');
  const [diff, setDiff] = useState('');
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, chatLoading, audit, auditLoading, review, reviewLoading, tab]);

  const send = () => {
    if (!draft.trim() || chatLoading || !ai.online) return;
    onSend(draft.trim());
    setDraft('');
  };

  const md = (text) => <Markdown text={text} knownIds={knownIds} onFocusNode={onFocusNode} />;
  const proseCls = 'prose prose-invert prose-sm max-w-none text-[12.5px] prose-code:text-violet-300 prose-strong:text-gray-100 prose-headings:text-gray-100 prose-h2:text-[13px] prose-h2:uppercase prose-h2:tracking-wider prose-h2:text-violet-300';

  return (
    <aside className="w-[400px] shrink-0 border-l border-[var(--line)] bg-[var(--panel)] flex flex-col min-h-0">
      <div className="h-12 px-4 flex items-center justify-between border-b border-[var(--line)]">
        <h2 className="text-[13px] font-semibold text-gray-100 truncate">
          Ask about {repoName ? repoName.split('/').pop() : 'the code'}
          <span className="ml-2 text-[10px] font-normal px-1.5 py-0.5 rounded border border-violet-400/30 text-violet-300">Graph-RAG</span>
        </h2>
        <button onClick={onClose} className="text-gray-500 hover:text-gray-200 cursor-pointer">✕</button>
      </div>

      <div className="grid grid-cols-3 border-b border-[var(--line)] text-[12px]">
        {[['chat', 'Chat'], ['audit', 'Risk Audit'], ['review', 'PR Review']].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`py-2 cursor-pointer border-b-2 transition-colors ${
              tab === key ? 'text-violet-300 border-violet-400' : 'text-gray-500 border-transparent hover:text-gray-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {!ai.online && (
        <div className="mx-4 mt-3 px-3 py-2 rounded border border-amber-400/30 bg-amber-400/5 text-[11.5px] text-amber-300 leading-relaxed">
          AI is offline right now. The owner runs the model on their own PC and switches it on from time to time.
          You can still explore the graph and source code.
        </div>
      )}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 min-h-0">
        {tab === 'chat' && (
          <>
            {messages.length === 0 && !chatLoading && (
              <div className="text-[12.5px] text-gray-500 leading-relaxed border border-dashed border-[var(--line)] rounded-lg p-4">
                Ask anything about this repository. Relevant definitions are retrieved from the AST graph:
                the selected node, what it calls and who calls it come first, then keyword matches.
                Every answer lists its sources, and you can light them up in the graph.
              </div>
            )}
            {messages.map((m, i) =>
              m.role === 'user' ? (
                <div key={i} className="flex justify-end">
                  <div className="max-w-[85%] bg-violet-400 text-gray-950 rounded-lg px-4 py-3 text-[12.5px] leading-relaxed">
                    {m.content}
                    {m.node && <div className="mt-1 text-[10.5px] opacity-70">focus: {m.node}</div>}
                  </div>
                </div>
              ) : (
                <div key={i} className="bg-[var(--bg)] border border-[var(--line)] rounded-lg px-4 py-3">
                  <div className={proseCls}>{md(m.content)}</div>
                  <SourceChips title="Retrieved" sources={m.sources} onFocusNode={onFocusNode} onHighlight={onHighlight} />
                </div>
              ),
            )}
            {chatLoading && (
              <div className="bg-[var(--bg)] border border-[var(--line)] rounded-lg px-4 py-3 text-[12.5px] text-violet-300 animate-pulse">
                Retrieving from the graph and thinking…
              </div>
            )}
          </>
        )}

        {tab === 'audit' && (
          <>
            {auditLoading && (
              <div className="text-violet-300 text-[12px] space-y-1 animate-pulse">
                <p>&gt; Computing deterministic blast radius…</p>
                <p>&gt; Packing caller source into the context window…</p>
                <p>&gt; Sending context to {ai.model || 'the AI'}…</p>
              </div>
            )}
            {!auditLoading && audit.error && <p className="text-red-400 text-[12px]">{audit.error}</p>}
            {!auditLoading && audit.report && (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-gray-500">Audit: {audit.target}</span>
                  <button
                    onClick={onDownloadAudit}
                    className="text-[11px] px-2 py-1 border border-[var(--line)] rounded hover:bg-white/5 cursor-pointer"
                  >
                    ↓ .md
                  </button>
                </div>
                <div className={proseCls}>{md(audit.report)}</div>
                <SourceChips title="Code sent to the model" sources={audit.sources} onFocusNode={onFocusNode} onHighlight={onHighlight} />
              </>
            )}
            {!auditLoading && !audit.report && !audit.error && (
              <div className="text-[12.5px] text-gray-500 leading-relaxed border border-dashed border-[var(--line)] rounded-lg p-4">
                Select a function or class and press <span className="text-violet-300">Run Risk Audit</span> in
                the inspector to see who breaks if it changes. The nearest callers' source is sent along.
              </div>
            )}
          </>
        )}

        {tab === 'review' && (
          <>
            <div className="space-y-2">
              <p className="text-[12px] text-gray-500 leading-relaxed">
                Paste a unified diff (<code className="text-violet-300">git diff</code>). Changed lines are mapped
                to definitions in the graph, and their callers are pulled in as context.
              </p>
              <textarea
                value={diff}
                onChange={(e) => setDiff(e.target.value)}
                maxLength={12000}
                spellCheck={false}
                placeholder={EXAMPLE_DIFF}
                className="w-full h-44 p-2.5 bg-[var(--bg)] border border-[var(--line)] rounded font-mono text-[11.5px] leading-relaxed placeholder:text-gray-700 focus:outline-none focus:border-violet-400/60 resize-y"
              />
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] text-gray-600">{diff.length.toLocaleString()} / 12,000</span>
                <button
                  onClick={() => onReview(diff)}
                  disabled={reviewLoading || diff.trim().length < 10 || !ai.online || !hasGraph}
                  className="px-4 py-1.5 bg-violet-400 hover:bg-violet-300 disabled:bg-gray-700 disabled:text-gray-500 text-gray-950 font-semibold rounded text-[12px] cursor-pointer"
                >
                  {reviewLoading ? 'Reviewing…' : 'Review diff'}
                </button>
              </div>
            </div>
            {reviewLoading && (
              <div className="text-violet-300 text-[12px] space-y-1 animate-pulse">
                <p>&gt; Mapping hunks to AST definitions…</p>
                <p>&gt; Pulling callers from the graph + keyword matches…</p>
                <p>&gt; Sending context to {ai.model || 'the AI'}…</p>
              </div>
            )}
            {!reviewLoading && review.error && <p className="text-red-400 text-[12px]">{review.error}</p>}
            {!reviewLoading && review.report && (
              <div className="bg-[var(--bg)] border border-[var(--line)] rounded-lg px-4 py-3">
                <SourceChips title="Changed definitions" sources={review.changed} onFocusNode={onFocusNode} onHighlight={onHighlight} />
                {review.truncated && <p className="mt-2 text-[11px] text-amber-300">Diff was truncated to fit the model's context window.</p>}
                <div className={`mt-3 ${proseCls}`}>{md(review.report)}</div>
                <SourceChips title="Context from the graph" sources={review.sources} onFocusNode={onFocusNode} onHighlight={onHighlight} />
              </div>
            )}
          </>
        )}
        <div ref={endRef} />
      </div>

      {tab === 'chat' && (
        <div className="p-3 border-t border-[var(--line)] flex gap-2">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && send()}
            maxLength={1500}
            disabled={!ai.online}
            placeholder={!ai.online ? 'AI offline' : selectedNode ? `Ask about ${selectedNode.name}…` : 'Ask about the codebase…'}
            className="flex-1 min-w-0 px-3 py-2 bg-[var(--bg)] border border-[var(--line)] rounded text-[12.5px] placeholder:text-gray-600 focus:outline-none focus:border-violet-400/60"
          />
          <button
            onClick={send}
            disabled={chatLoading || !draft.trim() || !ai.online}
            className="px-4 py-2 bg-violet-400 hover:bg-violet-300 disabled:bg-gray-700 disabled:text-gray-500 text-gray-950 font-semibold rounded text-[12.5px] cursor-pointer"
          >
            Send
          </button>
        </div>
      )}
    </aside>
  );
}
