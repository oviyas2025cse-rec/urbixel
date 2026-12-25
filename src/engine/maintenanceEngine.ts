import type {
  DrainageEdge,
  DrainageNode,
  IssueReport,
  MaintenancePriorityItem,
} from '../types/urbixel';
import { buildDependencyGraph, traceNodeDependencies } from './dependencyEngine';
import { assessNetworkRisk } from './riskEngine';

export function buildMaintenancePriorityQueue(
  nodes: DrainageNode[],
  edges: DrainageEdge[],
  reports: IssueReport[],
  rainfallMmHr: number,
): MaintenancePriorityItem[] {
  const graph = buildDependencyGraph(nodes, edges);
  const risks = assessNetworkRisk(nodes, edges, rainfallMmHr);

  const openReportsByNode = new Map<string, number>();
  for (const r of reports) {
    if (r.nodeId && r.status !== 'Resolved') {
      openReportsByNode.set(r.nodeId, (openReportsByNode.get(r.nodeId) ?? 0) + 1);
    }
  }

  const items: MaintenancePriorityItem[] = nodes.map((node) => {
    const risk = risks[node.id];
    const traversal = traceNodeDependencies(node.id, graph);
    const openReportCount = openReportsByNode.get(node.id) ?? 0;

    // Priority blends heuristic risk (78%), downstream blast radius (up to 12 pts), and open resident reports (up to 10 pts)
    const downstreamBonus = Math.min(12, traversal.downstreamIds.length * 2.5);
    const reportBonus = Math.min(10, openReportCount * 4);
    const priorityScore = Math.min(
      100,
      Math.round(risk.totalScore * 0.78 + downstreamBonus + reportBonus),
    );

    const reasons: string[] = [];
    if (risk.level === 'Critical' || risk.level === 'High') {
      reasons.push(`${risk.level} composite risk (${risk.totalScore}/100)`);
    }
    if (traversal.downstreamIds.length > 0) {
      reasons.push(`feeds ${traversal.downstreamIds.length} downstream asset${traversal.downstreamIds.length === 1 ? '' : 's'}`);
    }
    if (openReportCount > 0) {
      reasons.push(`${openReportCount} open field report${openReportCount === 1 ? '' : 's'}`);
    }
    if (node.conditionDefectIndex >= 65) {
      reasons.push(`elevated blockage/defect index (${node.conditionDefectIndex}/100)`);
    }
    if (reasons.length === 0) {
      reasons.push('low current stress; retain on routine preventive schedule');
    }

    return {
      rank: 0,
      node,
      risk,
      openReportCount,
      downstreamImpactIds: traversal.downstreamIds,
      priorityScore,
      reasonForPrioritization: reasons.join('; ').replace(/^./, (c) => c.toUpperCase()) + '.',
    };
  });

  items.sort(
    (a, b) =>
      b.priorityScore - a.priorityScore ||
      b.risk.totalScore - a.risk.totalScore ||
      a.node.code.localeCompare(b.node.code),
  );

  return items.map((item, idx) => ({ ...item, rank: idx + 1 }));
}
