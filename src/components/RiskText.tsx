import type { RiskLevel, ReportStatus } from '../types/urbixel';
import { riskTextClass, statusTextClass } from '../lib/formatters';

export function RiskText({
  level,
  score,
}: {
  level: RiskLevel;
  score?: number;
}) {
  return (
    <span className={`font-medium tabular-nums ${riskTextClass(level)}`}>
      {typeof score === 'number' ? `${score}` : null}
      {typeof score === 'number' ? (
        <span className="text-[#6F9682] font-normal"> / </span>
      ) : null}
      {level}
    </span>
  );
}

export function StatusText({ status }: { status: ReportStatus }) {
  return <span className={`font-medium ${statusTextClass(status)}`}>{status}</span>;
}
