import type { DrainageEdge, DrainageNode } from '../types/urbixel';

export interface DependencyGraph {
  adjacency: Map<string, string[]>;
  reverseAdjacency: Map<string, string[]>;
  nodesById: Map<string, DrainageNode>;
  edgesByPair: Map<string, DrainageEdge>;
}

export interface ImpactTraversalResult {
  rootNodeId: string;
  downstreamIds: string[];
  downstreamLevels: Map<string, number>;
  upstreamIds: string[];
  upstreamLevels: Map<string, number>;
  directOutflowIds: string[];
  directInflowIds: string[];
  hasCycleDetected: boolean;
}

export function buildDependencyGraph(
  nodes: DrainageNode[],
  edges: DrainageEdge[],
): DependencyGraph {
  const adjacency = new Map<string, string[]>();
  const reverseAdjacency = new Map<string, string[]>();
  const nodesById = new Map<string, DrainageNode>();
  const edgesByPair = new Map<string, DrainageEdge>();

  for (const node of nodes) {
    nodesById.set(node.id, node);
    adjacency.set(node.id, []);
    reverseAdjacency.set(node.id, []);
  }

  for (const edge of edges) {
    if (!nodesById.has(edge.fromNodeId) || !nodesById.has(edge.toNodeId)) {
      continue;
    }
    const out = adjacency.get(edge.fromNodeId)!;
    if (!out.includes(edge.toNodeId)) {
      out.push(edge.toNodeId);
    }
    const inc = reverseAdjacency.get(edge.toNodeId)!;
    if (!inc.includes(edge.fromNodeId)) {
      inc.push(edge.fromNodeId);
    }
    edgesByPair.set(`${edge.fromNodeId}->${edge.toNodeId}`, edge);
  }

  return { adjacency, reverseAdjacency, nodesById, edgesByPair };
}

function bfsLevels(
  startId: string,
  neighborsMap: Map<string, string[]>,
): { ids: string[]; levels: Map<string, number>; cycleDetected: boolean } {
  const levels = new Map<string, number>();
  const visited = new Set<string>([startId]);
  const queue: Array<{ id: string; depth: number }> = [{ id: startId, depth: 0 }];
  const ids: string[] = [];
  let cycleDetected = false;

  while (queue.length > 0) {
    const current = queue.shift()!;
    const neighbors = neighborsMap.get(current.id) ?? [];
    for (const nextId of neighbors) {
      if (nextId === startId) {
        cycleDetected = true;
        continue;
      }
      if (!visited.has(nextId)) {
        visited.add(nextId);
        const nextDepth = current.depth + 1;
        levels.set(nextId, nextDepth);
        ids.push(nextId);
        queue.push({ id: nextId, depth: nextDepth });
      }
    }
  }

  return { ids, levels, cycleDetected };
}

export function traceNodeDependencies(
  nodeId: string,
  graph: DependencyGraph,
): ImpactTraversalResult {
  const downstream = bfsLevels(nodeId, graph.adjacency);
  const upstream = bfsLevels(nodeId, graph.reverseAdjacency);

  return {
    rootNodeId: nodeId,
    downstreamIds: downstream.ids,
    downstreamLevels: downstream.levels,
    upstreamIds: upstream.ids,
    upstreamLevels: upstream.levels,
    directOutflowIds: graph.adjacency.get(nodeId) ?? [],
    directInflowIds: graph.reverseAdjacency.get(nodeId) ?? [],
    hasCycleDetected: downstream.cycleDetected || upstream.cycleDetected,
  };
}

/**
 * Returns nodes in approximate upstream-to-downstream order using Kahn's algorithm.
 * Falls back gracefully by appending remaining nodes if a cycle exists.
 */
export function topologicalOrder(nodes: DrainageNode[], edges: DrainageEdge[]): string[] {
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();

  for (const n of nodes) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
  }

  for (const e of edges) {
    if (!inDegree.has(e.fromNodeId) || !inDegree.has(e.toNodeId)) continue;
    adj.get(e.fromNodeId)!.push(e.toNodeId);
    inDegree.set(e.toNodeId, (inDegree.get(e.toNodeId) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }

  const ordered: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    ordered.push(id);
    for (const next of adj.get(id) ?? []) {
      const nextDeg = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg === 0) queue.push(next);
    }
  }

  for (const n of nodes) {
    if (!ordered.includes(n.id)) {
      ordered.push(n.id);
    }
  }

  return ordered;
}

export function explainUpstreamInfluence(
  sourceNode: DrainageNode,
  targetNode: DrainageNode,
  depth: number,
): string {
  const hopLabel = depth === 1 ? 'directly feeds into' : `feeds ${depth} hops upstream of`;
  const severityPhrase =
    sourceNode.conditionDefectIndex >= 65
      ? 'Severe blockage or structural restriction'
      : sourceNode.conditionDefectIndex >= 40
        ? 'Partial flow restriction'
        : 'Minor accumulated resistance';

  return `${severityPhrase} at ${sourceNode.code} (${sourceNode.name}) ${hopLabel} ${targetNode.code} (${targetNode.name}), increasing hydraulic backup pressure and surge debris load during heavy runoff.`;
}

export function calculateNetworkMetrics(nodes: DrainageNode[], edges: DrainageEdge[]) {
  const graph = buildDependencyGraph(nodes, edges);
  let maxDownstream = 0;
  let criticalHubId: string | null = null;
  let outfallCount = 0;
  let headwaterCount = 0;

  for (const node of nodes) {
    const impact = traceNodeDependencies(node.id, graph);
    if (impact.downstreamIds.length > maxDownstream) {
      maxDownstream = impact.downstreamIds.length;
      criticalHubId = node.id;
    }
    if (impact.directOutflowIds.length === 0) outfallCount += 1;
    if (impact.directInflowIds.length === 0) headwaterCount += 1;
  }

  return {
    totalNodes: nodes.length,
    totalEdges: edges.length,
    maxDownstreamReach: maxDownstream,
    criticalHubId,
    outfallCount,
    headwaterCount,
  };
}
