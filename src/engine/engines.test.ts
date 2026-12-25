import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDependencyGraph,
  calculateNetworkMetrics,
  topologicalOrder,
  traceNodeDependencies,
} from './dependencyEngine';
import {
  assessNetworkRisk,
  classifyRisk,
  normalizeRainfallIntensity,
} from './riskEngine';
import { runInterventionSimulation } from './simulatorEngine';
import { buildMaintenancePriorityQueue } from './maintenanceEngine';
import { SEED_EDGES, SEED_NODES, SEED_REPORTS } from '../data/seedData';
import type { DrainageEdge, DrainageNode } from '../types/urbixel';

test('risk classification thresholds are monotonic and bounded', () => {
  assert.equal(classifyRisk(80), 'Critical');
  assert.equal(classifyRisk(75), 'Critical');
  assert.equal(classifyRisk(74), 'High');
  assert.equal(classifyRisk(55), 'High');
  assert.equal(classifyRisk(54), 'Moderate');
  assert.equal(classifyRisk(35), 'Moderate');
  assert.equal(classifyRisk(34), 'Low');
  assert.equal(normalizeRainfallIntensity(0), 0);
  assert.equal(normalizeRainfallIntensity(120), 100);
});

test('higher rainfall increases risk scores across the drainage network', () => {
  const dry = assessNetworkRisk(SEED_NODES, SEED_EDGES, 0);
  const storm = assessNetworkRisk(SEED_NODES, SEED_EDGES, 65);

  for (const node of SEED_NODES) {
    assert.ok(
      storm[node.id].totalScore > dry[node.id].totalScore,
      `Expected ${node.id} risk to rise under storm rainfall`,
    );
    assert.ok(storm[node.id].totalScore >= 0 && storm[node.id].totalScore <= 100);
  }
});

test('dependency graph safely handles downstream traversal and cycles', () => {
  const graph = buildDependencyGraph(SEED_NODES, SEED_EDGES);
  const fromN1 = traceNodeDependencies('node-n1', graph);
  assert.ok(fromN1.downstreamIds.includes('node-n3'));
  assert.ok(fromN1.downstreamIds.includes('node-n6'));
  assert.ok(fromN1.downstreamIds.includes('node-n14'));
  assert.equal(fromN1.upstreamIds.length, 0);
  assert.equal(fromN1.hasCycleDetected, false);

  // Explicit cycle check
  const cyclicEdges: DrainageEdge[] = [
    { id: 'c1', fromNodeId: 'a', toNodeId: 'b', lengthMeters: 100, pipeDiameterMm: 600, slopePercent: 0.5, isSimulated: true },
    { id: 'c2', fromNodeId: 'b', toNodeId: 'a', lengthMeters: 100, pipeDiameterMm: 600, slopePercent: 0.5, isSimulated: true },
  ];
  const cyclicNodes: DrainageNode[] = [
    { ...SEED_NODES[0], id: 'a', code: 'A' },
    { ...SEED_NODES[1], id: 'b', code: 'B' },
  ];
  const cyclicGraph = buildDependencyGraph(cyclicNodes, cyclicEdges);
  const cyclicTrace = traceNodeDependencies('a', cyclicGraph);
  assert.equal(cyclicTrace.hasCycleDetected, true);
  assert.deepEqual(cyclicTrace.downstreamIds, ['b']);
  assert.equal(topologicalOrder(cyclicNodes, cyclicEdges).length, 2);
});

test('upstream blockage raises downstream network stress and cleaning creates cascade relief', () => {
  const sim = runInterventionSimulation(SEED_NODES, SEED_EDGES, 56, [
    { nodeId: 'node-n1', type: 'clean_drain' },
    { nodeId: 'node-n3', type: 'repair_section' },
  ]);

  assert.equal(sim.directlyModifiedCount, 2);
  assert.ok(sim.simulatedAverageScore < sim.baselineAverageScore);
  assert.ok(sim.indirectlyImprovedCount > 0, 'Expected downstream cascade improvement');

  const n1 = sim.nodes.find((n) => n.nodeId === 'node-n1')!;
  const n6 = sim.nodes.find((n) => n.nodeId === 'node-n6')!;
  assert.ok(n1.scoreDelta < 0);
  assert.ok(n6.indirectCascadeReduction > 0, 'Expected DRN-106 upstream stress to drop');
  assert.ok(sim.estimatedFieldEffortHours > 0);
});

test('maintenance queue ranks all nodes deterministically with explanations', () => {
  const queue = buildMaintenancePriorityQueue(SEED_NODES, SEED_EDGES, SEED_REPORTS, 56);
  assert.equal(queue.length, SEED_NODES.length);
  for (let i = 1; i < queue.length; i += 1) {
    assert.ok(queue[i - 1].priorityScore >= queue[i].priorityScore);
    assert.equal(queue[i].rank, i + 1);
    assert.ok(queue[i].reasonForPrioritization.length > 10);
  }
  const metrics = calculateNetworkMetrics(SEED_NODES, SEED_EDGES);
  assert.equal(metrics.totalNodes, SEED_NODES.length);
  assert.ok(metrics.maxDownstreamReach >= 3);
});
