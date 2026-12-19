// Turns the backend's flat AST graph (ids like "pkg/mod.py::Class.method")
// into a hierarchy (folders -> files -> classes -> functions) plus call edges.

export const NODE_STYLES = {
  root:     { color: '#f3eeff', radius: 9,   label: 'Repository' },
  folder:   { color: '#c4b5fd', radius: 7,   label: 'Folder' },
  file:     { color: '#818cf8', radius: 4.5, label: 'Python file' },
  class:    { color: '#fcd34d', radius: 4,   label: 'Class' },
  function: { color: '#67e8f9', radius: 3,   label: 'Function' },
  method:   { color: '#f0abfc', radius: 2.6, label: 'Method' },
  unknown:  { color: '#6b7280', radius: 2.2, label: 'Unresolved / external' },
};

export function repoNameFromUrl(url) {
  const m = url.trim().replace(/\.git$/, '').match(/([^/:]+)\/([^/]+)\/?$/);
  return m ? `${m[1]}/${m[2]}` : url;
}

export function buildModel(rawNodes, rawEdges, repoName = 'repo') {
  const nodes = new Map();
  const links = [];
  const add = (id, props) => {
    if (!nodes.has(id)) nodes.set(id, { id, ...props });
    return nodes.get(id);
  };

  add('__root__', { kind: 'root', name: repoName.split('/').pop(), path: '' });

  const ensurePath = (filePath) => {
    const parts = filePath.split('/');
    let parent = '__root__';
    let acc = '';
    parts.forEach((part, i) => {
      acc = acc ? `${acc}/${part}` : part;
      const isFile = i === parts.length - 1;
      const id = `${isFile ? 'file' : 'dir'}:${acc}`;
      if (!nodes.has(id)) {
        add(id, { kind: isFile ? 'file' : 'folder', name: part, path: acc });
        links.push({ source: parent, target: id, type: 'contains' });
      }
      parent = id;
    });
    return parent;
  };

  const rawIds = new Set(rawNodes.map((n) => n.id));

  for (const raw of rawNodes) {
    const [filePath, qual = raw.id] = raw.id.split('::');
    const data = raw.data || {};
    const fileId = ensurePath(filePath);
    const kind = NODE_STYLES[data.type] ? data.type : 'unknown';

    // Methods hang off their class when the class is parsed, else off the file.
    let parent = fileId;
    if (kind === 'method' && qual.includes('.')) {
      const classId = `${filePath}::${qual.slice(0, qual.lastIndexOf('.'))}`;
      if (rawIds.has(classId)) parent = classId;
    }

    add(raw.id, { kind, name: data.name || qual, path: filePath, qual, data, parentId: parent });
  }

  // Containment links for code nodes (after all exist so classes resolve).
  for (const n of nodes.values()) {
    if (n.parentId) links.push({ source: n.parentId, target: n.id, type: 'contains' });
  }

  for (const e of rawEdges) {
    if (nodes.has(e.source) && nodes.has(e.target) && e.source !== e.target) {
      links.push({ source: e.source, target: e.target, type: 'calls' });
    }
  }

  return { nodes: [...nodes.values()], links };
}

// Nested tree for the sidebar explorer.
export function buildTree(model) {
  const byId = new Map(model.nodes.map((n) => [n.id, { ...n, children: [] }]));
  for (const l of model.links) {
    if (l.type !== 'contains') continue;
    const s = typeof l.source === 'object' ? l.source.id : l.source;
    const t = typeof l.target === 'object' ? l.target.id : l.target;
    byId.get(s)?.children.push(byId.get(t));
  }
  const order = { folder: 0, file: 1, class: 2, function: 3, method: 4, unknown: 5 };
  const sortRec = (n) => {
    n.children.sort((a, b) => order[a.kind] - order[b.kind] || a.name.localeCompare(b.name));
    n.children.forEach(sortRec);
  };
  const root = byId.get('__root__');
  if (root) sortRec(root);
  return root;
}
