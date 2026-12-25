import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Loader2, Upload, AlertCircle, Radar } from 'lucide-react';
import type { DrainageNode, InspectionRecord } from '../types/urbixel';
import { api } from '../lib/api';
import { assetUrlToDataUrl, fileToDataUrl, formatTimestamp, riskTextClass } from '../lib/formatters';
import { AnimatedCounter } from './MotionPrimitives';

import blockedDrainSample from '../assets/images/drain_blocked_sample_1798201960285.jpg';
import culvertCrackSample from '../assets/images/culvert_crack_sample_1798201960519.jpg';
import clearDrainSample from '../assets/images/drain_clear_sample_1798201959258.jpg';

const SAMPLE_IMAGES = [
  {
    label: 'Blocked Roadside Grate',
    url: blockedDrainSample,
    suggestedNodeId: 'node-n1',
    note: 'Sample urban curb grate photo for testing Gemini vision detection.',
  },
  {
    label: 'Cracked Concrete Culvert',
    url: culvertCrackSample,
    suggestedNodeId: 'node-n11',
    note: 'Sample open culvert wall photo for testing structural defect identification.',
  },
  {
    label: 'Clear Storm Grate',
    url: clearDrainSample,
    suggestedNodeId: 'node-n4',
    note: 'Sample unobstructed drain photo for verifying clear baseline analysis.',
  },
];

const SCAN_STAGES = [
  'Encoding visual frame securely for server analysis...',
  'Scanning grate geometry and surface obstructions...',
  'Evaluating debris, sediment, and structural defect cues...',
  'Structuring evidence-grounded Gemini findings...',
];

function severityToTextClass(sev: string): string {
  if (sev === 'Critical' || sev === 'High' || sev === 'Moderate' || sev === 'Low') {
    return riskTextClass(sev);
  }
  return 'text-[#B8D8C6]';
}

export function InspectionView({
  locations,
  inspections,
  onInspectionSaved,
  onInspectionApplied,
}: {
  locations: DrainageNode[];
  inspections: InspectionRecord[];
  onInspectionSaved: (record: InspectionRecord) => void;
  onInspectionApplied: (inspection: InspectionRecord, node: DrainageNode) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string>(locations[0]?.id ?? '');
  const [contextNote, setContextNote] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [scanStageIdx, setScanStageIdx] = useState(0);
  const [scanProgress, setScanProgress] = useState(0);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeResult, setActiveResult] = useState<InspectionRecord | null>(
    inspections[0] ?? null,
  );

  // Advance scanning progress indicator cleanly while waiting for real Gemini API response
  useEffect(() => {
    if (!analyzing) {
      setScanProgress(0);
      setScanStageIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setScanProgress((prev) => {
        const next = Math.min(92, prev + Math.max(2, Math.round((95 - prev) * 0.14)));
        return next;
      });
      setScanStageIdx((prev) => (prev + 1) % SCAN_STAGES.length);
    }, 1100);
    return () => window.clearInterval(timer);
  }, [analyzing]);

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Please select a JPEG, PNG, or WebP photograph.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Selected image exceeds the 5 MB limit.');
      return;
    }

    try {
      const encoded = await fileToDataUrl(file);
      setImageDataUrl(encoded);
      setPreviewUrl(encoded);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read selected image.');
    }
  }

  async function handleLoadSample(sample: (typeof SAMPLE_IMAGES)[number]) {
    setError(null);
    try {
      const encoded = await assetUrlToDataUrl(sample.url);
      setPreviewUrl(sample.url);
      setImageDataUrl(encoded);
      if (locations.some((l) => l.id === sample.suggestedNodeId)) {
        setSelectedNodeId(sample.suggestedNodeId);
      }
      setContextNote(sample.note);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load sample image.');
    }
  }

  async function handleAnalyze() {
    if (!imageDataUrl) {
      setError('Upload an infrastructure photograph or load a sample photo first.');
      return;
    }
    setError(null);
    setScanProgress(12);
    setAnalyzing(true);
    try {
      const node = locations.find((l) => l.id === selectedNodeId);
      const saved = await api.inspectImage({
        imageDataUrl,
        nodeId: node?.id ?? null,
        nodeName: node?.name ?? 'Unassigned Location',
        contextNote: contextNote.trim() || undefined,
      });
      setScanProgress(100);
      setActiveResult(saved);
      onInspectionSaved(saved);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Vision inspection failed. Please try again.',
      );
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleApplyToNode(record: InspectionRecord) {
    const targetId = record.nodeId || selectedNodeId;
    if (!targetId) {
      setError('Choose a target drainage node before applying this defect score.');
      return;
    }
    setError(null);
    setApplyingId(record.id);
    try {
      const { inspection, node } = await api.applyInspection(record.id, targetId);
      setActiveResult(inspection);
      onInspectionApplied(inspection, node);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed updating node condition.');
    } finally {
      setApplyingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Upload & Animated Radar Scan Panel */}
        <section className="xl:col-span-5 glass-panel rounded-2xl p-5 space-y-5 flex flex-col">
          <div>
            <h2 className="text-base font-semibold text-[#EAF7EF]">Optical Scan Input</h2>
            <p className="text-xs text-[#8EB2A0] mt-0.5">
              Analyzed securely server-side by Gemini vision. Findings persist with visual evidence and honest limitations.
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileSelect}
            className="hidden"
            aria-label="Upload infrastructure inspection photo"
          />

          <button
            type="button"
            disabled={analyzing}
            onClick={() => fileInputRef.current?.click()}
            className="w-full rounded-2xl border border-dashed border-[#00C781]/30 bg-[#061712]/90 hover:border-[#00C781]/60 transition-colors overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C781] disabled:cursor-wait"
          >
            {previewUrl ? (
              <div className="relative aspect-[4/3] w-full overflow-hidden">
                <img
                  src={previewUrl}
                  alt="Selected infrastructure inspection preview"
                  referrerPolicy="no-referrer"
                  className={`h-full w-full object-cover transition-all duration-500 ${analyzing ? 'brightness-75 contrast-110 scale-[1.02]' : ''}`}
                />

                {/* Radar Scanning Interface Overlay while real Gemini API runs */}
                <AnimatePresence>
                  {analyzing ? (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="absolute inset-0 bg-[#04140E]/45 flex items-center justify-center overflow-hidden"
                      aria-label="Radar scanning in progress"
                    >
                      {/* Rotating radar sweep */}
                      <div className="absolute w-72 h-72 rounded-full border border-[#00C781]/30 urbixel-radar-sweep opacity-85" />
                      <div className="absolute w-52 h-52 rounded-full border border-[#00C781]/30" />
                      <div className="absolute w-28 h-28 rounded-full border border-[#00C781]/40" />

                      {/* Horizontal laser scanline */}
                      <div className="urbixel-scanline absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[#B7FF4A] to-transparent shadow-[0_0_20px_rgba(0,199,129,0.9)]" />

                      {/* Corner reticles */}
                      <span className="absolute top-3 left-3 w-5 h-5 border-t-2 border-l-2 border-[#00C781]" />
                      <span className="absolute top-3 right-3 w-5 h-5 border-t-2 border-r-2 border-[#00C781]" />
                      <span className="absolute bottom-3 left-3 w-5 h-5 border-b-2 border-l-2 border-[#00C781]" />
                      <span className="absolute bottom-3 right-3 w-5 h-5 border-b-2 border-r-2 border-[#00C781]" />

                      <div className="relative z-10 flex flex-col items-center gap-1.5 text-center px-4">
                        <Radar className="h-6 w-6 text-[#75E6B1] animate-spin" />
                        <span className="font-mono text-xs font-medium text-[#EAF7EF] drop-shadow">
                          {scanProgress}% · Scanning frame
                        </span>
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>

                {!analyzing ? (
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#051811]/92 via-[#051811]/50 to-transparent px-4 py-3 text-xs text-[#DDF2E6]">
                    Click to replace photograph (JPEG, PNG, WebP · max 5 MB)
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="aspect-[4/3] w-full flex flex-col items-center justify-center p-6 text-center">
                <div className="h-14 w-14 rounded-2xl bg-[#00C781]/12 border border-[#00C781]/25 flex items-center justify-center mb-3 shadow-[0_0_24px_-6px_rgba(0,199,129,0.45)]">
                  <Upload className="h-6 w-6 text-[#75E6B1]" />
                </div>
                <div className="text-sm font-medium text-[#EAF7EF]">
                  Upload Drainage Photograph
                </div>
                <div className="text-xs text-[#8EB2A0] mt-1">
                  JPEG, PNG, or WebP up to 5 MB
                </div>
              </div>
            )}
          </button>

          {analyzing ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#B7FF4A]">{SCAN_STAGES[scanStageIdx]}</span>
                <span className="font-mono text-[#75E6B1] tabular-nums">{scanProgress}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-[#113326]/90 overflow-hidden">
                <motion.div
                  className="h-full rounded-full bg-gradient-to-r from-[#00C781] via-[#75E6B1] to-[#B7FF4A]"
                  animate={{ width: `${scanProgress}%` }}
                  transition={{ duration: 0.4, ease: 'easeOut' }}
                />
              </div>
            </div>
          ) : null}

          <div>
            <div className="text-xs font-medium text-[#8EB2A0] mb-2">
              Load Sample Test Photo
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {SAMPLE_IMAGES.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  disabled={analyzing}
                  onClick={() => handleLoadSample(sample)}
                  className="px-2.5 py-2 rounded-xl text-xs font-medium text-[#DDF2E6] bg-[#0D261D]/78 hover:bg-[#00C781]/12 hover:border-[#00C781]/35 border border-[#00C781]/14 transition-colors text-left disabled:opacity-50"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4 pt-2 border-t border-[#00C781]/12 mt-auto">
            <div>
              <label htmlFor="inspect-node" className="block text-xs font-medium text-[#B8D8C6] mb-1.5">
                Link to Drainage Asset
              </label>
              <select
                id="inspect-node"
                value={selectedNodeId}
                onChange={(e) => setSelectedNodeId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#061712] border border-[#00C781]/18 text-sm text-[#EAF7EF] focus:outline-none focus:ring-2 focus:ring-[#00C781]"
              >
                <option value="">Unassigned Location</option>
                {locations.map((node) => (
                  <option key={node.id} value={node.id}>
                    {node.code} — {node.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="inspect-note" className="block text-xs font-medium text-[#B8D8C6] mb-1.5">
                Operator Context Note (optional)
              </label>
              <textarea
                id="inspect-note"
                rows={2}
                maxLength={400}
                value={contextNote}
                onChange={(e) => setContextNote(e.target.value)}
                placeholder="e.g., Photographed after 45 minutes of light rain near market curb."
                className="w-full px-3 py-2 rounded-xl bg-[#061712] border border-[#00C781]/18 text-sm text-[#EAF7EF] placeholder:text-[#6F9682] focus:outline-none focus:ring-2 focus:ring-[#00C781] resize-none"
              />
            </div>

            {error ? (
              <div className="flex items-start gap-2 text-xs text-rose-200 bg-rose-500/12 border border-rose-500/30 rounded-xl p-3" role="alert">
                <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            ) : null}

            <motion.button
              type="button"
              whileHover={analyzing ? undefined : { scale: 1.01 }}
              whileTap={analyzing ? undefined : { scale: 0.99 }}
              disabled={analyzing}
              onClick={handleAnalyze}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#00C781] via-[#22D694] to-[#B7FF4A] text-[#051811] text-sm font-semibold shadow-[0_0_26px_-6px_rgba(0,199,129,0.6)] transition-shadow disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {analyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Running Gemini Vision Scan...
                </>
              ) : (
                'Analyze with Gemini Vision'
              )}
            </motion.button>
          </div>
        </section>

        {/* Results Panel */}
        <section className="xl:col-span-7 glass-panel rounded-2xl p-5 flex flex-col">
          <AnimatePresence mode="wait">
            {activeResult ? (
              <motion.div
                key={activeResult.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#00C781]/12">
                  <div>
                    <h2 className="text-base font-semibold text-[#EAF7EF]">
                      Inspection Assessment · {activeResult.nodeName}
                    </h2>
                    <p className="text-xs text-[#8EB2A0] mt-1 font-mono tabular-nums">
                      {activeResult.overallCondition} condition · Suggested defect{' '}
                      <span className="text-[#75E6B1] font-semibold">
                        <AnimatedCounter value={activeResult.suggestedDefectIndex} />/100
                      </span>{' '}
                      · {formatTimestamp(activeResult.createdAt)}
                    </p>
                  </div>

                  {activeResult.appliedToNode ? (
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#00C781]">
                      <CheckCircle2 className="h-4 w-4" />
                      Applied to risk engine
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={applyingId === activeResult.id}
                      onClick={() => handleApplyToNode(activeResult)}
                      className="px-3.5 py-2 rounded-xl bg-[#00C781]/15 hover:bg-[#00C781]/25 text-xs font-medium text-[#B7FF4A] border border-[#00C781]/30 transition-colors disabled:opacity-60 whitespace-nowrap"
                    >
                      {applyingId === activeResult.id
                        ? 'Applying...'
                        : 'Apply Suggested Defect Score'}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                  <div className="md:col-span-5 rounded-xl overflow-hidden bg-[#061712] border border-[#00C781]/16 aspect-[4/3]">
                    <img
                      src={activeResult.imageUrl}
                      alt={`Saved inspection photo for ${activeResult.nodeName}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="md:col-span-7 space-y-3">
                    <p className="text-sm leading-relaxed text-[#DDF2E6]">
                      {activeResult.summary}
                    </p>
                    <div className="text-xs text-[#8EB2A0] space-y-1.5 pt-2.5 border-t border-[#00C781]/10">
                      <div>
                        <span className="text-[#DDF2E6] font-medium">Model:</span>{' '}
                        <span className="font-mono text-[#75E6B1]">{activeResult.modelName}</span>
                      </div>
                      <div>
                        <span className="text-[#DDF2E6] font-medium">Confidence score:</span>{' '}
                        Not shown because this model response does not include calibrated probability scores.
                      </div>
                      <div>
                        <span className="text-[#DDF2E6] font-medium">Limitations:</span>{' '}
                        {activeResult.limitationsNote}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 pt-2">
                  <h3 className="text-sm font-semibold text-[#EAF7EF]">
                    Observed Findings & Visual Evidence ({activeResult.findings.length})
                  </h3>
                  {activeResult.findings.length === 0 ? (
                    <p className="text-sm text-[#8EB2A0] py-3">
                      No distinct defect or blockage findings were returned for this image.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#00C781]/10 border-t border-[#00C781]/10">
                      {activeResult.findings.map((finding, idx) => (
                        <motion.div
                          key={idx}
                          initial={{ opacity: 0, x: -8 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ duration: 0.3, delay: idx * 0.05 }}
                          className="py-3.5 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="text-sm font-medium text-[#EAF7EF]">
                              {finding.title}
                            </span>
                            <span className={`text-xs font-medium ${severityToTextClass(finding.severity)}`}>
                              {finding.severity} · {finding.category.replace('_', ' ')}
                            </span>
                          </div>
                          <p className="text-xs text-[#B8D8C6] leading-relaxed">
                            <span className="text-[#8EB2A0] font-medium">Visual evidence:</span>{' '}
                            {finding.visualEvidence}
                          </p>
                          <p className="text-xs text-[#75E6B1] leading-relaxed">
                            <span className="text-[#8EB2A0] font-medium">Recommended action:</span>{' '}
                            {finding.recommendedAction}
                          </p>
                        </motion.div>
                      ))}
                    </div>
                  )}
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="empty-inspection"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="h-full min-h-[360px] flex flex-col items-center justify-center py-12 text-center space-y-3"
              >
                <div className="h-14 w-14 rounded-2xl bg-[#00C781]/10 border border-[#00C781]/20 flex items-center justify-center">
                  <Radar className="h-6 w-6 text-[#75E6B1]" />
                </div>
                <h2 className="text-base font-semibold text-[#EAF7EF]">Ready for optical inspection</h2>
                <p className="text-sm text-[#8EB2A0] max-w-md mx-auto">
                  Upload a drainage photo or select a sample photo on the left, then start the Gemini Vision radar scan to inspect visible obstructions or structural defects.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      </div>

      {/* Saved Inspection History */}
      <section className="glass-panel rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#00C781]/12">
          <h2 className="text-base font-semibold text-[#EAF7EF]">Saved Inspection History</h2>
          <p className="text-xs text-[#8EB2A0] mt-0.5">
            Persisted Gemini inspection records available to update the risk engine
          </p>
        </div>

        {inspections.length === 0 ? (
          <div className="px-5 py-8 text-sm text-[#8EB2A0]">
            No inspections saved yet. Run an analysis above to create your first persistent record.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#00C781]/10 text-xs text-[#8EB2A0]">
                  <th className="py-3 px-5 font-medium">Asset</th>
                  <th className="py-3 px-3 font-medium">Condition</th>
                  <th className="py-3 px-3 font-medium">Defect Index</th>
                  <th className="py-3 px-3 font-medium">Findings</th>
                  <th className="py-3 px-3 font-medium">Status</th>
                  <th className="py-3 px-5 font-medium text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#00C781]/8">
                {inspections.map((rec) => (
                  <tr
                    key={rec.id}
                    onClick={() => setActiveResult(rec)}
                    className={`cursor-pointer transition-colors ${
                      activeResult?.id === rec.id ? 'bg-[#00C781]/12' : 'hover:bg-[#00C781]/[0.05]'
                    }`}
                  >
                    <td className="py-3 px-5 font-medium text-[#EAF7EF]">{rec.nodeName}</td>
                    <td className="py-3 px-3 text-[#B8D8C6]">{rec.overallCondition}</td>
                    <td className="py-3 px-3 font-mono tabular-nums text-[#75E6B1]">
                      {rec.suggestedDefectIndex}/100
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-[#B8D8C6]">
                      {rec.findings.length}
                    </td>
                    <td className="py-3 px-3 text-xs">
                      {rec.appliedToNode ? (
                        <span className="text-[#00C781]">Applied</span>
                      ) : (
                        <span className="text-[#8EB2A0]">Saved</span>
                      )}
                    </td>
                    <td className="py-3 px-5 text-right font-mono text-xs text-[#8EB2A0] tabular-nums whitespace-nowrap">
                      {formatTimestamp(rec.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
