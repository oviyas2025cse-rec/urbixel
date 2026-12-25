import { useEffect, useMemo, useState } from 'react';
import type { DrainageEdge, DrainageNode, NodeRiskAssessment } from '../types/urbixel';
import {
  buildDependencyGraph,
  calculateNetworkMetrics,
  explainUpstreamInfluence,
  topologicalOrder,
  traceNodeDependencies,
} from '../engine/dependencyEngine';
import { riskColorHex } from '../lib/formatters';
import { RiskText } from './RiskText';
import { AnimatedCounter, TiltGlassCard } from './MotionPrimitives';

export function DependencyEngineView({
  locations,
  edges,
  risks,
  initialSelectedNodeId,
  onOpenSimulator,
}: {
  locations: DrainageNode[];
  edges: DrainageEdge[];
  risks: Record<string, NodeRiskAssessment>;
  initialSelectedNodeId: string | null;
  onOpenSimulator: (nodeId: string) => void;
}) {
  const [selectedId, setSelectedId] = useState<string>(initialSelectedNodeId ?? 'node-n1');

  useEffect(() => {
    if (initialSelectedNodeId) {
      setSelectedId(initialSelectedNodeId);
    }
  }, [initialSelectedNodeId]);

  const graph = useMemo(() => buildDependencyGraph(locations, edges), [locations, edges]);
  const metrics = useMemo(() => calculateNetworkMetrics(locations, edges), [locations, edges]);
  const traversal = useMemo(() => traceNodeDependencies(selectedId, graph), [selectedId, graph]);

  const layout = useMemo(() => {
    const order = topologicalOrder(locations, edges);
    const depthMap = new Map<string, number>();
    for (const id of order) {
      const inflows = graph.reverseAdjacency.get(id) ?? [];
      if (inflows.length === 0) {
        depthMap.set(id, 0);
      } else {
        const maxIn = Math.max(...inflows.map((up) => depthMap.get(up) ?? 0));
        depthMap.set(id, maxIn + 1);
      }
    }

    const columns = new Map<number, DrainageNode[]>();
    for (const node of locations) {
      const d = depthMap.get(node.id) ?? 0;
      const list = columns.get(d) ?? [];
      list.push(node);
      columns.set(d, list);
    }

    const colKeys = Array.from(columns.keys()).sort((a, b) => a - b);
    const colWidth = 172;
    const rowHeight = 96;
    const padX = 28;
    const padY = 48;
    const maxRows = Math.max(...colKeys.map((k) => columns.get(k)?.length ?? 1));
    const width = Math.max(820, colKeys.length * colWidth + padX * 2);
    const height = Math.max(360, maxRows * rowHeight + padY * 2);

    const positions = new Map<string, { x: number; y: number }>();
    colKeys.forEach((col, cIdx) => {
      const colNodes = columns.get(col) ?? [];
      const totalColHeight = colNodes.length * rowHeight;
      const startY = (height - totalColHeight) / 2 + rowHeight / 2;
      colNodes.forEach((n, rIdx) => {
        positions.set(n.id, {
          x: padX + cIdx * colWidth + 68,
          y: startY + rIdx * rowHeight,
        });
      });
    });

    return { positions, width, height };
  }, [locations, edges, graph]);

  const selectedNode = graph.nodesById.get(selectedId) ?? locations[0];
  const downstreamSet = new Set(traversal.downstreamIds);
  const upstreamSet = new Set(traversal.upstreamIds);

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <TiltGlassCard intensity={4} className="p-4">
          <div className="text-xs text-[#8EB2A0]">Connected Nodes</div>
          <div className="font-mono text-2xl font-bold text-[#EAF7EF] mt-1">
            <AnimatedCounter value={metrics.totalNodes} />
          </div>
        </TiltGlassCard>
        <TiltGlassCard intensity={4} className="p-4">
          <div className="text-xs text-[#8EB2A0]">Directed Conduits</div>
          <div className="font-mono text-2xl font-bold text-[#EAF7EF] mt-1">
            <AnimatedCounter value={metrics.totalEdges} />
          </div>
        </TiltGlassCard>
        <TiltGlassCard intensity={4} className="p-4">
          <div className="text-xs text-[#8EB2A0]">Max Downstream Reach</div>
          <div className="font-mono text-2xl font-bold text-[#75E6B1] mt-1">
            <AnimatedCounter value={metrics.maxDownstreamReach} />
          </div>
        </TiltGlassCard>
        <TiltGlassCard intensity={4} className="p-4">
          <div className="text-xs text-[#8EB2A0]">Graph Topology</div>
          <div className="text-sm font-medium text-[#00C781] mt-2">
            {traversal.hasCycleDetected ? 'Cycle guarded' : `${metrics.headwaterCount} inlets · ${metrics.outfallCount} outfall`}
          </div>
        </TiltGlassCard>
      </section>

      <section className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#EAF7EF]">Directed Drainage Flow Network</h2>
            <p className="text-xs text-[#8EB2A0] mt-0.5">
              Select any node to illuminate upstream inflow contributors (amber) and animated downstream cascade conduits (emerald).
            </p>
          </div>
          {selectedNode ? (
            <button
              type="button"
              onClick={() => onOpenSimulator(selectedNode.id)}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#00C781] to-[#75E6B1] hover:from-[#12DA92] hover:to-[#B7FF4A] text-[#051811] text-xs font-semibold shadow-[0_0_22px_-6px_rgba(0,199,129,0.6)] transition-all whitespace-nowrap"
            >
              Simulate Intervention on {selectedNode.code}
            </button>
          ) : null}
        </div>

        <div className="overflow-x-auto rounded-xl bg-[#061712]/90 border border-[#00C781]/16 p-2">
          <svg
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            className="w-full min-w-[760px] h-auto"
            role="img"
            aria-label="Directed drainage dependency graph"
          >
            <defs>
              <marker id="arrow-muted" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="rgba(117,230,177,0.48)" />
              </marker>
              <marker id="arrow-emerald" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#00C781" />
              </marker>
              <marker id="arrow-amber" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#f59e0b" />
              </marker>
              <filter id="emerald-glow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="3" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {edges.map((edge) => {
              const from = layout.positions.get(edge.fromNodeId);
              const to = layout.positions.get(edge.toNodeId);
              if (!from || !to) return null;

              const isDown =
                (edge.fromNodeId === selectedId || downstreamSet.has(edge.fromNodeId)) &&
                downstreamSet.has(edge.toNodeId);
              const isUp =
                (edge.toNodeId === selectedId || upstreamSet.has(edge.toNodeId)) &&
                upstreamSet.has(edge.fromNodeId);

              const x1 = from.x + 62;
              const y1 = from.y;
              const x2 = to.x - 64;
              const y2 = to.y;
              const midX = (x1 + x2) / 2;
              const d = `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;

              return (
                <g key={edge.id}>
                  <path
                    d={d}
                    fill="none"
                    stroke={
                      isDown
                        ? 'rgba(0,199,129,0.28)'
                        : isUp
                          ? 'rgba(245,158,11,0.24)'
                          : 'rgba(117,230,177,0.22)'
                    }
                    strokeWidth={isDown || isUp ? 4 : 1.4}
                    markerEnd={isDown ? 'url(#arrow-emerald)' : isUp ? 'url(#arrow-amber)' : 'url(#arrow-muted)'}
                  />
                  {isDown || isUp ? (
                    <path
                      d={d}
                      fill="none"
                      stroke={isDown ? '#00C781' : '#f59e0b'}
                      strokeWidth={2.2}
                      filter={isDown ? 'url(#emerald-glow)' : undefined}
                      className="urbixel-flow-line"
                    />
                  ) : null}
                </g>
              );
            })}

            {locations.map((node) => {
              const pos = layout.positions.get(node.id);
              if (!pos) return null;
              const r = risks[node.id];
              const isSel = node.id === selectedId;
              const isDown = downstreamSet.has(node.id);
              const isUp = upstreamSet.has(node.id);
              const border = isSel
                ? '#00C781'
                : isDown
                  ? 'rgba(0,199,129,0.7)'
                  : isUp
                    ? 'rgba(245,158,11,0.7)'
                    : 'rgba(117,230,177,0.22)';

              return (
                <g
                  key={node.id}
                  transform={`translate(${pos.x - 62}, ${pos.y - 26})`}
                  onClick={() => setSelectedId(node.id)}
                  role="button"
                  tabIndex={0}
                  aria-label={`Select node ${node.code} ${node.name}`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedId(node.id);
                    }
                  }}
                  className="cursor-pointer focus:outline-none"
                >
                  <rect
                    width="124"
                    height="52"
                    rx="10"
                    fill={isSel ? '#12382A' : '#0A221A'}
                    stroke={border}
                    strokeWidth={isSel ? 2.2 : 1.2}
                    filter={isSel ? 'url(#emerald-glow)' : undefined}
                  />
                  <rect
                    x="10"
                    y="10"
                    width="4"
                    height="32"
                    rx="2"
                    fill={r ? riskColorHex(r.level) : '#75E6B1'}
                  />
                  <text
                    x="22"
                    y="23"
                    fill="#EAF7EF"
                    fontSize="11"
                    fontFamily="IBM Plex Mono, monospace"
                    fontWeight="600"
                  >
                    {node.code}
                  </text>
                  <text
                    x="22"
                    y="39"
                    fill="#8EB2A0"
                    fontSize="10"
                    fontFamily="Inter, sans-serif"
                  >
                    Risk {r?.totalScore ?? 0}/100
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="glass-panel rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#EAF7EF]">
            Potentially Affected Downstream Locations ({traversal.downstreamIds.length})
          </h3>
          {traversal.downstreamIds.length === 0 || !selectedNode ? (
            <p className="text-xs text-[#8EB2A0]">
              {selectedNode?.code} is a terminal outfall node with no downstream dependencies in this modeled network.
            </p>
          ) : (
            <ul className="divide-y divide-[#00C781]/10">
              {traversal.downstreamIds.map((downId) => {
                const target = graph.nodesById.get(downId);
                if (!target) return null;
                const depth = traversal.downstreamLevels.get(downId) ?? 1;
                const targetRisk = risks[target.id];
                return (
                  <li key={downId} className="py-3 space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedId(target.id)}
                        className="text-sm font-medium text-[#75E6B1] hover:text-[#B7FF4A] text-left"
                      >
                        {target.code} — {target.name}
                      </button>
                      {targetRisk ? (
                        <RiskText level={targetRisk.level} score={targetRisk.totalScore} />
                      ) : null}
                    </div>
                    <p className="text-xs text-[#8EB2A0] leading-relaxed">
                      {explainUpstreamInfluence(selectedNode, target, depth)}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="glass-panel rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#EAF7EF]">
            Upstream Contributors Feeding {selectedNode?.code} ({traversal.upstreamIds.length})
          </h3>
          {traversal.upstreamIds.length === 0 ? (
            <p className="text-xs text-[#8EB2A0]">
              {selectedNode?.code} is a headwater inlet with no upstream drainage nodes feeding into it.
            </p>
          ) : (
            <ul className="divide-y divide-[#00C781]/10">
              {traversal.upstreamIds.map((upId) => {
                const src = graph.nodesById.get(upId);
                if (!src) return null;
                const depth = traversal.upstreamLevels.get(upId) ?? 1;
                const srcRisk = risks[src.id];
                return (
                  <li key={upId} className="py-3 space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedId(src.id)}
                        className="text-sm font-medium text-amber-300 hover:text-amber-200 text-left"
                      >
                        {src.code} — {src.name}
                      </button>
                      {srcRisk ? (
                        <RiskText level={srcRisk.level} score={srcRisk.totalScore} />
                      ) : null}
                    </div>
                    <p className="text-xs text-[#8EB2A0] leading-relaxed">
                      {depth === 1 ? 'Direct inflow feeder' : `${depth} hops upstream`} · Defect index {src.conditionDefectIndex}/100. Clearing upstream blockages lowers incoming stress at {selectedNode?.code}.
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
