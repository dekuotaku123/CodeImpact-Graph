import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ForceGraph3D from 'react-force-graph-3d';
import SpriteText from 'three-spritetext';
import { NODE_STYLES } from './graphModel';

const idOf = (x) => (typeof x === 'object' ? x.id : x);
const ALWAYS_LABELLED = new Set(['root', 'folder', 'file', 'class']);

const hexToRgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

export default function ForceGraph3DView({ model, selectedId, onSelect, searchQuery, highlightIds, showUnresolved, showCalls, autoRotate }) {
  const wrapRef = useRef(null);
  const fgRef = useRef(null);
  const [size, setSize] = useState({ width: 800, height: 600 });
  const [hoverId, setHoverId] = useState(null);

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

  const data = useMemo(() => {
    const keep = new Set(model.nodes.filter((n) => showUnresolved || n.kind !== 'unknown').map((n) => n.id));
    return {
      nodes: model.nodes.filter((n) => keep.has(n.id)).map((n) => ({ ...n })),
      links: model.links
        .filter((l) => (showCalls || l.type !== 'calls') && keep.has(idOf(l.source)) && keep.has(idOf(l.target)))
        .map((l) => ({ source: idOf(l.source), target: idOf(l.target), type: l.type })),
    };
  }, [model, showUnresolved, showCalls]);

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
  // Retrieved sources (chat / audit / review) glow like search hits.
  const hl = highlightIds && highlightIds.size ? highlightIds : null;
  const isHit = useCallback(
    (n) => (Boolean(q) && n.name.toLowerCase().includes(q)) || Boolean(hl?.has(n.id)),
    [q, hl],
  );
  const isDimmed = useCallback(
    (n) => (neighbours && !neighbours.has(n.id) && !hl?.has(n.id)) || ((q || hl) && !isHit(n) && !neighbours?.has(n.id)),
    [neighbours, q, hl, isHit],
  );

  // Labels are built once per dataset; visibility is updated in place below
  // so hovering doesn't rebuild every Three.js object.
  const labelsRef = useRef(new Map());
  const nodeThreeObject = useCallback((node) => {
    const label = new SpriteText(node.name.length > 26 ? `${node.name.slice(0, 24)}…` : node.name);
    label.fontFace = '"JetBrains Mono", ui-monospace, monospace';
    label.textHeight = node.kind === 'folder' || node.kind === 'root' ? 4 : 2.6;
    label.color = '#e5e7eb';
    label.backgroundColor = false;
    label.position.set(0, NODE_STYLES[node.kind].radius + 4, 0);
    label.visible = ALWAYS_LABELLED.has(node.kind);
    labelsRef.current.set(node.id, { label, node });
    return label;
  }, []);

  useEffect(() => {
    for (const { label, node: n } of labelsRef.current.values()) {
      const focused = neighbours?.has(n.id) || isHit(n);
      label.visible = ALWAYS_LABELLED.has(n.kind) || Boolean(focused);
      label.material.opacity = isDimmed(n) ? 0.15 : 1;
      label.material.transparent = true;
      label.color = n.id === selectedId || isHit(n) ? '#ddd6fe' : '#e5e7eb';
    }
  }, [data, neighbours, isHit, isDimmed, selectedId]);

  // Physics tuning: spread folders apart, keep children close to parents.
  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;
    fg.d3Force('charge').strength((n) => (n.kind === 'folder' || n.kind === 'root' ? -260 : -50));
    fg.d3Force('link')
      .distance((l) => (l.type === 'calls' ? 80 : l.target.kind === 'folder' ? 80 : 30))
      .strength((l) => (l.type === 'calls' ? 0.04 : 0.6));
    fg.d3ReheatSimulation();
  }, [data]);

  useEffect(() => {
    const controls = fgRef.current?.controls();
    if (!controls) return;
    controls.autoRotate = autoRotate && !selectedId;
    controls.autoRotateSpeed = 0.6;
  }, [autoRotate, selectedId, size]);

  const flyTo = useCallback((node) => {
    const fg = fgRef.current;
    if (!fg || node.x == null) return;
    const dist = 90;
    const ratio = 1 + dist / Math.max(Math.hypot(node.x, node.y, node.z), 1);
    fg.cameraPosition({ x: node.x * ratio, y: node.y * ratio, z: node.z * ratio }, node, 900);
  }, []);

  // Fly to the selected node (from graph click or the sidebar tree).
  useEffect(() => {
    if (!selectedId) return;
    const node = data.nodes.find((n) => n.id === selectedId);
    if (node) flyTo(node);
  }, [selectedId, data, flyTo]);

  useEffect(() => {
    if (!q) return;
    // Search hits only: retrieved highlights must not steal the camera.
    const hit = data.nodes.find((n) => n.name.toLowerCase().includes(q));
    if (hit) flyTo(hit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const fittedRef = useRef(false);
  useEffect(() => {
    fittedRef.current = false;
    labelsRef.current.clear();
  }, [model]);

  return (
    <div ref={wrapRef} className="absolute inset-0">
      <ForceGraph3D
        ref={fgRef}
        width={size.width}
        height={size.height}
        graphData={data}
        controlType="orbit"
        backgroundColor="rgba(0,0,0,0)"
        showNavInfo={false}
        nodeId="id"
        nodeRelSize={1.6}
        nodeVal={(n) => NODE_STYLES[n.kind].radius ** 3 / 4}
        nodeResolution={12}
        nodeColor={(n) => hexToRgba(NODE_STYLES[n.kind].color, isDimmed(n) ? 0.12 : 0.95)}
        nodeLabel={(n) => `<span style="font-family:monospace;font-size:11px">${n.kind}: ${n.qual || n.path || n.name}</span>`}
        nodeThreeObject={nodeThreeObject}
        nodeThreeObjectExtend
        linkColor={(l) => {
          const active = focusId && (idOf(l.source) === focusId || idOf(l.target) === focusId);
          if (l.type === 'calls') return active ? 'rgba(205,184,255,0.95)' : 'rgba(167,139,250,0.28)';
          return active ? 'rgba(229,231,235,0.7)' : 'rgba(148,163,184,0.18)';
        }}
        linkWidth={(l) => (focusId && (idOf(l.source) === focusId || idOf(l.target) === focusId) ? 0.8 : 0)}
        linkDirectionalArrowLength={(l) => (l.type === 'calls' ? 3 : 0)}
        linkDirectionalArrowRelPos={0.95}
        linkDirectionalParticles={(l) => (l.type === 'calls' && focusId && (idOf(l.source) === focusId || idOf(l.target) === focusId) ? 2 : 0)}
        linkDirectionalParticleWidth={1.4}
        linkDirectionalParticleColor={() => '#ddd6fe'}
        onNodeClick={(n) => onSelect(n.id)}
        onNodeHover={(n) => {
          setHoverId(n ? n.id : null);
          if (wrapRef.current) wrapRef.current.style.cursor = n ? 'pointer' : 'grab';
        }}
        onBackgroundClick={() => onSelect(null)}
        cooldownTicks={200}
        onEngineStop={() => {
          if (!fittedRef.current) {
            fgRef.current?.zoomToFit(700, 60);
            fittedRef.current = true;
          }
        }}
      />
    </div>
  );
}
