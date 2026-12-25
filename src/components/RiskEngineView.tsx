import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DrainageNode, NodeRiskAssessment, RainfallScenario } from '../types/urbixel';
import { RISK_WEIGHTS } from '../engine/riskEngine';
import { RiskText } from './RiskText';
import { AnimatedCounter } from './MotionPrimitives';

export function RiskEngineView({
  locations,
  risks,
  rainfallScenario,
  onSaveScenarioIntensity,
  onUpdateNodeCondition,
}: {
  locations: DrainageNode[];
  risks: Record<string, NodeRiskAssessment>;
  rainfallScenario: RainfallScenario;
  onSaveScenarioIntensity: (mmHr: number) => Promise<void>;
  onUpdateNodeCondition: (nodeId: string, defectIndex: number) => Promise<void>;
}) {
  const [selectedId, setSelectedId] = useState<string>(locations[0]?.id ?? '');
  const [search, setSearch] = useState('');
  const [draftRainfall, setDraftRainfall] = useState<number>(rainfallScenario.intensityMmHr);
  const [savingRainfall, setSavingRainfall] = useState(false);
  const [draftDefect, setDraftDefect] = useState<number | null>(null);
  const [savingNode, setSavingNode] = useState(false);

  const selectedNode = locations.find((l) => l.id === selectedId) ?? locations[0];
  const selectedRisk = selectedNode ? risks[selectedNode.id] : null;

  const filtered = locations
    .filter((loc) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        loc.name.toLowerCase().includes(q) ||
        loc.code.toLowerCase().includes(q) ||
        loc.zone.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => (risks[b.id]?.totalScore ?? 0) - (risks[a.id]?.totalScore ?? 0));

  const factorChartData = selectedRisk
    ? [
        {
          factor: 'Condition',
          weighted: Number((selectedRisk.factors.condition * RISK_WEIGHTS.condition).toFixed(1)),
          raw: selectedRisk.factors.condition,
          max: Math.round(RISK_WEIGHTS.condition * 100),
        },
        {
          factor: 'Rainfall',
          weighted: Number((selectedRisk.factors.rainfall * RISK_WEIGHTS.rainfall).toFixed(1)),
          raw: selectedRisk.factors.rainfall,
          max: Math.round(RISK_WEIGHTS.rainfall * 100),
        },
        {
          factor: 'Geography',
          weighted: Number((selectedRisk.factors.geography * RISK_WEIGHTS.geography).toFixed(1)),
          raw: selectedRisk.factors.geography,
          max: Math.round(RISK_WEIGHTS.geography * 100),
        },
        {
          factor: 'History',
          weighted: Number((selectedRisk.factors.history * RISK_WEIGHTS.history).toFixed(1)),
          raw: selectedRisk.factors.history,
          max: Math.round(RISK_WEIGHTS.history * 100),
        },
        {
          factor: 'Network',
          weighted: Number((selectedRisk.factors.network * RISK_WEIGHTS.network).toFixed(1)),
          raw: selectedRisk.factors.network,
          max: Math.round(RISK_WEIGHTS.network * 100),
        },
      ]
    : [];

  const currentDefectInput = draftDefect ?? selectedNode?.conditionDefectIndex ?? 0;

  async function handleApplyRainfall() {
    setSavingRainfall(true);
    try {
      await onSaveScenarioIntensity(draftRainfall);
    } finally {
      setSavingRainfall(false);
    }
  }

  async function handleSaveCondition() {
    if (!selectedNode) return;
    setSavingNode(true);
    try {
      await onUpdateNodeCondition(selectedNode.id, currentDefectInput);
      setDraftDefect(null);
    } finally {
      setSavingNode(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Transparent Model Specification */}
      <section className="rounded-2xl glass-panel p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#EAF7EF]">Explainable Scoring Formula</h2>
            <p className="text-xs text-[#8EB2A0] mt-1 max-w-3xl leading-relaxed">
              This deterministic heuristic index combines five transparent factors to prioritize drainage maintenance. It is <span className="text-[#DDF2E6] font-medium">not a validated hydrodynamic flood prediction model</span> and does not use live weather feeds or calibrated real-world training data.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <label htmlFor="risk-rain-slider" className="text-xs text-[#B8D8C6] whitespace-nowrap">
              Simulated Rainfall
            </label>
            <input
              id="risk-rain-slider"
              type="range"
              min={0}
              max={100}
              step={2}
              value={draftRainfall}
              onChange={(e) => setDraftRainfall(Number(e.target.value))}
              className="w-28 accent-[#00C781]"
            />
            <span className="font-mono text-xs text-[#75E6B1] tabular-nums w-16 text-right">
              {draftRainfall} mm/hr
            </span>
            <button
              type="button"
              disabled={savingRainfall || draftRainfall === rainfallScenario.intensityMmHr}
              onClick={handleApplyRainfall}
              className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#00C781] to-[#75E6B1] hover:from-[#12DA92] hover:to-[#B7FF4A] text-[#051811] text-xs font-semibold disabled:opacity-40 whitespace-nowrap transition-all"
            >
              {savingRainfall ? 'Saving...' : 'Apply'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-4 border-t border-[#00C781]/12">
          <div>
            <div className="text-xs text-[#8EB2A0]">Condition Defect</div>
            <div className="font-mono text-lg font-semibold text-[#75E6B1] tabular-nums mt-0.5">32%</div>
          </div>
          <div>
            <div className="text-xs text-[#8EB2A0]">Rainfall Intensity</div>
            <div className="font-mono text-lg font-semibold text-[#75E6B1] tabular-nums mt-0.5">24%</div>
          </div>
          <div>
            <div className="text-xs text-[#8EB2A0]">Geographic Terrain</div>
            <div className="font-mono text-lg font-semibold text-[#B7FF4A] tabular-nums mt-0.5">18%</div>
          </div>
          <div>
            <div className="text-xs text-[#8EB2A0]">Historical Incidents</div>
            <div className="font-mono text-lg font-semibold text-[#EAF7EF] tabular-nums mt-0.5">14%</div>
          </div>
          <div>
            <div className="text-xs text-[#8EB2A0]">Network Pressure</div>
            <div className="font-mono text-lg font-semibold text-[#00C781] tabular-nums mt-0.5">12%</div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Ranked Risk Table */}
        <section className="xl:col-span-7 rounded-2xl glass-panel overflow-hidden">
          <div className="px-5 py-4 border-b border-[#00C781]/14 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h2 className="text-base font-semibold text-[#EAF7EF]">Location Risk Ledger</h2>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, name, or zone..."
              aria-label="Filter locations"
              className="px-3 py-1.5 rounded-lg bg-[#071C16] border border-[#00C781]/24 text-xs text-[#EAF7EF] placeholder:text-[#6F9682] focus:outline-none focus:ring-2 focus:ring-[#00C781] w-full sm:w-56"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#00C781]/14 text-xs text-[#8EB2A0]">
                  <th className="py-3 px-5 font-medium">Asset</th>
                  <th className="py-3 px-3 font-medium">Score</th>
                  <th className="py-3 px-3 font-medium">Defect</th>
                  <th className="py-3 px-3 font-medium">Upstream</th>
                  <th className="py-3 px-5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#00C781]/10">
                {filtered.map((loc) => {
                  const r = risks[loc.id];
                  const isSel = selectedNode?.id === loc.id;
                  return (
                    <tr
                      key={loc.id}
                      onClick={() => {
                        setSelectedId(loc.id);
                        setDraftDefect(null);
                      }}
                      className={`cursor-pointer transition-colors ${
                        isSel ? 'bg-[#00C781]/10' : 'hover:bg-[#103024]/30'
                      }`}
                    >
                      <td className="py-3 px-5">
                        <div className="font-medium text-[#EAF7EF]">{loc.name}</div>
                        <div className="text-xs text-[#8EB2A0] font-mono">
                          {loc.code} · {loc.zone.split('·')[0].trim()}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {r ? <RiskText level={r.level} score={r.totalScore} /> : '—'}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-[#B8D8C6] tabular-nums">
                        {loc.conditionDefectIndex}/100
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-[#B8D8C6] tabular-nums">
                        +{r?.upstreamPressurePoints ?? 0} pts
                      </td>
                      <td className="py-3 px-5 text-right text-xs text-[#B8D8C6] whitespace-nowrap">
                        {r?.urgency ?? '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Factor Explanation Detail */}
        <motion.section
          key={selectedNode?.id ?? 'empty'}
          initial={{ opacity: 0.7, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="xl:col-span-5 rounded-2xl glass-panel p-5 space-y-5"
        >
          {selectedNode && selectedRisk ? (
            <>
              <div className="pb-4 border-b border-[#00C781]/12">
                <div className="text-xs font-mono text-[#8EB2A0]">
                  {selectedNode.code} · {selectedNode.zone}
                </div>
                <h2 className="font-display text-lg font-semibold text-[#EAF7EF] mt-0.5">{selectedNode.name}</h2>
                <div className="mt-2 flex items-baseline gap-3">
                  <AnimatedCounter
                    value={selectedRisk.totalScore}
                    className="font-mono text-3xl font-semibold text-[#EAF7EF]"
                  />
                  <RiskText level={selectedRisk.level} />
                </div>
                <p className="text-xs text-[#B8D8C6] mt-2 leading-relaxed">
                  {selectedRisk.explanation}
                </p>
              </div>

              <div>
                <h3 className="text-xs font-medium text-[#8EB2A0] mb-3">
                  Weighted Contribution (points out of 100)
                </h3>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={factorChartData}
                      layout="vertical"
                      margin={{ top: 0, right: 18, left: 10, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(117,230,177,0.1)" horizontal={false} />
                      <XAxis type="number" domain={[0, 35]} tick={{ fill: '#8EB2A0', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis type="category" dataKey="factor" width={72} tick={{ fill: '#CBE5D6', fontSize: 12 }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0B241B',
                          borderColor: 'rgba(117,230,177,0.22)',
                          borderRadius: '8px',
                          color: '#EAF7EF',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="weighted" name="Weighted Points" fill="#00C781" radius={[0, 4, 4, 0]} maxBarSize={20} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-[#00C781]/14">
                <h3 className="text-xs font-medium text-[#8EB2A0]">Primary Contributing Factors</h3>
                <ul className="space-y-1 text-xs text-[#DDF2E6]">
                  {selectedRisk.contributingFactors.map((f, i) => (
                    <li key={i}>• {f}</li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2 pt-3 border-t border-[#00C781]/14">
                <h3 className="text-xs font-medium text-[#8EB2A0]">Recommended Action</h3>
                <p className="text-xs text-[#75E6B1] leading-relaxed">
                  {selectedRisk.recommendedAction}
                </p>
              </div>

              <div className="space-y-2.5 pt-3 border-t border-[#00C781]/14">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="node-defect-slider" className="text-xs font-medium text-[#B8D8C6]">
                    Update Observed Condition Defect
                  </label>
                  <span className="font-mono text-xs text-[#75E6B1] tabular-nums">
                    {currentDefectInput}/100
                  </span>
                </div>
                <input
                  id="node-defect-slider"
                  type="range"
                  min={0}
                  max={100}
                  value={currentDefectInput}
                  onChange={(e) => setDraftDefect(Number(e.target.value))}
                  className="w-full accent-[#00C781]"
                />
                <button
                  type="button"
                  disabled={savingNode || currentDefectInput === selectedNode.conditionDefectIndex}
                  onClick={handleSaveCondition}
                  className="w-full py-2 px-4 rounded-lg bg-[#103024] hover:bg-[#1A4D3B] text-xs font-medium text-[#EAF7EF] border border-[#00C781]/20 transition-colors disabled:opacity-40"
                >
                  {savingNode ? 'Persisting condition...' : 'Save Condition Update'}
                </button>
              </div>
            </>
          ) : null}
        </motion.section>
      </div>
    </div>
  );
}
