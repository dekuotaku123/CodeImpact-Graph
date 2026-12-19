import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { NODE_STYLES } from './graphModel';

// Bottom drawer in the graph area showing the selected node's source.
export default function CodeViewer({ node, onClose, onAudit, auditLoading, aiOnline }) {
  if (!node) return null;
  const { data = {} } = node;
  const style = NODE_STYLES[node.kind];
  const hasSource = Boolean(data.source);

  return (
    <div className="absolute left-4 right-4 bottom-10 max-h-[45%] flex flex-col bg-[var(--panel)]/95 backdrop-blur border border-[var(--line)] rounded-lg shadow-2xl z-10">
      <div className="flex items-center gap-3 px-4 py-2.5 border-b border-[var(--line)] text-[12px]">
        <span className="w-2.5 h-2.5 rounded-full" style={{ background: style.color }} />
        <span className="text-gray-100 font-semibold">{node.qual || node.name}</span>
        <span className="text-gray-500 truncate">
          {node.path}
          {data.line_start ? `:${data.line_start}-${data.line_end}` : ''}
        </span>
        <span className="text-gray-600">· {style.label}</span>
        <div className="ml-auto flex items-center gap-2">
          {hasSource && (
            <button
              onClick={onAudit}
              disabled={auditLoading || !aiOnline}
              title={aiOnline ? '' : 'AI is offline right now'}
              className="px-3 py-1 bg-violet-400 hover:bg-violet-300 disabled:bg-gray-700 disabled:text-gray-400 text-gray-950 font-semibold rounded cursor-pointer"
            >
              {auditLoading ? 'Auditing…' : 'Run Risk Audit'}
            </button>
          )}
          <button onClick={onClose} className="text-gray-500 hover:text-gray-200 px-1 cursor-pointer">✕</button>
        </div>
      </div>
      <div className="overflow-auto text-[12px] min-h-0">
        {hasSource ? (
          <SyntaxHighlighter
            language="python"
            style={vscDarkPlus}
            customStyle={{ margin: 0, padding: '0.75rem 1rem', background: 'transparent', fontSize: '12px' }}
            codeTagProps={{ style: { fontFamily: 'inherit' } }}
            showLineNumbers
            startingLineNumber={data.line_start || 1}
          >
            {data.source}
          </SyntaxHighlighter>
        ) : (
          <p className="p-4 text-gray-500">
            No source available. This is an external import, built-in, or unparsed call target.
          </p>
        )}
      </div>
    </div>
  );
}
