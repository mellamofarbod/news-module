import { Background, Controls, MarkerType, ReactFlow, type Edge, type Node } from '@xyflow/react';
import type { Evidence, Report } from '@newsroom/shared';
import { datetime, evidenceLabel } from './core';

export default function LineageGraph({ reports, evidence, onOpen }: { reports: Report[]; evidence: Evidence[]; onOpen: (report: Report) => void }) {
  const graphReports = reports.slice(0, 24);
  const byId = new Map(graphReports.map(report => [report.id, report]));
  const nodes: Node[] = graphReports.map((report, index) => ({
    id: report.id, position: { x: index % 4 * 176, y: Math.floor(index / 4) * 100 },
    data: { label: <span dir="auto">{report.source.name}<small>{datetime(report.publishedAt)}</small></span> },
    className: 'lineage-node', draggable: false,
  }));
  const edges: Edge[] = evidence.filter(item => byId.has(item.fromId) && byId.has(item.toId)).map(item => ({
    id: item.id, source: item.fromId, target: item.toId, label: evidenceLabel[item.kind],
    ...(item.kind === 'SIMILARITY' ? { style: { strokeDasharray: '4 4' } } : { markerEnd: { type: MarkerType.ArrowClosed } }),
  }));
  return <div className="lineage-graph" dir="ltr" aria-label="شبکه ارتباط گزارش‌ها">
    <ReactFlow nodes={nodes} edges={edges} fitView minZoom={.18} maxZoom={1.8} nodesConnectable={false}
      onNodeClick={(_, node) => { const item = byId.get(node.id); if (item) onOpen(item); }}>
      <Background gap={17} color="#dce3f1" /><Controls showInteractive={false} />
    </ReactFlow>
    {reports.length > 24 && <span className="graph-note">۲۴ انتشار نخست</span>}
  </div>;
}
