import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { motion } from 'framer-motion';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import type {
  AppView,
  DrainageEdge,
  DrainageNode,
  IssueReport,
  MaintenanceActivity,
  MaintenancePriorityItem,
  NodeRiskAssessment,
  RainfallScenario,
} from '../types/urbixel';
import { formatTimestamp, riskColorHex } from '../lib/formatters';
import { RiskText } from './RiskText';
import { AnimatedCounter, TiltGlassCard } from './MotionPrimitives';

function MiniCityMap({
  locations,
  edges,
  risks,
  onSelectNode,
}: {
  locations: DrainageNode[];
  edges: DrainageEdge[];
  risks: Record<string, NodeRiskAssessment>;
  onSelectNode: (nodeId: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current, {
      center: [13.0518, 80.2428],
      zoom: 13,
      zoomControl: false,
      attributionControl: true,
      scrollWheelZoom: false,
    });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 18,
      className: 'urbixel-osm-tiles',
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    if (locations.length > 0) {
      map.fitBounds(L.latLngBounds(locations.map((n) => [n.lat, n.lng] as [number, number])).pad(0.18));
    }

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const group = layerRef.current;
    if (!group) return;
    group.clearLayers();
    const byId = new Map(locations.map((l) => [l.id, l]));

    for (const edge of edges) {
      const a = byId.get(edge.fromNodeId);
      const b = byId.get(edge.toNodeId);
      if (!a || !b) continue;
      L.polyline(
        [
          [a.lat, a.lng],
          [b.lat, b.lng],
        ],
        {
          color: '#00C781',
          weight: 2,
          opacity: 0.55,
          className: 'urbixel-flow-line-slow',
        },
      ).addTo(group);
    }

    for (const loc of locations) {
      const r = risks[loc.id];
      const color = r ? riskColorHex(r.level) : '#00C781';
      const icon = L.divIcon({
        className: '',
        html: `<div class="urbixel-marker-root" style="--marker-color:${color}">
          ${r?.level === 'Critical' || r?.level === 'High' ? '<span class="urbixel-marker-pulse"></span>' : ''}
          <span class="urbixel-marker-core" style="width:10px;height:10px;"></span>
        </div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });
      L.marker([loc.lat, loc.lng], { icon })
        .bindTooltip(`<strong>${loc.code}</strong> · ${r?.totalScore ?? 0}/100 (${r?.level ?? 'Low'})`, {
          direction: 'top',
          offset: [0, -8],
        })
        .on('click', () => onSelectNode(loc.id))
        .addTo(group);
    }
  }, [locations, edges, risks, onSelectNode]);

  return <div ref={ref} className="h-full w-full" />;
}

export function CommandCenterView({
  locations,
  edges,
  risks,
  reports,
  activities,
  priorityQueue,
  rainfallScenario,
  onNavigate,
  onSelectNodeOnMap,
  onJumpToSimulator,
}: {
  locations: DrainageNode[];
  edges: DrainageEdge[];
  risks: Record<string, NodeRiskAssessment>;
  reports: IssueReport[];
  activities: MaintenanceActivity[];
  priorityQueue: MaintenancePriorityItem[];
  rainfallScenario: RainfallScenario;
  onNavigate: (view: AppView) => void;
  onSelectNodeOnMap: (nodeId: string) => void;
  onJumpToSimulator: (nodeId: string) => void;
}) {
  const assessed = locations.map((l) => risks[l.id]).filter(Boolean);
  const criticalCount = assessed.filter((r) => r.level === 'Critical').length;
  const highCount = assessed.filter((r) => r.level === 'High').length;
  const moderateCount = assessed.filter((r) => r.level === 'Moderate').length;
  const lowCount = assessed.filter((r) => r.level === 'Low').length;
  const openReports = reports.filter((r) => r.status !== 'Resolved').length;
  const avgDefect = locations.length
    ? Math.round(locations.reduce((s, l) => s + l.conditionDefectIndex, 0) / locations.length)
    : 0;
  const avgRisk = assessed.length
    ? Math.round(assessed.reduce((s, r) => s + r.totalScore, 0) / assessed.length)
    : 0;

  const distributionData = [
    { name: 'Critical', value: criticalCount, color: riskColorHex('Critical') },
    { name: 'High', value: highCount, color: riskColorHex('High') },
    { name: 'Moderate', value: moderateCount, color: riskColorHex('Moderate') },
    { name: 'Low', value: lowCount, color: '#00C781' },
  ];

  const zoneTotals = new Map<string, { sum: number; count: number; defectSum: number }>();
  for (const loc of locations) {
    const shortZone = loc.zone.split('·')[0].trim();
    const cur = zoneTotals.get(shortZone) ?? { sum: 0, count: 0, defectSum: 0 };
    cur.sum += risks[loc.id]?.totalScore ?? 0;
    cur.defectSum += loc.conditionDefectIndex;
    cur.count += 1;
    zoneTotals.set(shortZone, cur);
  }
  const zoneChartData = Array.from(zoneTotals.entries()).map(([zone, vals]) => ({
    zone,
    risk: Math.round(vals.sum / Math.max(1, vals.count)),
    defect: Math.round(vals.defectSum / Math.max(1, vals.count)),
  }));

  const kpis = [
    {
      label: 'Monitored Locations',
      value: locations.length,
      unit: '',
      sub: `Avg defect ${avgDefect}/100 · Simulated`,
      accent: 'text-[#EAF7EF]',
    },
    {
      label: 'Critical & High Risk',
      value: criticalCount + highCount,
      unit: '',
      sub: `${criticalCount} Critical · ${highCount} High`,
      accent: 'text-rose-300',
    },
    {
      label: 'Open Field Reports',
      value: openReports,
      unit: '',
      sub: `${reports.length} logged · Avg risk ${avgRisk}/100`,
      accent: 'text-[#B7FF4A]',
    },
    {
      label: 'Rainfall Scenario',
      value: rainfallScenario.intensityMmHr,
      unit: ' mm/hr',
      sub: `${rainfallScenario.label} · Simulated preset`,
      accent: 'text-[#75E6B1]',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Staggered Floating Glass KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5" aria-label="Key infrastructure metrics">
        {kpis.map((kpi, idx) => (
          <motion.div
            key={kpi.label}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: idx * 0.06, ease: [0.16, 1, 0.3, 1] }}
          >
            <TiltGlassCard intensity={5} className="p-5 h-full">
              <div className="text-xs font-medium text-[#8EB2A0]">{kpi.label}</div>
              <div className={`mt-2 font-mono text-3xl font-bold ${kpi.accent}`}>
                <AnimatedCounter value={kpi.value} suffix={kpi.unit} />
              </div>
              <div className="mt-2 text-xs text-[#8EB2A0] tabular-nums">{kpi.sub}</div>
            </TiltGlassCard>
          </motion.div>
        ))}
      </section>

      {/* Live Digital Twin Mini Map + Risk Distribution */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
          className="xl:col-span-7 glass-panel rounded-2xl overflow-hidden flex flex-col"
        >
          <div className="px-5 py-4 border-b border-[#00C781]/12 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#EAF7EF]">Basin Spatial Preview</h2>
              <p className="text-xs text-[#8EB2A0] mt-0.5">
                Interactive drainage nodes with glowing risk halos and flowing conduit links
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('map')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#75E6B1] hover:text-[#B7FF4A] whitespace-nowrap shrink-0"
            >
              Expand map
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="h-[300px] lg:h-[320px] w-full relative">
            <MiniCityMap
              locations={locations}
              edges={edges}
              risks={risks}
              onSelectNode={onSelectNodeOnMap}
            />
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="xl:col-span-5 glass-panel rounded-2xl p-5 flex flex-col"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#EAF7EF]">Risk Distribution</h2>
              <p className="text-xs text-[#8EB2A0] mt-0.5">
                Assets grouped by composite heuristic risk level
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('risk')}
              className="text-xs font-medium text-[#75E6B1] hover:text-[#B7FF4A] whitespace-nowrap shrink-0 inline-flex items-center gap-1"
            >
              Model
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-2 h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={distributionData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={54}
                  outerRadius={82}
                  paddingAngle={3}
                  stroke="#071C16"
                  strokeWidth={2}
                >
                  {distributionData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'rgba(8,29,22, 0.94)',
                    borderColor: 'rgba(0,199,129,0.28)',
                    borderRadius: '10px',
                    color: '#EAF7EF',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-auto grid grid-cols-4 gap-3 pt-4 border-t border-[#00C781]/12">
            {distributionData.map((item) => (
              <div key={item.name} className="space-y-0.5">
                <div className="text-[11px] text-[#8EB2A0]">{item.name}</div>
                <div className="font-mono text-lg font-bold tabular-nums" style={{ color: item.color }}>
                  <AnimatedCounter value={item.value} />
                </div>
              </div>
            ))}
          </div>
        </motion.div>
      </section>

      {/* Zone Chart + Priority Queue + Activity */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-6">
          <div className="glass-panel rounded-2xl p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-[#EAF7EF]">Zone Condition vs. Risk Index</h2>
                <p className="text-xs text-[#8EB2A0] mt-0.5">
                  Sub-catchment defect severity compared with composite storm risk
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('simulator')}
                className="text-xs font-medium text-[#75E6B1] hover:text-[#B7FF4A] whitespace-nowrap shrink-0 inline-flex items-center gap-1"
              >
                Simulate fixes
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-4 h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={zoneChartData} barGap={6} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(117,230,177,0.1)" vertical={false} />
                  <XAxis dataKey="zone" tick={{ fill: '#8EB2A0', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fill: '#8EB2A0', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    cursor={{ fill: 'rgba(0,199,129,0.06)' }}
                    contentStyle={{
                      backgroundColor: 'rgba(8,29,22, 0.94)',
                      borderColor: 'rgba(0,199,129,0.28)',
                      borderRadius: '10px',
                      color: '#EAF7EF',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="defect" name="Defect Index" fill="#234235" radius={[6, 6, 0, 0]} maxBarSize={32} />
                  <Bar dataKey="risk" name="Composite Risk" fill="#00C781" radius={[6, 6, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="glass-panel rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#00C781]/12 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-[#EAF7EF]">High-Priority Recommendations</h2>
                <p className="text-xs text-[#8EB2A0] mt-0.5">
                  Top ranked locations combining risk, downstream reach, and open reports
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('maintenance')}
                className="text-xs font-medium text-[#75E6B1] hover:text-[#B7FF4A] whitespace-nowrap shrink-0 inline-flex items-center gap-1"
              >
                Full queue
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#00C781]/10 text-xs text-[#8EB2A0]">
                    <th className="py-3 px-5 font-medium">Rank</th>
                    <th className="py-3 px-3 font-medium">Location</th>
                    <th className="py-3 px-3 font-medium">Risk</th>
                    <th className="py-3 px-3 font-medium">Priority</th>
                    <th className="py-3 px-5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#00C781]/8">
                  {priorityQueue.slice(0, 5).map((item) => (
                    <tr key={item.node.id} className="hover:bg-[#00C781]/[0.05] transition-colors">
                      <td className="py-3 px-5 font-mono text-xs text-[#8EB2A0] tabular-nums">
                        #{item.rank}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-[#EAF7EF]">{item.node.name}</div>
                        <div className="text-xs text-[#8EB2A0] font-mono">
                          {item.node.code} · {item.downstreamImpactIds.length} downstream
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <RiskText level={item.risk.level} score={item.risk.totalScore} />
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-[#75E6B1] tabular-nums">
                        {item.priorityScore}/100
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap space-x-3">
                        <button
                          type="button"
                          onClick={() => onSelectNodeOnMap(item.node.id)}
                          className="text-xs font-medium text-[#B8D8C6] hover:text-[#EAF7EF]"
                        >
                          Map
                        </button>
                        <button
                          type="button"
                          onClick={() => onJumpToSimulator(item.node.id)}
                          className="text-xs font-medium text-[#75E6B1] hover:text-[#B7FF4A]"
                        >
                          Simulate
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="xl:col-span-5 glass-panel rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#00C781]/12 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#EAF7EF]">Inspection & Activity Log</h2>
              <p className="text-xs text-[#8EB2A0] mt-0.5">Persisted operational records</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inspection')}
              className="text-xs font-medium text-[#75E6B1] hover:text-[#B7FF4A] whitespace-nowrap shrink-0"
            >
              Inspect
            </button>
          </div>
          {activities.length === 0 ? (
            <div className="p-6 text-sm text-[#8EB2A0]">No activity logged yet.</div>
          ) : (
            <ul className="divide-y divide-[#00C781]/8">
              {activities.slice(0, 7).map((act) => (
                <li key={act.id} className="px-5 py-4 hover:bg-[#00C781]/[0.04] transition-colors">
                  <div className="text-sm font-medium text-[#EAF7EF] leading-snug">
                    {act.title}
                  </div>
                  <p className="text-xs text-[#8EB2A0] mt-1 leading-relaxed">{act.detail}</p>
                  <div className="text-[11px] text-[#6F9682] mt-1.5 font-mono tabular-nums">
                    {act.nodeName} · {formatTimestamp(act.timestamp)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
