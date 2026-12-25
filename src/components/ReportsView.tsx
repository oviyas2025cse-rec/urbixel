import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Trash2, Upload, AlertCircle } from 'lucide-react';
import type {
  DrainageNode,
  IssueReport,
  ReportCategory,
  ReportStatus,
  RiskLevel,
} from '../types/urbixel';
import { fileToDataUrl, formatTimestamp } from '../lib/formatters';
import { RiskText } from './RiskText';

const CATEGORIES: ReportCategory[] = [
  'Blocked Drain',
  'Waste Accumulation',
  'Structural Crack',
  'Standing Water',
  'Damaged Grate',
  'Silt Buildup',
];

const STATUSES: ReportStatus[] = ['Open', 'Under Review', 'Dispatched', 'Resolved'];

export function ReportsView({
  locations,
  reports,
  onCreateReport,
  onUpdateStatus,
  onDeleteReport,
}: {
  locations: DrainageNode[];
  reports: IssueReport[];
  onCreateReport: (payload: {
    title: string;
    description: string;
    category: ReportCategory;
    severity: RiskLevel;
    nodeId: string | null;
    lat: number;
    lng: number;
    addressLabel: string;
    reportedBy?: string;
    photoDataUrl?: string | null;
  }) => Promise<void>;
  onUpdateStatus: (reportId: string, status: ReportStatus) => Promise<void>;
  onDeleteReport: (reportId: string) => Promise<void>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ReportCategory>('Blocked Drain');
  const [severity, setSeverity] = useState<RiskLevel>('High');
  const [nodeId, setNodeId] = useState<string>(locations[0]?.id ?? '');
  const [lat, setLat] = useState<string>(String(locations[0]?.lat ?? 13.0528));
  const [lng, setLng] = useState<string>(String(locations[0]?.lng ?? 80.2406));
  const [addressLabel, setAddressLabel] = useState<string>(locations[0]?.name ?? '');
  const [reportedBy, setReportedBy] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'ALL' | ReportStatus>('ALL');

  function handleNodeChange(nextId: string) {
    setNodeId(nextId);
    const matched = locations.find((l) => l.id === nextId);
    if (matched) {
      setLat(String(matched.lat));
      setLng(String(matched.lng));
      setAddressLabel(matched.name);
    }
  }

  async function handlePhotoPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setFormError('Report photo must be JPEG, PNG, or WebP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFormError('Report photo must be under 5 MB.');
      return;
    }
    try {
      const encoded = await fileToDataUrl(file);
      setPhotoDataUrl(encoded);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to read photo.');
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (title.trim().length < 4) {
      setFormError('Enter an issue title of at least 4 characters.');
      return;
    }
    if (description.trim().length < 8) {
      setFormError('Provide a concise description (at least 8 characters).');
      return;
    }
    const numLat = Number(lat);
    const numLng = Number(lng);
    if (!Number.isFinite(numLat) || numLat < -90 || numLat > 90 || !Number.isFinite(numLng) || numLng < -180 || numLng > 180) {
      setFormError('Enter valid GPS latitude (-90 to 90) and longitude (-180 to 180).');
      return;
    }
    if (addressLabel.trim().length < 2) {
      setFormError('Provide a street or landmark location label.');
      return;
    }

    setSubmitting(true);
    try {
      await onCreateReport({
        title: title.trim(),
        description: description.trim(),
        category,
        severity,
        nodeId: nodeId || null,
        lat: numLat,
        lng: numLng,
        addressLabel: addressLabel.trim(),
        reportedBy: reportedBy.trim() || undefined,
        photoDataUrl,
      });
      setTitle('');
      setDescription('');
      setReportedBy('');
      setPhotoDataUrl(null);
      if (fileRef.current) fileRef.current.value = '';
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed submitting report.');
    } finally {
      setSubmitting(false);
    }
  }

  const filteredReports = reports.filter((r) =>
    statusFilter === 'ALL' ? true : r.status === statusFilter,
  );

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Submission Form */}
      <section className="xl:col-span-5 rounded-2xl glass-panel p-5 space-y-4">
        <div>
          <h2 className="font-display text-base font-semibold text-[#EAF7EF]">Submit Infrastructure Issue</h2>
          <p className="text-xs text-[#8EB2A0] mt-0.5">
            Logged persistently to the database and linked to the geospatial map and maintenance queue.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="report-title" className="block text-xs font-medium text-[#B8D8C6] mb-1.5">
              Issue Title
            </label>
            <input
              id="report-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Plastic debris blocking corner grate"
              className="w-full px-3 py-2 rounded-lg bg-[#071C16] border border-[#00C781]/24 text-sm text-[#EAF7EF] placeholder:text-[#6F9682] focus:outline-none focus:ring-2 focus:ring-[#00C781]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="report-category" className="block text-xs font-medium text-[#B8D8C6] mb-1.5">
                Category
              </label>
              <select
                id="report-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ReportCategory)}
                className="w-full px-3 py-2 rounded-lg bg-[#071C16] border border-[#00C781]/24 text-sm text-[#EAF7EF] focus:outline-none focus:ring-2 focus:ring-[#00C781]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="report-severity" className="block text-xs font-medium text-[#B8D8C6] mb-1.5">
                Severity
              </label>
              <select
                id="report-severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as RiskLevel)}
                className="w-full px-3 py-2 rounded-lg bg-[#071C16] border border-[#00C781]/24 text-sm text-[#EAF7EF] focus:outline-none focus:ring-2 focus:ring-[#00C781]"
              >
                {(['Critical', 'High', 'Moderate', 'Low'] as const).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="report-node" className="block text-xs font-medium text-[#B8D8C6] mb-1.5">
              Nearest Drainage Asset
            </label>
            <select
              id="report-node"
              value={nodeId}
              onChange={(e) => handleNodeChange(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#071C16] border border-[#00C781]/24 text-sm text-[#EAF7EF] focus:outline-none focus:ring-2 focus:ring-[#00C781]"
            >
              <option value="">Unlinked / Custom GPS</option>
              {locations.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.code} — {n.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="report-address" className="block text-xs font-medium text-[#B8D8C6] mb-1.5">
              Location Label / Landmark
            </label>
            <input
              id="report-address"
              type="text"
              value={addressLabel}
              onChange={(e) => setAddressLabel(e.target.value)}
              placeholder="Street intersection or landmark"
              className="w-full px-3 py-2 rounded-lg bg-[#071C16] border border-[#00C781]/24 text-sm text-[#EAF7EF] placeholder:text-[#6F9682] focus:outline-none focus:ring-2 focus:ring-[#00C781]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="report-lat" className="block text-xs font-medium text-[#B8D8C6] mb-1.5">
                GPS Latitude
              </label>
              <input
                id="report-lat"
                type="number"
                step="0.0001"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#071C16] border border-[#00C781]/24 font-mono text-xs text-[#EAF7EF] focus:outline-none focus:ring-2 focus:ring-[#00C781]"
              />
            </div>
            <div>
              <label htmlFor="report-lng" className="block text-xs font-medium text-[#B8D8C6] mb-1.5">
                GPS Longitude
              </label>
              <input
                id="report-lng"
                type="number"
                step="0.0001"
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#071C16] border border-[#00C781]/24 font-mono text-xs text-[#EAF7EF] focus:outline-none focus:ring-2 focus:ring-[#00C781]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="report-desc" className="block text-xs font-medium text-[#B8D8C6] mb-1.5">
              Description
            </label>
            <textarea
              id="report-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the blockage, water depth, or visible structural damage..."
              className="w-full px-3 py-2 rounded-lg bg-[#071C16] border border-[#00C781]/24 text-sm text-[#EAF7EF] placeholder:text-[#6F9682] focus:outline-none focus:ring-2 focus:ring-[#00C781] resize-none"
            />
          </div>

          <div>
            <label htmlFor="report-by" className="block text-xs font-medium text-[#B8D8C6] mb-1.5">
              Reporter Name (optional)
            </label>
            <input
              id="report-by"
              type="text"
              value={reportedBy}
              onChange={(e) => setReportedBy(e.target.value)}
              placeholder="Field Engineer / Resident"
              className="w-full px-3 py-2 rounded-lg bg-[#071C16] border border-[#00C781]/24 text-sm text-[#EAF7EF] placeholder:text-[#6F9682] focus:outline-none focus:ring-2 focus:ring-[#00C781]"
            />
          </div>

          <div>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhotoPick}
              className="hidden"
              aria-label="Attach report photograph"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full py-2.5 px-3 rounded-lg bg-[#071C16] border border-dashed border-[#00C781]/30 hover:border-[#00C781]/50 text-xs text-[#B8D8C6] flex items-center justify-center gap-2"
            >
              <Upload className="h-3.5 w-3.5 text-[#00C781]" />
              {photoDataUrl ? 'Photo attached (click to replace)' : 'Attach optional photograph (max 5 MB)'}
            </button>
          </div>

          {formError ? (
            <div className="flex items-start gap-2 text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg p-3" role="alert">
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#00C781] to-[#75E6B1] hover:from-[#12DA92] hover:to-[#B7FF4A] text-[#051811] text-sm font-semibold shadow-[0_0_24px_-6px_rgba(0,199,129,0.6)] transition-all disabled:opacity-60"
          >
            {submitting ? 'Submitting report...' : 'Submit Report'}
          </button>
        </form>
      </section>

      {/* Report Tracker */}
      <section className="xl:col-span-7 rounded-2xl glass-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-[#00C781]/12 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-[#EAF7EF]">
            Submitted Reports ({filteredReports.length})
          </h2>
          <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-[#071C16] border border-[#00C781]/14">
            {(['ALL', ...STATUSES] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-[#00C781]/20 text-[#75E6B1]'
                    : 'text-[#8EB2A0] hover:text-[#EAF7EF]'
                }`}
              >
                {st === 'ALL' ? 'All' : st}
              </button>
            ))}
          </div>
        </div>

        {filteredReports.length === 0 ? (
          <div className="px-5 py-10 text-sm text-[#8EB2A0]">
            No reports match this status filter.
          </div>
        ) : (
          <div className="divide-y divide-[#00C781]/12">
            {filteredReports.map((rep) => (
              <article key={rep.id} className="p-5 flex flex-col sm:flex-row gap-4">
                {rep.photoUrl ? (
                  <div className="w-full sm:w-32 h-24 rounded-lg overflow-hidden bg-[#071C16] border border-[#00C781]/14 shrink-0">
                    <img
                      src={rep.photoUrl}
                      alt={`Evidence photo for ${rep.title}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                ) : null}

                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#EAF7EF]">{rep.title}</h3>
                    <RiskText level={rep.severity} />
                  </div>
                  <p className="text-xs text-[#B8D8C6] leading-relaxed">{rep.description}</p>
                  <div className="text-[11px] text-[#8EB2A0] font-mono tabular-nums">
                    {rep.category} · {rep.addressLabel} · {rep.lat.toFixed(4)}, {rep.lng.toFixed(4)}
                  </div>
                  <div className="text-[11px] text-[#6F9682]">
                    By {rep.reportedBy} · {formatTimestamp(rep.createdAt)}
                    {rep.isSimulated ? ' · Simulated seed' : ''}
                  </div>

                  <div className="pt-2 flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-xs text-[#8EB2A0]">
                      Status
                      <select
                        aria-label={`Status for report ${rep.title}`}
                        value={rep.status}
                        onChange={(e) => onUpdateStatus(rep.id, e.target.value as ReportStatus)}
                        className="px-2.5 py-1 rounded-md bg-[#071C16] border border-[#00C781]/24 text-xs text-[#EAF7EF] focus:outline-none focus:ring-2 focus:ring-[#00C781]"
                      >
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </label>

                    <button
                      type="button"
                      onClick={() => onDeleteReport(rep.id)}
                      aria-label={`Delete report ${rep.title}`}
                      className="text-xs text-[#6F9682] hover:text-rose-400 inline-flex items-center gap-1 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
