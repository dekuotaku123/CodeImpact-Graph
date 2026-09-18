import React from 'react';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';

export default function CodeViewer({ selectedNode }) {
  // 1. No node clicked yet
  if (!selectedNode) {
    return (
      <div className="flex-1 text-slate-500 text-sm border border-dashed border-slate-600 rounded flex items-center justify-center p-4 text-center min-h-[200px]">
        Click a node in the graph to view its source code.
      </div>
    );
  }

  const { data, id } = selectedNode;

  // 2. Node clicked, but it's an external library or built-in (no local source code)
  if (!data || !data.source) {
    return (
      <div className="flex flex-col gap-3 h-full max-h-[500px]">
        <div className="text-xs text-slate-400 bg-slate-900 p-3 rounded border border-slate-700 shadow-inner">
          <p><span className="font-semibold text-slate-300">ID:</span> {id}</p>
          <p><span className="font-semibold text-slate-300">Type:</span> External Dependency / Built-in</p>
        </div>
        <div className="flex-1 text-slate-500 text-sm border border-dashed border-slate-600 rounded flex items-center justify-center p-4 text-center min-h-[200px]">
          Source code unavailable. This is an external import or unparsed node.
        </div>
      </div>
    );
  }

  // 3. Valid local node with source code
  return (
    <div className="flex flex-col gap-3 h-full max-h-[500px]">
      <div className="text-xs text-slate-400 bg-slate-900 p-3 rounded border border-slate-700 shadow-inner">
        <p><span className="font-semibold text-slate-300">File:</span> {data.file}</p>
        <p><span className="font-semibold text-slate-300">Lines:</span> {data.line_start} - {data.line_end}</p>
        <p><span className="font-semibold text-slate-300">Type:</span> {data.type}</p>
      </div>
      
      <div className="flex-1 overflow-auto rounded border border-slate-700 shadow-inner text-sm">
        <SyntaxHighlighter 
          language="python" 
          style={vscDarkPlus}
          customStyle={{ margin: 0, padding: '1rem', background: '#0f172a', minHeight: '100%' }}
          showLineNumbers={true}
          startingLineNumber={data.line_start || 1}
        >
          {data.source}
        </SyntaxHighlighter>
      </div>
    </div>
  );
}