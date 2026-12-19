import { useEffect, useMemo, useRef, useState } from 'react';
import ForceGraph2D from 'react-force-graph-2d';
import { NODE_STYLES } from './graphModel';

const idOf = (x) => (typeof x === 'object' ? x.id : x);

export default function ForceGraph({ model, selectedId, onSelect, searchQuery, highlightIds, showUnresolved, showCalls }) {
  const wrapRef = useRef(null);
  const fgRef = useRef(null);
  const [size, setSize] = useState({ width: 800, height: 600 });
  const [hoverId, setHoverId] = useState(null);
  const fittedRef = useRef(false);

  useEffect(() => {
    fittedRef.current = false;
  }, [model]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Filter, then copy so force-graph can mutate x/y freely.
  const data = useMemo(() => {
    const keep = new Set(
      model.nodes.filter((n) => showUnresolved || n.kind !== 'unknown').map((n) => n.id),
    );
    return {
      nodes: model.nodes.filter((n) => keep.has(n.id)).map((n) => ({ ...n })),
      links: model.links
        .filter((l) => (showCalls || l.type !== 'calls') && keep.has(idOf(l.source)) && keep.has(idOf(l.target)))
        .map((l) => ({ source: idOf(l.source), target: idOf(l.target), type: l.type })),
    };
  }, [model, showUnresolved, showCalls]);

  // Neighbourhood of the focused node (selected beats hover).
  const focusId = selectedId || hoverId;
  const neighbours = useMemo(() => {
    if (!focusId) return null;
    const set = new Set([focusId]);
    for (const l of data.links) {
      const s = idOf(l.source), t = idOf(l.target);
      if (s === focusId) set.add(t);
      if (t === focusId) set.add(s);
    }
    return set;
  }, [focusId, data]);

  const q = searchQuery.trim().toLowerCase();
  const hl = highlightIds && highlightIds.size ? highlightIds : null;
  // Retrieved sources (chat / audit / review) glow like search hits.
  const matches = (n) => (q && n.name.toLowerCase().includes(q)) || Boolean(hl?.has(n.id));

  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;
    fg.d3Force('charge').strength((n) => (n.kind === 'folder' || n.kind === 'root' ? -220 : -60));
    fg.d3Force('link')
      .distance((l) => (l.type === 'calls' ? 70 : l.target.kind === 'folder' ? 70 : 35))
      .strength((l) => (l.type === 'calls' ? 0.05 : 0.6));
    fg.d3ReheatSimulation();
  }, [data]);

  // Pan to the first search hit.
  useEffect(() => {
    if (!q || !fgRef.current) return;
    // Search hits only: retrieved highlights must not steal the pan.
    const hit = data.nodes.find((n) => n.name.toLowerCase().includes(q));
    if (hit && hit.x != null) fgRef.current.centerAt(hit.x, hit.y, 600);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const drawNode = (node, ctx, scale) => {
    const style = NODE_STYLES[node.kind];
    const isHit = matches(node);
    const dimmed = (neighbours && !neighbours.has(node.id) && !isHit) || ((q || hl) && !isHit && !neighbours?.has(node.id));
    const r = style.radius;

    ctx.globalAlpha = dimmed ? 0.15 : 1;
    if (node.id === selectedId || isHit) {
      ctx.beginPath();
      ctx.arc(node.x, node.y, r + 3, 0, 2 * Math.PI);
      ctx.fillStyle = 'rgba(196, 181, 253, 0.32)';
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(node.x, node.y, r, 0, 2 * Math.PI);
    ctx.fillStyle = style.color;
    ctx.fill();

    // Labels: big nodes always, small ones once zoomed in or focused.
    const showLabel = r >= 4.5 || scale > 1.6 || (neighbours && neighbours.has(node.id)) || isHit;
    if (showLabel) {
      const fontSize = Math.max(11 / scale, 2);
      ctx.font = `${fontSize}px "JetBrains Mono", ui-monospace, monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = dimmed ? '#4b5563' : '#e5e7eb';
      const label = node.name.length > 24 ? `${node.name.slice(0, 22)}…` : node.name;
      ctx.fillText(label, node.x + r + 3, node.y);
    }
    ctx.globalAlpha = 1;
  };

  const linkColor = (l) => {
    const s = idOf(l.source), t = idOf(l.target);
    const active = focusId && (s === focusId || t === focusId);
    if (l.type === 'calls') return active ? 'rgba(205,184,255,0.9)' : 'rgba(167,139,250,0.2)';
    return active ? 'rgba(229,231,235,0.6)' : 'rgba(148,163,184,0.14)';
  };

  return (
    <div ref={wrapRef} className="absolute inset-0">
      <ForceGraph2D
        ref={fgRef}
        width={size.width}
        height={size.height}
        graphData={data}
        backgroundColor="rgba(0,0,0,0)"
        nodeId="id"
        nodeRelSize={1}
        nodeVal={(n) => NODE_STYLES[n.kind].radius ** 2}
        nodeLabel={(n) => `${n.kind}: ${n.qual || n.path || n.name}`}
        nodeCanvasObject={drawNode}
        nodePointerAreaPaint={(node, color, ctx) => {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(node.x, node.y, NODE_STYLES[node.kind].radius + 2, 0, 2 * Math.PI);
          ctx.fill();
        }}
        linkColor={linkColor}
        linkWidth={(l) => (l.type === 'calls' ? 0.8 : 0.5)}
        linkDirectionalArrowLength={(l) => (l.type === 'calls' ? 3 : 0)}
        linkDirectionalArrowRelPos={0.9}
        onNodeClick={(n) => onSelect(n.id)}
        onNodeHover={(n) => setHoverId(n ? n.id : null)}
        onBackgroundClick={() => onSelect(null)}
        cooldownTicks={200}
        onEngineStop={() => {
          if (!fittedRef.current) {
            fgRef.current?.zoomToFit(500, 40);
            fittedRef.current = true;
          }
        }}
      />
    </div>
  );
}
