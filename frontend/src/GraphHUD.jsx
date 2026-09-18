import React, { useEffect, useState, useCallback, useRef } from 'react';
import ReactFlow, { Background, Controls, applyNodeChanges, applyEdgeChanges, Panel } from 'reactflow';
import 'reactflow/dist/style.css';
import dagre from 'dagre';

const getLayoutedElements = (nodes, edges, direction = 'LR', searchQuery = '') => {
  const dagreGraph = new dagre.graphlib.Graph();
  dagreGraph.setDefaultEdgeLabel(() => ({}));
  
  const nodeWidth = 250;
  const nodeHeight = 50;

  dagreGraph.setGraph({ rankdir: direction });
  
  nodes.forEach((node) => {
    dagreGraph.setNode(node.id, { width: nodeWidth, height: nodeHeight });
  });
  
  edges.forEach((edge) => {
    dagreGraph.setEdge(edge.source, edge.target);
  });

  dagre.layout(dagreGraph);

  const layoutedNodes = nodes.map((node) => {
    const nodeWithPosition = dagreGraph.node(node.id);
    const nodeLabel = node.data?.label || '';
    
    // Search Highlight & Dimming Logic
    const isMatch = searchQuery && nodeLabel.toLowerCase().includes(searchQuery.toLowerCase());
    const isDimmed = searchQuery && !isMatch;

    return {
      ...node,
      position: {
        x: nodeWithPosition.x - nodeWidth / 2,
        y: nodeWithPosition.y - nodeHeight / 2,
      },
      style: {
        background: isMatch ? '#064e3b' : '#1e293b',
        color: isDimmed ? '#64748b' : '#e2e8f0',
        border: isMatch ? '2px solid #10b981' : '1px solid #475569',
        boxShadow: isMatch ? '0 0 15px rgba(16, 185, 129, 0.3)' : 'none',
        opacity: isDimmed ? 0.3 : 1,
        borderRadius: '6px',
        padding: '10px',
        fontSize: '11px',
        fontFamily: 'monospace',
        width: nodeWidth,
        wordWrap: 'break-word',
        cursor: 'pointer',
        transition: 'all 0.2s ease-in-out'
      }
    };
  });

  return { nodes: layoutedNodes, edges };
};

export default function GraphHUD({ rawNodes, rawEdges, onNodeSelect, searchQuery = '' }) {
  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);
  const containerRef = useRef(null);

  useEffect(() => {
    if (rawNodes?.length > 0) {
      const formattedNodes = rawNodes.map(n => ({
        id: n.id,
        data: { ...n.data, label: n.data?.name || n.id.split('::').pop() },
        position: { x: 0, y: 0 }
      }));
      
      const formattedEdges = rawEdges.map((e, i) => ({
        id: `e${i}-${e.source}-${e.target}`,
        source: e.source,
        target: e.target,
        animated: false,
        style: { stroke: '#475569', strokeWidth: 1 } 
      }));

      const layouted = getLayoutedElements(formattedNodes, formattedEdges, 'LR', searchQuery);
      setNodes(layouted.nodes);
      setEdges(layouted.edges);
    } else {
      setNodes([]);
      setEdges([]);
    }
  }, [rawNodes, rawEdges, searchQuery]);

  const onNodesChange = useCallback((changes) => setNodes((nds) => applyNodeChanges(changes, nds)), []);
  const onEdgesChange = useCallback((changes) => setEdges((eds) => applyEdgeChanges(changes, eds)), []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(err => console.error(err));
    } else {
      document.exitFullscreen();
    }
  };

  if (!rawNodes || rawNodes.length === 0) {
    return (
      <div className="flex-1 w-full h-full min-h-[400px] flex items-center justify-center text-slate-500 border border-dashed border-slate-600 rounded">
        Ingest a repository to render the AST Graph.
      </div>
    );
  }

  return (
    <div ref={containerRef} className="flex-1 w-full h-full min-h-[500px] rounded border border-slate-700 bg-slate-900 relative">
      <ReactFlow 
        nodes={nodes} 
        edges={edges} 
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={(event, node) => onNodeSelect && onNodeSelect(node)}
        fitView
        minZoom={0.01}
        maxZoom={2}
      >
        <Background color="#334155" gap={16} />
        <Controls className="bg-slate-800 text-white border-slate-700 fill-white" showInteractive={false} />
        <Panel position="top-right">
          <button 
            onClick={toggleFullscreen}
            className="bg-slate-800 text-slate-200 border border-slate-600 px-3 py-1.5 rounded text-xs hover:bg-slate-700 transition-colors shadow-lg cursor-pointer"
          >
            ⛶ Fullscreen
          </button>
        </Panel>
      </ReactFlow>
    </div>
  );
}