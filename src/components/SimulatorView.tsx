import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownRight, RotateCcw, Save } from 'lucide-react';
import type {
  DrainageEdge,
  DrainageNode,
  InterventionSelection,
  InterventionType,
  RainfallScenario,
} from '../types/urbixel';
import {
  INTERVENTION_CATALOG,
  runInterventionSimulation,
} from '../engine/simulatorEngine';
import { RiskText } from './RiskText';
import { AnimatedCounter, TiltGlassCard } from './MotionPrimitives';

const PRESET_BUNDLES: Array<{
  id: string;
  label: string;
  description: string;
  items: InterventionSelection[];
}> = [
  {
    id: 'upper-basin',
    label: 'Clear Upper Basin',
    description: 'Clean DRN-101 & DRN-102 grates and repair DRN-103 convergence culvert.',
    items: [
      { nodeId: 'node-n1', type: 'clean_drain' },
      { nodeId: 'node-n2', type: 'clean_drain' },
      { nodeId: 'node-n3', type: 'repair_section' },
    ],
  },
  {
    id: 'underpass-corridor',
    label: 'Fix Underpass Corridor',
    description: 'Upgrade DRN-106 subway junction and repair DRN-111 rail yard wall.',
    items: [
      { nodeId: 'node-n6', type: 'upgrade_capacity' },
      { nodeId: 'node-n11', type: 'repair_section' },
    ],
  },
  {
    id: 'hospital-protection',
    label: 'Protect Hospital Route',
    description: 'Clean DRN-105 feeder, repair DRN-109 hospital culvert, and clean DRN-110 basin.',
    items: [
      { nodeId: 'node-n5', type: 'clean_drain' },
      { nodeId: 'node-n9', type: 'repair_section' },
      { nodeId: 'node-n10', type: 'clean_drain' },
    ],
  },
];

export function SimulatorView({
  locations,
  edges,
  rainfallScenario,
  preselectedNodeId,
  onSaveSimulationPlan,
}: {
  locations: DrainageNode[];
  edges: DrainageEdge[];
  rainfallScenario: RainfallScenario;
  preselectedNodeId: string | null;
  onSaveSimulationPlan: (title: string, detail: string, primaryNodeId: string | null) => Promise<void>;
}) {
  const [selectedMap, setSelectedMap] = useState<Record<string, InterventionType>>(() =>
    preselectedNodeId ? { [preselectedNodeId]: 'clean_drain' } : { 'node-n1': 'clean_drain', 'node-n3': 'repair_section' },
  );
  const [savingPlan, setSavingPlan] = useState(false);

  useEffect(() => {
    if (preselectedNodeId) {
      setSelectedMap((prev) => ({
        ...prev,
        [preselectedNodeId]: prev[preselectedNodeId] ?? 'clean_drain',
      }));
    }
  }, [preselectedNodeId]);

  const interventions: InterventionSelection[] = useMemo(
    () =>
      Object.entries(selectedMap).map(([nodeId, type]) => ({
        nodeId,
        type,
      })),
    [selectedMap],
  );

  const result = useMemo(
    () =>
      runInterventionSimulation(
        locations,
        edges,
        rainfallScenario.intensityMmHr,
        interventions,
      ),
    [locations, edges, rainfallScenario.intensityMmHr, interventions],
  );

  const chartData = useMemo(
    () =>
      result.nodes
        .filter((n) => n.interventionApplied || n.scoreDelta < 0 || n.baselineRank <= 6)
        .slice(0, 8)
        .map((n) => ({
          code: n.code,
          Baseline: n.baselineScore,
          Simulated: n.simulatedScore,
        })),
    [result.nodes],
  );

  function toggleNode(nodeId: string) {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (next[nodeId]) {
        delete next[nodeId];
      } else {
        next[nodeId] = 'clean_drain';
      }
      return next;
    });
  }

  function changeType(nodeId: string, type: InterventionType) {
    setSelectedMap((prev) => ({ ...prev, [nodeId]: type }));
  }

  function applyBundle(items: InterventionSelection[]) {
    const next: Record<string, InterventionType> = {};
    for (const item of items) {
      next[item.nodeId] = item.type;
    }
    setSelectedMap(next);
  }

  async function handleLogPlan() {
    if (interventions.length === 0) return;
    setSavingPlan(true);
    try {
      const summaryCodes = interventions
        .map((i) => locations.find((l) => l.id === i.nodeId)?.code ?? i.nodeId)
        .join(', ');
      await onSaveSimulationPlan(
        `Simulated plan: ${interventions.length} asset${interventions.length === 1 ? '' : 's'}`,
        `Assets [${summaryCodes}] under ${rainfallScenario.intensityMmHr} mm/hr scenario. Est. network avg delta ${result.averageDelta} pts; ${result.indirectlyImprovedCount} downstream node(s) indirectly relieved.`,
        interventions[0].nodeId,
      );
    } finally {
      setSavingPlan(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Before vs After Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <TiltGlassCard className="p-5">
          <div className="text-xs text-[#8EB2A0]">Network Avg Risk</div>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="font-mono text-2xl text-[#6F9682] line-through tabular-nums">
              {result.baselineAverageScore}
            </span>
            <AnimatedCounter
              value={result.simulatedAverageScore}
              decimals={1}
              className="font-mono text-3xl font-semibold text-[#EAF7EF]"
            />
          </div>
          <div className="mt-2 text-xs text-[#00C781] font-mono tabular-nums flex items-center gap-1">
            <ArrowDownRight className="h-3.5 w-3.5" />
            {result.averageDelta > 0 ? `+${result.averageDelta}` : result.averageDelta} pts estimated delta
          </div>
        </TiltGlassCard>

        <TiltGlassCard className="p-5">
          <div className="text-xs text-[#8EB2A0]">Critical & High Nodes</div>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="font-mono text-2xl text-[#6F9682] line-through tabular-nums">
              {result.baselineCriticalOrHigh}
            </span>
            <AnimatedCounter
              value={result.simulatedCriticalOrHigh}
              className="font-mono text-3xl font-semibold text-[#EAF7EF]"
            />
          </div>
          <div className="mt-2 text-xs text-[#00C781]/90 tabular-nums">
            {result.baselineCriticalOrHigh - result.simulatedCriticalOrHigh} reduced from high tier
          </div>
        </TiltGlassCard>

        <TiltGlassCard className="p-5">
          <div className="text-xs text-[#8EB2A0]">Cascade Reach</div>
          <div className="mt-2">
            <AnimatedCounter
              value={result.totalAffectedCount}
              className="font-mono text-3xl font-semibold text-[#75E6B1]"
            />
          </div>
          <div className="mt-2 text-xs text-[#8EB2A0] tabular-nums">
            {result.directlyModifiedCount} direct · {result.indirectlyImprovedCount} downstream relieved
          </div>
        </TiltGlassCard>

        <TiltGlassCard className="p-5">
          <div className="text-xs text-[#8EB2A0]">Est. Field Effort</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <AnimatedCounter
              value={result.estimatedFieldEffortHours}
              className="font-mono text-3xl font-semibold text-[#EAF7EF]"
            />
            <span className="text-sm font-normal text-[#8EB2A0]">hrs</span>
          </div>
          <div className="mt-2 text-xs text-[#8EB2A0]">
            Simulated crew planning estimate
          </div>
        </TiltGlassCard>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Intervention Configurator */}
        <section className="xl:col-span-5 rounded-2xl glass-panel p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[#EAF7EF]">Configure Interventions</h2>
              <p className="text-xs text-[#8EB2A0] mt-0.5">
                Select one or multiple connected nodes to simulate maintenance impact.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedMap({})}
              className="p-2 text-[#8EB2A0] hover:text-[#B7FF4A] rounded-xl border border-[#00C781]/18 bg-[#061712]/75 transition-colors"
              aria-label="Clear selected interventions"
              title="Clear all selections"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-[#8EB2A0]">Scenario Bundles</div>
            <div className="grid grid-cols-1 gap-2">
              {PRESET_BUNDLES.map((bundle) => (
                <button
                  key={bundle.id}
                  type="button"
                  onClick={() => applyBundle(bundle.items)}
                  className="text-left px-3.5 py-2.5 rounded-xl bg-[#061712]/70 hover:bg-[#00C781]/10 border border-[#00C781]/14 hover:border-[#00C781]/35 transition-colors"
                >
                  <div className="text-xs font-semibold text-[#75E6B1]">{bundle.label}</div>
                  <div className="text-[11px] text-[#8EB2A0] mt-0.5">{bundle.description}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-[#00C781]/14 pt-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-[#B8D8C6]">
                Network Assets ({interventions.length} selected)
              </span>
              <span className="text-[11px] font-mono text-[#6F9682]">
                {rainfallScenario.intensityMmHr} mm/hr
              </span>
            </div>

            <div className="max-h-[380px] overflow-y-auto divide-y divide-[#00C781]/10 pr-1">
              {locations.map((node) => {
                const activeType = selectedMap[node.id];
                const isSelected = Boolean(activeType);
                return (
                  <div key={node.id} className="py-2.5 flex flex-col gap-2">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleNode(node.id)}
                        className="mt-1 h-4 w-4 rounded border-[#2D5947] accent-[#00C781]"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-[#EAF7EF] truncate">
                          {node.code} — {node.name}
                        </span>
                        <span className="block text-[11px] text-[#8EB2A0] font-mono tabular-nums">
                          Defect {node.conditionDefectIndex}/100 · {node.zone.split('·')[0].trim()}
                        </span>
                      </span>
                    </label>
                    {isSelected ? (
                      <select
                        aria-label={`Intervention type for ${node.code}`}
                        value={activeType}
                        onChange={(e) => changeType(node.id, e.target.value as InterventionType)}
                        className="ml-6 px-2.5 py-1.5 rounded-lg bg-[#071C16] border border-[#00C781]/35 text-xs text-[#EAF7EF] focus:outline-none focus:ring-2 focus:ring-[#00C781]"
                      >
                        {Object.values(INTERVENTION_CATALOG).map((opt) => (
                          <option key={opt.type} value={opt.type}>
                            {opt.label} (~{opt.estimatedHours} hrs)
                          </option>
                        ))}
                      </select>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            disabled={interventions.length === 0 || savingPlan}
            onClick={handleLogPlan}
            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#00C781] to-[#75E6B1] hover:from-[#12DA92] hover:to-[#B7FF4A] text-[#051811] text-sm font-semibold shadow-[0_0_24px_-6px_rgba(0,199,129,0.6)] transition-all disabled:opacity-40 flex items-center justify-center gap-2"
          >
            <Save className="h-4 w-4" />
            {savingPlan ? 'Saving plan...' : 'Log Simulated Plan to Activity Feed'}
          </button>
        </section>

        {/* Right: Before/After Chart & Rank Shift Table */}
        <section className="xl:col-span-7 space-y-6">
          <div className="rounded-2xl glass-panel p-5 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#EAF7EF]">Before vs. After Estimated Risk</h2>
              <p className="text-xs text-[#8EB2A0] mt-0.5">
                Comparing baseline scores against post-intervention estimates including propagated downstream relief
              </p>
            </div>

            {/* Animated Network Risk Reduction Bar */}
            <div className="rounded-xl bg-[#061712]/75 border border-[#00C781]/14 p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#B8D8C6] font-medium">Network Average Risk Shift</span>
                <span className="font-mono text-[#00C781] tabular-nums">
                  {result.baselineAverageScore} → {result.simulatedAverageScore} ({result.averageDelta} pts)
                </span>
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <span className="w-16 text-[11px] text-[#8EB2A0]">Baseline</span>
                  <div className="flex-1 h-2 rounded-full bg-[#113326]/90 overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${result.baselineAverageScore}%` }}
                      transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                      className="h-full rounded-full bg-slate-500"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="w-16 text-[11px] text-[#75E6B1]">Simulated</span>
                  <div className="flex-1 h-2 rounded-full bg-[#113326]/90 overflow-hidden">
                    <motion.div
                      initial={{ width: `${result.baselineAverageScore}%` }}
                      animate={{ width: `${result.simulatedAverageScore}%` }}
                      transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
                      className="h-full rounded-full bg-gradient-to-r from-[#00C781] to-[#B7FF4A] shadow-[0_0_12px_rgba(52,211,153,0.5)]"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} barGap={6} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(117,230,177,0.1)" vertical={false} />
                  <XAxis dataKey="code" tick={{ fill: '#CBE5D6', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fill: '#8EB2A0', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#071C16',
                      borderColor: 'rgba(117,230,177,0.28)',
                      borderRadius: '10px',
                      color: '#EAF7EF',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: '#8EB2A0' }} />
                  <Bar dataKey="Baseline" fill="#2F5243" radius={[4, 4, 0, 0]} maxBarSize={26} />
                  <Bar dataKey="Simulated" fill="#00C781" radius={[4, 4, 0, 0]} maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl glass-panel overflow-hidden">
            <div className="px-5 py-4 border-b border-[#00C781]/12">
              <h2 className="font-display text-base font-semibold text-[#EAF7EF]">Priority Rank Shifts & Downstream Impact</h2>
              <p className="text-xs text-[#8EB2A0] mt-0.5">
                All nodes ranked by simulated score reduction
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#00C781]/12 text-xs text-[#8EB2A0]">
                    <th className="py-3 px-5 font-medium min-w-[180px]">Location</th>
                    <th className="py-3 px-3 font-medium">Intervention</th>
                    <th className="py-3 px-3 font-medium">Before → After</th>
                    <th className="py-3 px-3 font-medium">Rank Shift</th>
                    <th className="py-3 px-5 font-medium text-right">Cascade Relief</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#00C781]/10">
                  {result.nodes.map((row) => (
                    <tr
                      key={row.nodeId}
                      className={row.scoreDelta < 0 ? 'bg-[#00C781]/[0.04]' : 'hover:bg-[#00C781]/[0.03]'}
                    >
                      <td className="py-3 px-5 whitespace-nowrap">
                        <div className="font-medium text-[#EAF7EF]">{row.name}</div>
                        <div className="text-xs font-mono text-[#8EB2A0]">{row.code}</div>
                      </td>
                      <td className="py-3 px-3 text-xs text-[#B8D8C6] whitespace-nowrap">
                        {row.interventionApplied
                          ? INTERVENTION_CATALOG[row.interventionApplied].shortLabel
                          : row.scoreDelta < 0
                            ? 'Indirect effect'
                            : 'None'}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-xs">
                        <span className="font-mono text-[#8EB2A0] tabular-nums">
                          {row.baselineScore}
                        </span>
                        <span className="mx-1.5 text-[#6F9682]">→</span>
                        <RiskText level={row.simulatedLevel} score={row.simulatedScore} />
                        {row.scoreDelta !== 0 ? (
                          <span className="ml-1.5 font-mono text-[#00C781] tabular-nums">
                            ({row.scoreDelta})
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs tabular-nums whitespace-nowrap text-[#B8D8C6]">
                        #{row.baselineRank} → #{row.simulatedRank}
                      </td>
                      <td className="py-3 px-5 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        {row.indirectCascadeReduction > 0 ? (
                          <span className="text-[#00C781]">-{row.indirectCascadeReduction} pts upstream</span>
                        ) : (
                          <span className="text-[#6F9682]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-2xl glass-panel p-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-[#EAF7EF]">Simulated Assumptions & Formulas</h3>
            <ul className="space-y-1.5 text-xs text-[#B8D8C6] leading-relaxed">
              {result.assumptions.map((line, i) => (
                <li key={i}>• {line}</li>
              ))}
            </ul>
            <div className="pt-3 border-t border-[#00C781]/12 space-y-1 font-mono text-[11px] text-[#75E6B1]/90">
              {result.formulas.map((f, i) => (
                <div key={i}>{f}</div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
