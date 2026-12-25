import { useState } from 'react';
import type { MaintenancePriorityItem, RiskLevel } from '../types/urbixel';
import { RiskText } from './RiskText';

export function MaintenanceQueueView({
  queue,
  onDispatchCrew,
  onOpenSimulator,
}: {
  queue: MaintenancePriorityItem[];
  onDispatchCrew: (item: MaintenancePriorityItem) => Promise<void>;
  onOpenSimulator: (nodeId: string) => void;
}) {
  const [urgencyFilter, setUrgencyFilter] = useState<'ALL' | 'Immediate' | 'Within 24h' | 'Within 72h' | 'Routine'>('ALL');
  const [riskFilter, setRiskFilter] = useState<'ALL' | RiskLevel>('ALL');
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);

  const filtered = queue.filter((item) => {
    if (urgencyFilter !== 'ALL' && item.risk.urgency !== urgencyFilter) return false;
    if (riskFilter !== 'ALL' && item.risk.level !== riskFilter) return false;
    return true;
  });

  async function handleDispatch(item: MaintenancePriorityItem) {
    setDispatchingId(item.node.id);
    try {
      await onDispatchCrew(item);
    } finally {
      setDispatchingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl glass-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#061712]/80 border border-[#00C781]/12">
          {(['ALL', 'Immediate', 'Within 24h', 'Within 72h', 'Routine'] as const).map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => setUrgencyFilter(u)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                urgencyFilter === u
                  ? 'bg-[#00C781]/20 text-[#B7FF4A] border border-[#00C781]/25'
                  : 'text-[#8EB2A0] hover:text-[#EAF7EF] border border-transparent'
              }`}
            >
              {u === 'ALL' ? 'All Urgency' : u}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter queue by risk level"
          value={riskFilter}
          onChange={(e) => setRiskFilter(e.target.value as 'ALL' | RiskLevel)}
          className="px-3 py-2 rounded-xl bg-[#061712]/80 border border-[#00C781]/18 text-xs text-[#EAF7EF] focus:outline-none focus:ring-2 focus:ring-[#00C781]"
        >
          <option value="ALL">All Risk Levels</option>
          <option value="Critical">Critical Only</option>
          <option value="High">High Only</option>
          <option value="Moderate">Moderate Only</option>
          <option value="Low">Low Only</option>
        </select>
      </section>

      <section className="rounded-2xl glass-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-[#00C781]/12 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-[#EAF7EF]">
            Ranked Maintenance Queue ({filtered.length})
          </h2>
          <span className="text-xs text-[#8EB2A0]">
            Blends risk (78%) + downstream reach (12%) + open reports (10%)
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="px-5 py-10 text-sm text-[#8EB2A0]">
            No maintenance items match the selected urgency and risk filters.
          </div>
        ) : (
          <div className="divide-y divide-[#00C781]/10">
            {filtered.map((item) => (
              <article
                key={item.node.id}
                className="p-5 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 hover:bg-[#00C781]/[0.04] transition-colors"
              >
                <div className="space-y-2 max-w-3xl">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-mono text-sm font-semibold text-[#75E6B1] tabular-nums">
                      #{item.rank}
                    </span>
                    <h3 className="text-base font-semibold text-[#EAF7EF]">
                      {item.node.name}
                    </h3>
                    <span className="font-mono text-xs text-[#8EB2A0]">
                      {item.node.code} · {item.node.zone}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#B8D8C6]">
                    <RiskText level={item.risk.level} score={item.risk.totalScore} />
                    <span aria-hidden="true" className="text-[#4D7561]">·</span>
                    <span>Urgency: <strong className="font-medium text-[#EAF7EF]">{item.risk.urgency}</strong></span>
                    <span aria-hidden="true" className="text-[#4D7561]">·</span>
                    <span className="font-mono tabular-nums">Priority {item.priorityScore}/100</span>
                    <span aria-hidden="true" className="text-[#4D7561]">·</span>
                    <span className="font-mono tabular-nums">{item.openReportCount} open report{item.openReportCount === 1 ? '' : 's'}</span>
                  </div>

                  <p className="text-xs text-[#B8D8C6] leading-relaxed">
                    <span className="text-[#8EB2A0] font-medium">Recommended action:</span>{' '}
                    {item.risk.recommendedAction}
                  </p>
                  <p className="text-xs text-[#8EB2A0] leading-relaxed">
                    <span className="text-[#B8D8C6] font-medium">Reason for prioritization:</span>{' '}
                    {item.reasonForPrioritization}
                  </p>
                  <p className="text-[11px] text-[#6F9682]">
                    Top factors: {item.risk.contributingFactors.join(' · ')}
                  </p>
                </div>

                <div className="flex lg:flex-col items-center lg:items-end gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={dispatchingId === item.node.id}
                    onClick={() => handleDispatch(item)}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#00C781] to-[#75E6B1] hover:from-[#12DA92] hover:to-[#B7FF4A] text-[#051811] text-xs font-semibold shadow-[0_0_20px_-6px_rgba(0,199,129,0.6)] transition-all disabled:opacity-60 whitespace-nowrap"
                  >
                    {dispatchingId === item.node.id ? 'Logging...' : 'Dispatch Crew'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenSimulator(item.node.id)}
                    className="px-4 py-2 rounded-xl bg-[#0D261D]/78 hover:bg-[#113326]/90 text-xs font-medium text-[#EAF7EF] border border-[#00C781]/18 transition-colors whitespace-nowrap"
                  >
                    Test in Simulator
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
