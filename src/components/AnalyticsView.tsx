import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Loader2, Printer, FileText, AlertCircle } from 'lucide-react';
import type {
  DrainageEdge,
  DrainageNode,
  IssueReport,
  MaintenancePriorityItem,
  NodeRiskAssessment,
  RainfallScenario,
} from '../types/urbixel';
import { assessNetworkRisk } from '../engine/riskEngine';
import { api } from '../lib/api';
import { downloadTextFile, escapeCsvCell } from '../lib/formatters';

export function AnalyticsView({
  locations,
  edges,
  risks,
  reports,
  priorityQueue,
  rainfallScenario,
}: {
  locations: DrainageNode[];
  edges: DrainageEdge[];
  risks: Record<string, NodeRiskAssessment>;
  reports: IssueReport[];
  priorityQueue: MaintenancePriorityItem[];
  rainfallScenario: RainfallScenario;
}) {
  const [briefingText, setBriefingText] = useState<string | null>(null);
  const [briefingModel, setBriefingModel] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);

  // Real sensitivity curve across simulated rainfall intensities
  const sensitivityData = useMemo(() => {
    const steps = [0, 15, 30, 45, 60, 75, 90];
    return steps.map((mm) => {
      const evaluated = Object.values(assessNetworkRisk(locations, edges, mm));
      const avg = evaluated.length
        ? Math.round(evaluated.reduce((s, r) => s + r.totalScore, 0) / evaluated.length)
        : 0;
      const critHigh = evaluated.filter(
        (r) => r.level === 'Critical' || r.level === 'High',
      ).length;
      return {
        rainfall: `${mm} mm/hr`,
        avgRisk: avg,
        criticalOrHigh: critHigh,
      };
    });
  }, [locations, edges]);

  const zoneSummary = useMemo(() => {
    const map = new Map<string, { zone: string; count: number; sumRisk: number; sumDefect: number; critHigh: number }>();
    for (const loc of locations) {
      const z = loc.zone.split('·')[0].trim();
      const entry = map.get(z) ?? { zone: z, count: 0, sumRisk: 0, sumDefect: 0, critHigh: 0 };
      const r = risks[loc.id];
      entry.count += 1;
      entry.sumRisk += r?.totalScore ?? 0;
      entry.sumDefect += loc.conditionDefectIndex;
      if (r?.level === 'Critical' || r?.level === 'High') entry.critHigh += 1;
      map.set(z, entry);
    }
    return Array.from(map.values()).map((e) => ({
      zone: e.zone,
      assets: e.count,
      avgRisk: Math.round(e.sumRisk / Math.max(1, e.count)),
      avgDefect: Math.round(e.sumDefect / Math.max(1, e.count)),
      critHigh: e.critHigh,
    }));
  }, [locations, risks]);

  function exportCsv() {
    const headers = [
      'Rank',
      'Code',
      'Name',
      'Zone',
      'RiskScore',
      'RiskLevel',
      'Urgency',
      'ConditionDefectIndex',
      'GeographicVulnerability',
      'HistoricalIncidents',
      'OpenReports',
      'DownstreamReach',
      'RecommendedAction',
    ];
    const rows = priorityQueue.map((item) => [
      item.rank,
      item.node.code,
      item.node.name,
      item.node.zone,
      item.risk.totalScore,
      item.risk.level,
      item.risk.urgency,
      item.node.conditionDefectIndex,
      item.node.geographicVulnerability,
      item.node.historicalIncidents,
      item.openReportCount,
      item.downstreamImpactIds.length,
      item.risk.recommendedAction,
    ]);
    const csv = [
      headers.join(','),
      ...rows.map((r) => r.map(escapeCsvCell).join(',')),
    ].join('\n');
    downloadTextFile(`urbixel-maintenance-report-${rainfallScenario.intensityMmHr}mm.csv`, csv, 'text/csv;charset=utf-8');
  }

  function exportJson() {
    const reportBundle = {
      generatedAt: new Date().toISOString(),
      disclaimer:
        'URBIXEL baseline infrastructure and rainfall presets are simulated scenario data. Risk scores are deterministic heuristic indices, not validated flood forecasts.',
      scenario: rainfallScenario,
      summary: {
        totalLocations: locations.length,
        totalReports: reports.length,
        openReports: reports.filter((r) => r.status !== 'Resolved').length,
        zones: zoneSummary,
      },
      rankedMaintenanceQueue: priorityQueue.map((item) => ({
        rank: item.rank,
        code: item.node.code,
        name: item.node.name,
        riskScore: item.risk.totalScore,
        riskLevel: item.risk.level,
        urgency: item.risk.urgency,
        contributingFactors: item.risk.contributingFactors,
        recommendedAction: item.risk.recommendedAction,
      })),
    };
    downloadTextFile(
      `urbixel-analytics-${rainfallScenario.intensityMmHr}mm.json`,
      JSON.stringify(reportBundle, null, 2),
      'application/json',
    );
  }

  async function handleGenerateBriefing() {
    setBriefError(null);
    setGenerating(true);
    try {
      const res = await api.generateBriefing();
      setBriefingText(res.text);
      setBriefingModel(res.modelName);
    } catch (err) {
      setBriefError(
        err instanceof Error ? err.message : 'Unable to generate executive briefing.',
      );
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Export Actions Bar */}
      <section className="rounded-2xl glass-panel p-5 flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="font-display text-base font-semibold text-[#EAF7EF]">Exportable Reports & Briefings</h2>
          <p className="text-xs text-[#8EB2A0] mt-0.5">
            Download structured maintenance summaries or generate an executive narrative for the active scenario ({rainfallScenario.label} · {rainfallScenario.intensityMmHr} mm/hr).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={exportCsv}
            className="px-3.5 py-2 rounded-lg bg-[#103024] hover:bg-[#1A4D3B] text-xs font-medium text-[#EAF7EF] border border-[#00C781]/20 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={exportJson}
            className="px-3.5 py-2 rounded-lg bg-[#103024] hover:bg-[#1A4D3B] text-xs font-medium text-[#EAF7EF] border border-[#00C781]/20 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 rounded-lg bg-[#103024] hover:bg-[#1A4D3B] text-xs font-medium text-[#EAF7EF] border border-[#00C781]/20 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Brief
          </button>
          <button
            type="button"
            disabled={generating}
            onClick={handleGenerateBriefing}
            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#00C781] to-[#75E6B1] hover:from-[#12DA92] hover:to-[#B7FF4A] text-[#051811] text-xs font-semibold shadow-[0_0_20px_-6px_rgba(0,199,129,0.6)] flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
          >
            {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
            {generating ? 'Drafting...' : 'Generate AI Briefing'}
          </button>
        </div>
      </section>

      {briefError ? (
        <div className="flex items-start gap-2 text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg p-3" role="alert">
          <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{briefError}</span>
        </div>
      ) : null}

      {briefingText ? (
        <section className="rounded-2xl glass-panel border border-[#00C781]/30 p-6 space-y-3 print-surface">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[#00C781]/12">
            <h3 className="font-display text-base font-semibold text-[#EAF7EF]">Executive Infrastructure Briefing</h3>
            <span className="font-mono text-[11px] text-[#8EB2A0]">
              Generated via {briefingModel} · Simulated scenario data
            </span>
          </div>
          <div className="text-sm text-[#DDF2E6] leading-relaxed whitespace-pre-wrap">
            {briefingText}
          </div>
        </section>
      ) : null}

      {/* Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="rounded-2xl glass-panel p-5 space-y-4 print-surface">
          <div>
            <h3 className="font-display text-base font-semibold text-[#EAF7EF]">Rainfall Stress Sensitivity Curve</h3>
            <p className="text-xs text-[#8EB2A0] mt-0.5">
              Mean network heuristic risk score evaluated across 0–90 mm/hr simulated rainfall
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={sensitivityData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="urbixelRiskFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00C781" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#00C781" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(117,230,177,0.1)" vertical={false} />
                <XAxis dataKey="rainfall" tick={{ fill: '#8EB2A0', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fill: '#8EB2A0', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B241B',
                    borderColor: 'rgba(117,230,177,0.22)',
                    borderRadius: '8px',
                    color: '#EAF7EF',
                    fontSize: '12px',
                  }}
                />
                <Area type="monotone" dataKey="avgRisk" name="Mean Risk Score" stroke="#00C781" strokeWidth={2} fill="url(#urbixelRiskFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-2xl glass-panel p-5 space-y-4 print-surface">
          <div>
            <h3 className="font-display text-base font-semibold text-[#EAF7EF]">Critical & High Exposure by Zone</h3>
            <p className="text-xs text-[#8EB2A0] mt-0.5">
              Average composite risk across the four modeled sub-catchments
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={zoneSummary} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(117,230,177,0.1)" vertical={false} />
                <XAxis dataKey="zone" tick={{ fill: '#8EB2A0', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fill: '#8EB2A0', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B241B',
                    borderColor: 'rgba(117,230,177,0.22)',
                    borderRadius: '8px',
                    color: '#EAF7EF',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="avgDefect" name="Avg Defect" fill="#2F5243" radius={[4, 4, 0, 0]} maxBarSize={32} />
                <Bar dataKey="avgRisk" name="Avg Risk" fill="#00C781" radius={[4, 4, 0, 0]} maxBarSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Zone Summary Table */}
      <section className="rounded-2xl glass-panel overflow-hidden print-surface">
        <div className="px-5 py-4 border-b border-[#00C781]/12">
          <h3 className="font-display text-base font-semibold text-[#EAF7EF]">Sub-Catchment Summary Table</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#00C781]/14 text-xs text-[#8EB2A0]">
                <th className="py-3 px-5 font-medium">Zone</th>
                <th className="py-3 px-3 font-medium">Assets</th>
                <th className="py-3 px-3 font-medium">Avg Defect</th>
                <th className="py-3 px-3 font-medium">Avg Risk</th>
                <th className="py-3 px-5 font-medium text-right">Critical / High Count</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#00C781]/10">
              {zoneSummary.map((z) => (
                <tr key={z.zone}>
                  <td className="py-3 px-5 font-medium text-[#EAF7EF]">{z.zone}</td>
                  <td className="py-3 px-3 font-mono tabular-nums text-[#B8D8C6]">{z.assets}</td>
                  <td className="py-3 px-3 font-mono tabular-nums text-[#B8D8C6]">{z.avgDefect}/100</td>
                  <td className="py-3 px-3 font-mono tabular-nums text-[#75E6B1]">{z.avgRisk}/100</td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums text-[#DDF2E6]">{z.critHigh}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
