import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';

export default function ChatPanel({
  repoName, selectedNode, messages, chatLoading, onSend,
  audit, auditLoading, onDownloadAudit, tab, setTab, onClose, ai,
}) {
  const [draft, setDraft] = useState('');
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, chatLoading, audit, auditLoading, tab]);

  const send = () => {
    if (!draft.trim() || chatLoading || !ai.online) return;
    onSend(draft.trim());
    setDraft('');
  };

  return (
    <aside className="w-[380px] shrink-0 border-l border-[var(--line)] bg-[var(--panel)] flex flex-col min-h-0">
      <div className="h-12 px-4 flex items-center justify-between border-b border-[var(--line)]">
        <h2 className="text-[13px] font-semibold text-gray-100 truncate">
          Ask about {repoName ? repoName.split('/').pop() : 'the code'}
        </h2>
        <button onClick={onClose} className="text-gray-500 hover:text-gray-200 cursor-pointer">✕</button>
      </div>

      <div className="grid grid-cols-2 border-b border-[var(--line)] text-[12px]">
        {[['chat', 'Chat'], ['audit', 'Risk Audit']].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`py-2 cursor-pointer border-b-2 transition-colors ${
              tab === key ? 'text-teal-300 border-teal-400' : 'text-gray-500 border-transparent hover:text-gray-300'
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
        {tab === 'chat' ? (
          <>
            {messages.length === 0 && !chatLoading && (
              <div className="text-[12.5px] text-gray-500 leading-relaxed border border-dashed border-[var(--line)] rounded-lg p-4">
                Hi! Ask anything about this repository. When a node is selected, its source code is
                sent along as context.
              </div>
            )}
            {messages.map((m, i) =>
              m.role === 'user' ? (
                <div key={i} className="flex justify-end">
                  <div className="max-w-[85%] bg-teal-400 text-gray-950 rounded-lg px-4 py-3 text-[12.5px] leading-relaxed">
                    {m.content}
                    {m.node && <div className="mt-1 text-[10.5px] opacity-70">context: {m.node}</div>}
                  </div>
                </div>
              ) : (
                <div key={i} className="bg-[var(--bg)] border border-[var(--line)] rounded-lg px-4 py-3 prose prose-invert prose-sm max-w-none text-[12.5px] prose-code:text-teal-300 prose-strong:text-gray-100">
                  <ReactMarkdown>{m.content}</ReactMarkdown>
                </div>
              ),
            )}
            {chatLoading && (
              <div className="bg-[var(--bg)] border border-[var(--line)] rounded-lg px-4 py-3 text-[12.5px] text-teal-300 animate-pulse">
                Thinking…
              </div>
            )}
          </>
        ) : (
          <>
            {auditLoading && (
              <div className="text-teal-300 text-[12px] space-y-1 animate-pulse">
                <p>&gt; Computing deterministic blast radius…</p>
                <p>&gt; Collecting callers up to depth 3…</p>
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
                <div className="prose prose-invert prose-sm max-w-none text-[12.5px] prose-code:text-teal-300">
                  <ReactMarkdown>{audit.report}</ReactMarkdown>
                </div>
              </>
            )}
            {!auditLoading && !audit.report && !audit.error && (
              <div className="text-[12.5px] text-gray-500 leading-relaxed border border-dashed border-[var(--line)] rounded-lg p-4">
                Select a function or class and press <span className="text-teal-300">Run Risk Audit</span> in
                the inspector to see who breaks if it changes.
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
            placeholder={!ai.online ? 'AI offline' : selectedNode ? `Ask about ${selectedNode.name}…` : 'Ask a question…'}
            className="flex-1 min-w-0 px-3 py-2 bg-[var(--bg)] border border-[var(--line)] rounded text-[12.5px] placeholder:text-gray-600 focus:outline-none focus:border-teal-400/60"
          />
          <button
            onClick={send}
            disabled={chatLoading || !draft.trim() || !ai.online}
            className="px-4 py-2 bg-teal-400 hover:bg-teal-300 disabled:bg-gray-700 disabled:text-gray-500 text-gray-950 font-semibold rounded text-[12.5px] cursor-pointer"
          >
            Send
          </button>
        </div>
      )}
    </aside>
  );
}
