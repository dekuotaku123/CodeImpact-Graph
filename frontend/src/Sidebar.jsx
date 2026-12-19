import { useState } from 'react';
import { NODE_STYLES } from './graphModel';

const ICONS = { folder: '▸', file: '◆', class: 'C', function: 'ƒ', method: 'm', unknown: '·' };

function TreeNode({ node, depth, selectedId, onSelect, showUnresolved }) {
  const [open, setOpen] = useState(depth < 1);
  const children = node.children.filter((c) => showUnresolved || c.kind !== 'unknown');
  const hasChildren = children.length > 0;
  const isSelected = node.id === selectedId;
  const isCode = !['folder', 'file'].includes(node.kind);

  return (
    <li>
      <button
        onClick={() => {
          if (hasChildren) setOpen(!open);
          if (isCode) onSelect(node.id);
        }}
        className={`group w-full flex items-center gap-2 py-1.5 pr-2 text-left text-[12.5px] rounded transition-colors cursor-pointer ${
          isSelected ? 'bg-violet-400/10 text-violet-300' : 'text-gray-300 hover:bg-white/5'
        }`}
        style={{ paddingLeft: 8 + depth * 14 }}
      >
        <span
          className="w-4 text-center text-[11px] font-bold shrink-0"
          style={{ color: node.kind === 'folder' ? '#c4b5fd' : NODE_STYLES[node.kind].color }}
        >
          {ICONS[node.kind]}
        </span>
        <span className="truncate flex-1">{node.name}</span>
        {hasChildren && (
          <span className={`text-gray-500 text-[10px] transition-transform ${open ? 'rotate-90' : ''}`}>▶</span>
        )}
        {isCode && node.data?.line_start && (
          <span className="text-gray-600 text-[10px]">{node.data.line_start}</span>
        )}
      </button>
      {open && hasChildren && (
        <ul>
          {children.map((c) => (
            <TreeNode
              key={c.id}
              node={c}
              depth={depth + 1}
              selectedId={selectedId}
              onSelect={onSelect}
              showUnresolved={showUnresolved}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function Toggle({ label, checked, onChange }) {
  return (
    <label className="flex items-center justify-between py-2 text-[12.5px] text-gray-300 cursor-pointer">
      {label}
      <span
        onClick={() => onChange(!checked)}
        className={`w-8 h-4 rounded-full relative transition-colors ${checked ? 'bg-violet-400' : 'bg-gray-700'}`}
      >
        <span
          className={`absolute top-0.5 w-3 h-3 rounded-full bg-gray-950 transition-all ${checked ? 'left-4.5' : 'left-0.5'}`}
        />
      </span>
    </label>
  );
}

export default function Sidebar({
  repoName, stats, tree, selectedId, onSelect,
  searchQuery, setSearchQuery, showUnresolved, setShowUnresolved, showCalls, setShowCalls,
}) {
  const [tab, setTab] = useState('tree');

  return (
    <aside className="w-72 shrink-0 border-r border-[var(--line)] bg-[var(--panel)] flex flex-col min-h-0">
      <div className="p-4 border-b border-[var(--line)]">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-gray-100">
          <span className="text-amber-500">📦</span>
          <span className="truncate">{repoName || 'No repository'}</span>
        </div>
        <div className="flex items-center gap-3 mt-2 text-[11px] text-gray-500">
          <span><span className="text-blue-400">●</span> Python</span>
          <span>{stats.files} files</span>
          <span>{stats.defs} defs</span>
          <span>{stats.calls} calls</span>
        </div>
        <p className="mt-3 text-[11.5px] leading-relaxed text-gray-500">
          Deterministic AST map of functions, classes and call edges. Click any node to inspect its
          source or run a blast-radius audit.
        </p>
      </div>

      <div className="grid grid-cols-2 border-b border-[var(--line)] text-[12.5px]">
        {[['tree', '📁 Tree'], ['graph', '🔗 Graph']].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`py-2.5 cursor-pointer transition-colors border-b-2 ${
              tab === key ? 'text-violet-300 border-violet-400' : 'text-gray-500 border-transparent hover:text-gray-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="p-3 border-b border-[var(--line)]">
        <input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search nodes…"
          className="w-full px-3 py-2 bg-[var(--bg)] border border-[var(--line)] rounded text-[12.5px] placeholder:text-gray-600 focus:outline-none focus:border-violet-400/60"
        />
      </div>

      <div className="flex-1 overflow-y-auto p-2 min-h-0">
        {tab === 'tree' ? (
          tree && tree.children.length ? (
            <ul>
              {tree.children.map((c) => (
                <TreeNode
                  key={c.id}
                  node={c}
                  depth={0}
                  selectedId={selectedId}
                  onSelect={onSelect}
                  showUnresolved={showUnresolved}
                />
              ))}
            </ul>
          ) : (
            <p className="p-4 text-center text-[12px] text-gray-600">Ingest a repository to see its tree.</p>
          )
        ) : (
          <div className="px-2">
            <Toggle label="Show call edges" checked={showCalls} onChange={setShowCalls} />
            <Toggle label="Show unresolved calls" checked={showUnresolved} onChange={setShowUnresolved} />
            <div className="mt-4 pt-4 border-t border-[var(--line)] space-y-2">
              {Object.entries(NODE_STYLES).map(([kind, s]) => (
                <div key={kind} className="flex items-center gap-2 text-[12px] text-gray-400">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: s.color }} />
                  {s.label}
                </div>
              ))}
            </div>
            <p className="mt-4 text-[11.5px] leading-relaxed text-gray-600">
              Scroll to zoom, drag to pan, hover a node to trace its neighbours.
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
