import { ReactFlow, MarkerType } from '@xyflow/react';
import type { Node, Edge } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { nodeTypes } from './nodes';

// The spec's step row as a flow: Requirements · Clarify · Plan · Build · Ship.
// Two gates — the only places you are required. Compact and non-interactive —
// the full picture with tickets, agents, skills and hooks lives on /workflow.
const nodes: Node[] = [
  {
    id: 'req',
    type: 'phase',
    position: { x: 0, y: 40 },
    data: { label: 'Requirements', icon: 'requirements', step: 'Step 1', sub: 'Stories + EARS criteria' },
  },
  {
    id: 'g1',
    type: 'gate',
    position: { x: 210, y: 48 },
    data: { label: 'Approve', sub: 'Review, then advance' },
  },
  {
    id: 'clarify',
    type: 'phase',
    position: { x: 400, y: 40 },
    data: { label: 'Clarify', icon: 'clarify', step: 'Step 2', sub: 'Only when questions are open' },
  },
  {
    id: 'plan',
    type: 'phase',
    position: { x: 610, y: 40 },
    data: { label: 'Plan', icon: 'plan', step: 'Step 3', sub: 'Files, contracts, waves' },
  },
  {
    id: 'g2',
    type: 'gate',
    position: { x: 820, y: 48 },
    data: { label: 'Approve', sub: 'Derives tasks.md' },
  },
  {
    id: 'build',
    type: 'phase',
    position: { x: 1010, y: 40 },
    data: { label: 'Build', icon: 'build', step: 'Step 4', sub: 'A board of parallel agents' },
  },
  {
    id: 'ship',
    type: 'phase',
    position: { x: 1220, y: 40 },
    data: { label: 'Ship', icon: 'ship', step: 'Step 5', sub: 'Branch → review → PR' },
  },
];

const edge = (id: string, source: string, target: string, gate = false): Edge => ({
  id,
  source,
  target,
  animated: !gate,
  style: { stroke: gate ? 'rgba(194,65,12,0.7)' : 'rgba(20,21,23,0.55)', strokeWidth: 1.5 },
  markerEnd: { type: MarkerType.ArrowClosed, color: gate ? '#C2410C' : '#141517', width: 14, height: 14 },
});

const edges: Edge[] = [
  edge('e1', 'req', 'g1', true),
  edge('e2', 'g1', 'clarify', true),
  edge('e3', 'clarify', 'plan'),
  edge('e4', 'plan', 'g2', true),
  edge('e5', 'g2', 'build', true),
  edge('e6', 'build', 'ship'),
];

export function SddFlow() {
  return (
    <div className="h-[190px] w-full overflow-hidden">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.06 }}
        proOptions={{ hideAttribution: true }}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        panOnDrag={false}
        zoomOnScroll={false}
        zoomOnPinch={false}
        zoomOnDoubleClick={false}
        preventScrolling={false}
      />
    </div>
  );
}
