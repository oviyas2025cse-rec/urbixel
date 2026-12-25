import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  DrainageEdge,
  DrainageNode,
  InspectionRecord,
  IssueReport,
  MaintenanceActivity,
  NodeRiskAssessment,
  RainfallScenario,
  ReportStatus,
  UrbixelState,
} from '../src/types/urbixel';
import { createInitialSeedState, RAINFALL_SCENARIOS } from '../src/data/seedData';
import { assessNetworkRisk } from '../src/engine/riskEngine';
import {
  getSupabaseAdminClient,
  isSupabaseDbConfigured,
  uploadImageToSupabaseStorage,
} from './supabase';

const DATA_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'urbixel-data')
  : path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'urbixel-db.json');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

function extForMime(mimeType: string): string {
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  return 'jpg';
}

// Tracks when Supabase credentials are set but supabase/schema.sql has not been applied yet.
// Re-checks automatically after the cooldown so applying the schema switches live seamlessly.
const SCHEMA_RETRY_COOLDOWN_MS = 60_000;
let supabaseSchemaMissingUntil = 0;
let schemaWarningLogged = false;

export function isSupabaseSchemaPending(): boolean {
  return isSupabaseDbConfigured() && Date.now() < supabaseSchemaMissingUntil;
}

function shouldUseSupabase(): boolean {
  return isSupabaseDbConfigured() && Date.now() >= supabaseSchemaMissingUntil;
}

export function isMissingSchemaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string; details?: string };
  const code = String(e.code ?? '');
  const msg = `${e.message ?? ''} ${e.details ?? ''}`;
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    /could not find the table|relation .* does not exist|in the schema cache/i.test(msg)
  );
}

function markSupabaseSchemaMissing(detail?: string): void {
  supabaseSchemaMissingUntil = Date.now() + SCHEMA_RETRY_COOLDOWN_MS;
  if (!schemaWarningLogged) {
    schemaWarningLogged = true;
    console.warn(
      `[URBIXEL] Supabase tables are not initialized yet (${detail ?? 'missing schema'}). ` +
        `Run supabase/schema.sql in your Supabase SQL Editor. Using local fallback store until ready.`,
    );
  }
}

function clearSupabaseSchemaMissing(): void {
  if (schemaWarningLogged || supabaseSchemaMissingUntil !== 0) {
    supabaseSchemaMissingUntil = 0;
    schemaWarningLogged = false;
  }
}

export async function persistUploadedImage(
  buffer: Buffer,
  mimeType: string,
  folder: 'inspections' | 'reports',
): Promise<{ url: string; storagePath: string | null }> {
  const ext = extForMime(mimeType);
  const filename = `${folder}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;

  if (shouldUseSupabase()) {
    try {
      const uploaded = await uploadImageToSupabaseStorage(
        buffer,
        mimeType,
        folder,
        filename,
      );
      return { url: uploaded.publicUrl, storagePath: uploaded.storagePath };
    } catch (err) {
      if (/bucket not found|not found/i.test(err instanceof Error ? err.message : String(err))) {
        markSupabaseSchemaMissing('storage bucket not found');
        if (process.env.VERCEL === '1') {
          const bucketErr = new Error(
            'Supabase Storage bucket is missing. Verify SUPABASE_STORAGE_BUCKET exists or run supabase/schema.sql.',
          );
          (bucketErr as Error & { statusCode?: number }).statusCode = 503;
          throw bucketErr;
        }
      } else {
        throw err;
      }
    }
  }

  if (process.env.VERCEL === '1' && isSupabaseDbConfigured()) {
    const bucketErr = new Error(
      'Supabase Storage is currently unavailable. Verify SUPABASE_STORAGE_BUCKET and server credentials in Vercel.',
    );
    (bucketErr as Error & { statusCode?: number }).statusCode = 503;
    throw bucketErr;
  }

  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const target = path.resolve(UPLOAD_DIR, filename);
  if (!target.startsWith(UPLOAD_DIR + path.sep)) {
    throw new Error('Invalid upload destination path.');
  }
  await fs.writeFile(target, buffer);
  return { url: `/api/uploads/${filename}`, storagePath: null };
}

export function resolveSafeUploadPath(filename: string): string | null {
  if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(filename)) {
    return null;
  }
  const resolved = path.resolve(UPLOAD_DIR, filename);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

// ---------------------------------------------------------------------------
// Local atomic JSON store (preview mode when Supabase env vars are unset)
// ---------------------------------------------------------------------------
let writeQueue: Promise<void> = Promise.resolve();

async function ensureLocalDb(): Promise<UrbixelState> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    const raw = await fs.readFile(DB_FILE, 'utf-8');
    return JSON.parse(raw) as UrbixelState;
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT') {
      const seed = createInitialSeedState();
      await writeLocalDbAtomic(seed);
      return seed;
    }
    throw err;
  }
}

async function writeLocalDbAtomic(state: UrbixelState): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(state, null, 2), 'utf-8');
  await fs.rename(tmpFile, DB_FILE);
}

function mutateLocalDb<T>(fn: (state: UrbixelState) => T | Promise<T>): Promise<T> {
  const next = writeQueue.then(async () => {
    const state = await ensureLocalDb();
    const result = await fn(state);
    await writeLocalDbAtomic(state);
    return result;
  });
  writeQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

// ---------------------------------------------------------------------------
// Supabase Row Mappers
// ---------------------------------------------------------------------------
function mapLocationFromRow(row: Record<string, unknown>): DrainageNode {
  return {
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    zone: String(row.zone),
    type: row.type as DrainageNode['type'],
    lat: Number(row.lat),
    lng: Number(row.lng),
    elevationMeters: Number(row.elevation_meters),
    conditionDefectIndex: Number(row.condition_defect_index),
    geographicVulnerability: Number(row.geographic_vulnerability),
    historicalIncidents: Number(row.historical_incidents),
    capacityM3s: Number(row.capacity_m3s),
    lastInspectedAt: String(row.last_inspected_at),
    notes: String(row.notes ?? ''),
    isSimulated: true,
  };
}

function mapLocationToRow(node: DrainageNode) {
  return {
    id: node.id,
    code: node.code,
    name: node.name,
    zone: node.zone,
    type: node.type,
    lat: node.lat,
    lng: node.lng,
    elevation_meters: node.elevationMeters,
    condition_defect_index: node.conditionDefectIndex,
    geographic_vulnerability: node.geographicVulnerability,
    historical_incidents: node.historicalIncidents,
    capacity_m3s: node.capacityM3s,
    last_inspected_at: node.lastInspectedAt,
    notes: node.notes,
    is_simulated: node.isSimulated,
    updated_at: new Date().toISOString(),
  };
}

function mapEdgeFromRow(row: Record<string, unknown>): DrainageEdge {
  return {
    id: String(row.id),
    fromNodeId: String(row.from_node_id),
    toNodeId: String(row.to_node_id),
    lengthMeters: Number(row.length_meters),
    pipeDiameterMm: Number(row.pipe_diameter_mm),
    slopePercent: Number(row.slope_percent),
    isSimulated: true,
  };
}

function mapReportFromRow(row: Record<string, unknown>): IssueReport {
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description),
    category: row.category as IssueReport['category'],
    status: row.status as IssueReport['status'],
    severity: row.severity as IssueReport['severity'],
    nodeId: row.node_id ? String(row.node_id) : null,
    lat: Number(row.lat),
    lng: Number(row.lng),
    addressLabel: String(row.address_label),
    photoUrl: row.photo_url ? String(row.photo_url) : null,
    reportedBy: String(row.reported_by),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    isSimulated: Boolean(row.is_simulated),
  };
}

function mapInspectionFromRow(row: Record<string, unknown>): InspectionRecord {
  return {
    id: String(row.id),
    nodeId: row.node_id ? String(row.node_id) : null,
    nodeName: String(row.node_name),
    imageUrl: String(row.image_url),
    imageMimeType: String(row.image_mime_type),
    summary: String(row.summary),
    overallCondition: row.overall_condition as InspectionRecord['overallCondition'],
    suggestedDefectIndex: Number(row.suggested_defect_index),
    findings: Array.isArray(row.findings) ? (row.findings as InspectionRecord['findings']) : [],
    limitationsNote: String(row.limitations_note ?? ''),
    modelName: String(row.model_name),
    confidenceSupported: Boolean(row.confidence_supported),
    createdAt: String(row.created_at),
    appliedToNode: Boolean(row.applied_to_node),
  };
}

function mapActivityFromRow(row: Record<string, unknown>): MaintenanceActivity {
  return {
    id: String(row.id),
    timestamp: String(row.created_at),
    nodeId: row.node_id ? String(row.node_id) : null,
    nodeName: String(row.node_name),
    actionType: row.action_type as MaintenanceActivity['actionType'],
    title: String(row.title),
    detail: String(row.detail),
    actor: String(row.actor),
  };
}

function isPermissionOrRlsError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string; details?: string };
  const code = String(e.code ?? '');
  const msg = `${e.message ?? ''} ${e.details ?? ''}`;
  return code === '42501' || /row-level security|permission denied/i.test(msg);
}

let seedInFlight: Promise<boolean> | null = null;

export type SeedSupabaseResult =
  | { status: 'ready'; seededLocations: number }
  | { status: 'already_seeded'; existingLocations: number }
  | { status: 'schema_missing'; errorMessage: string };

/**
 * Idempotent, non-destructive Supabase baseline seed.
 * Uses only the server-side admin client (SUPABASE_SECRET_KEY).
 * Safe to invoke repeatedly or concurrently without creating duplicates
 * or overwriting existing location records.
 */
export async function runSupabaseBaselineSeed(
  supabase: ReturnType<typeof getSupabaseAdminClient>,
): Promise<SeedSupabaseResult> {
  // Use GET (not HEAD) so PostgREST reliably surfaces PGRST205 schema-cache errors.
  const { data: existingLocs, error: checkErr } = await supabase
    .from('infrastructure_locations')
    .select('id, code')
    .limit(500);

  if (checkErr) {
    if (isMissingSchemaError(checkErr)) {
      return { status: 'schema_missing', errorMessage: checkErr.message };
    }
    if (isPermissionOrRlsError(checkErr)) {
      throw new Error(
        'Database access denied by Row Level Security or table permissions. Verify SUPABASE_SECRET_KEY is the project secret key (not the publishable key) and re-run supabase/schema.sql.',
      );
    }
    throw new Error(`Database check failed: ${checkErr.message}`);
  }

  const existingIds = new Set<string>();
  const existingCodes = new Set<string>();
  for (const row of existingLocs ?? []) {
    if (row && typeof row === 'object') {
      const r = row as { id?: unknown; code?: unknown };
      if (r.id != null) existingIds.add(String(r.id));
      if (r.code != null) existingCodes.add(String(r.code));
    }
  }

  // Never overwrite or re-seed when locations already exist.
  if (existingIds.size > 0) {
    return { status: 'already_seeded', existingLocations: existingIds.size };
  }

  const seed = createInitialSeedState();
  const missingLocations = seed.locations.filter(
    (node) => !existingIds.has(node.id) && !existingCodes.has(node.code),
  );

  if (missingLocations.length > 0) {
    const { error: locErr } = await supabase
      .from('infrastructure_locations')
      .upsert(missingLocations.map(mapLocationToRow), {
        onConflict: 'id',
        ignoreDuplicates: true,
      });
    if (locErr) {
      if (isMissingSchemaError(locErr)) {
        return { status: 'schema_missing', errorMessage: locErr.message };
      }
      if (isPermissionOrRlsError(locErr)) {
        throw new Error(
          'Failed seeding locations due to Row Level Security or permissions. Confirm SUPABASE_SECRET_KEY is configured with the secret key (not publishable key).',
        );
      }
      throw new Error(`Failed seeding locations: ${locErr.message}`);
    }
  }

  const { error: edgeErr } = await supabase.from('drainage_edges').upsert(
    seed.edges.map((e) => ({
      id: e.id,
      from_node_id: e.fromNodeId,
      to_node_id: e.toNodeId,
      length_meters: e.lengthMeters,
      pipe_diameter_mm: e.pipeDiameterMm,
      slope_percent: e.slopePercent,
      is_simulated: e.isSimulated,
    })),
    { onConflict: 'id', ignoreDuplicates: true },
  );
  if (edgeErr) {
    if (isMissingSchemaError(edgeErr)) {
      return { status: 'schema_missing', errorMessage: edgeErr.message };
    }
    throw new Error(`Failed seeding edges: ${edgeErr.message}`);
  }

  const { error: repErr } = await supabase.from('user_reports').upsert(
    seed.reports.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      category: r.category,
      status: r.status,
      severity: r.severity,
      node_id: r.nodeId,
      lat: r.lat,
      lng: r.lng,
      address_label: r.addressLabel,
      photo_url: r.photoUrl,
      reported_by: r.reportedBy,
      is_simulated: r.isSimulated,
      created_at: r.createdAt,
      updated_at: r.updatedAt,
    })),
    { onConflict: 'id', ignoreDuplicates: true },
  );
  if (repErr) {
    if (isMissingSchemaError(repErr)) {
      return { status: 'schema_missing', errorMessage: repErr.message };
    }
    throw new Error(`Failed seeding reports: ${repErr.message}`);
  }

  const { error: actErr } = await supabase.from('maintenance_records').upsert(
    seed.activities.map((a) => ({
      id: a.id,
      node_id: a.nodeId,
      node_name: a.nodeName,
      action_type: a.actionType,
      title: a.title,
      detail: a.detail,
      actor: a.actor,
      created_at: a.timestamp,
    })),
    { onConflict: 'id', ignoreDuplicates: true },
  );
  if (actErr) {
    if (isMissingSchemaError(actErr)) {
      return { status: 'schema_missing', errorMessage: actErr.message };
    }
    throw new Error(`Failed seeding maintenance records: ${actErr.message}`);
  }

  const { error: setErr } = await supabase.from('app_settings').upsert(
    {
      key: 'rainfall_scenario',
      value: seed.rainfallScenario,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key', ignoreDuplicates: true },
  );
  if (setErr) {
    if (isMissingSchemaError(setErr)) {
      return { status: 'schema_missing', errorMessage: setErr.message };
    }
    throw new Error(`Failed seeding scenario settings: ${setErr.message}`);
  }

  return { status: 'ready', seededLocations: missingLocations.length };
}

async function seedSupabaseIfEmpty(): Promise<boolean> {
  if (seedInFlight) return seedInFlight;

  seedInFlight = (async () => {
    const supabase = getSupabaseAdminClient();
    const result = await runSupabaseBaselineSeed(supabase);
    if (result.status === 'schema_missing') {
      markSupabaseSchemaMissing(result.errorMessage);
      return false;
    }
    clearSupabaseSchemaMissing();
    return true;
  })().finally(() => {
    seedInFlight = null;
  });

  return seedInFlight;
}

async function persistRiskSnapshotsToSupabase(
  locations: DrainageNode[],
  edges: DrainageEdge[],
  scenario: RainfallScenario,
): Promise<void> {
  if (!shouldUseSupabase()) return;
  const supabase = getSupabaseAdminClient();
  const risks: Record<string, NodeRiskAssessment> = assessNetworkRisk(
    locations,
    edges,
    scenario.intensityMmHr,
  );
  const assessedAt = new Date().toISOString();
  const rows = Object.values(risks).map((r) => ({
    node_id: r.nodeId,
    scenario_id: scenario.id,
    rainfall_mm_hr: scenario.intensityMmHr,
    total_score: r.totalScore,
    risk_level: r.level,
    factor_breakdown: r.factors,
    upstream_pressure_points: r.upstreamPressurePoints,
    downstream_affected_count: r.downstreamAffectedCount,
    contributing_factors: r.contributingFactors,
    recommended_action: r.recommendedAction,
    urgency: r.urgency,
    explanation: r.explanation,
    assessed_at: assessedAt,
  }));

  const { error } = await supabase.from('risk_assessments').insert(rows);
  if (error) {
    console.error('Risk assessment snapshot insert failed:', error.message);
  }
}

// ---------------------------------------------------------------------------
// Public Repository Operations
// ---------------------------------------------------------------------------
export async function getAppState(): Promise<UrbixelState> {
  if (!isSupabaseDbConfigured()) {
    return ensureLocalDb();
  }

  if (!shouldUseSupabase()) {
    if (process.env.VERCEL === '1') {
      const err = new Error(
        'Supabase tables are not initialized or reachable. Verify supabase/schema.sql has been applied and Supabase credentials are valid.',
      );
      (err as Error & { statusCode?: number }).statusCode = 503;
      throw err;
    }
    return ensureLocalDb();
  }

  const ready = await seedSupabaseIfEmpty();
  if (!ready) {
    if (process.env.VERCEL === '1') {
      const err = new Error(
        'Supabase tables are missing from the schema cache. Run supabase/schema.sql in your Supabase SQL Editor.',
      );
      (err as Error & { statusCode?: number }).statusCode = 503;
      throw err;
    }
    return ensureLocalDb();
  }

  const supabase = getSupabaseAdminClient();

  const [locRes, edgeRes, repRes, inspRes, actRes, setRes] = await Promise.all([
    supabase.from('infrastructure_locations').select('*').order('code', { ascending: true }),
    supabase.from('drainage_edges').select('*').order('id', { ascending: true }),
    supabase.from('user_reports').select('*').order('created_at', { ascending: false }).limit(200),
    supabase.from('inspection_reports').select('*').order('created_at', { ascending: false }).limit(100),
    supabase.from('maintenance_records').select('*').order('created_at', { ascending: false }).limit(100),
    supabase.from('app_settings').select('value').eq('key', 'rainfall_scenario').maybeSingle(),
  ]);

  const anyErr = locRes.error || edgeRes.error || repRes.error || inspRes.error || actRes.error;
  if (anyErr && isMissingSchemaError(anyErr)) {
    markSupabaseSchemaMissing(anyErr.message);
    if (process.env.VERCEL === '1') {
      const err = new Error(
        'Supabase tables are missing from the schema cache. Run supabase/schema.sql in your Supabase SQL Editor.',
      );
      (err as Error & { statusCode?: number }).statusCode = 503;
      throw err;
    }
    return ensureLocalDb();
  }

  if (locRes.error) throw new Error(`Failed loading locations: ${locRes.error.message}`);
  if (edgeRes.error) throw new Error(`Failed loading edges: ${edgeRes.error.message}`);
  if (repRes.error) throw new Error(`Failed loading reports: ${repRes.error.message}`);
  if (inspRes.error) throw new Error(`Failed loading inspections: ${inspRes.error.message}`);
  if (actRes.error) throw new Error(`Failed loading maintenance records: ${actRes.error.message}`);

  const rainfallScenario: RainfallScenario =
    (setRes.data?.value as RainfallScenario | undefined) ?? RAINFALL_SCENARIOS[2];

  return {
    locations: (locRes.data ?? []).map(mapLocationFromRow),
    edges: (edgeRes.data ?? []).map(mapEdgeFromRow),
    reports: (repRes.data ?? []).map(mapReportFromRow),
    inspections: (inspRes.data ?? []).map(mapInspectionFromRow),
    activities: (actRes.data ?? []).map(mapActivityFromRow),
    rainfallScenario,
    dataNotice:
      'All baseline infrastructure assets, rainfall presets, historical incidents, and preloaded reports are simulated scenario data for engineering demonstration.',
  };
}

export async function updateLocationCondition(
  nodeId: string,
  patch: { conditionDefectIndex?: number; notes?: string },
  actor: string,
): Promise<DrainageNode> {
  const now = new Date().toISOString();

  if (!shouldUseSupabase()) {
    return mutateLocalDb((state) => {
      const target = state.locations.find((l) => l.id === nodeId);
      if (!target) {
        const err = new Error('Infrastructure location not found.');
        (err as Error & { statusCode?: number }).statusCode = 404;
        throw err;
      }
      if (typeof patch.conditionDefectIndex === 'number') {
        target.conditionDefectIndex = Math.max(0, Math.min(100, Math.round(patch.conditionDefectIndex)));
      }
      if (typeof patch.notes === 'string') {
        target.notes = patch.notes.slice(0, 600);
      }
      target.lastInspectedAt = now;

      state.activities.unshift({
        id: `act-${crypto.randomBytes(5).toString('hex')}`,
        timestamp: now,
        nodeId: target.id,
        nodeName: target.name,
        actionType: 'repair',
        title: `Condition updated at ${target.code}`,
        detail: `Defect index set to ${target.conditionDefectIndex}/100.`,
        actor,
      });
      state.activities = state.activities.slice(0, 120);
      return { ...target };
    });
  }

  const supabase = getSupabaseAdminClient();
  const updatePayload: Record<string, unknown> = {
    last_inspected_at: now,
    updated_at: now,
  };
  if (typeof patch.conditionDefectIndex === 'number') {
    updatePayload.condition_defect_index = Math.max(0, Math.min(100, Math.round(patch.conditionDefectIndex)));
  }
  if (typeof patch.notes === 'string') {
    updatePayload.notes = patch.notes.slice(0, 600);
  }

  const { data, error } = await supabase
    .from('infrastructure_locations')
    .update(updatePayload)
    .eq('id', nodeId)
    .select('*')
    .maybeSingle();

  if (error) throw new Error(`Failed updating location: ${error.message}`);
  if (!data) {
    const err = new Error('Infrastructure location not found.');
    (err as Error & { statusCode?: number }).statusCode = 404;
    throw err;
  }

  const updated = mapLocationFromRow(data);
  await addActivity({
    nodeId: updated.id,
    nodeName: updated.name,
    actionType: 'repair',
    title: `Condition updated at ${updated.code}`,
    detail: `Defect index set to ${updated.conditionDefectIndex}/100.`,
    actor,
  });

  const state = await getAppState();
  await persistRiskSnapshotsToSupabase(state.locations, state.edges, state.rainfallScenario);
  return updated;
}

export async function createReport(
  input: Omit<IssueReport, 'id' | 'status' | 'createdAt' | 'updatedAt' | 'isSimulated'> & {
    storagePath?: string | null;
    userId?: string | null;
  },
): Promise<IssueReport> {
  const now = new Date().toISOString();
  const report: IssueReport = {
    id: `rep-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
    title: input.title,
    description: input.description,
    category: input.category,
    status: 'Open',
    severity: input.severity,
    nodeId: input.nodeId,
    lat: input.lat,
    lng: input.lng,
    addressLabel: input.addressLabel,
    photoUrl: input.photoUrl,
    reportedBy: input.reportedBy,
    createdAt: now,
    updatedAt: now,
    isSimulated: false,
  };

  if (!shouldUseSupabase()) {
    return mutateLocalDb((state) => {
      state.reports.unshift(report);
      const node = report.nodeId
        ? state.locations.find((l) => l.id === report.nodeId)
        : undefined;
      state.activities.unshift({
        id: `act-${crypto.randomBytes(5).toString('hex')}`,
        timestamp: now,
        nodeId: report.nodeId,
        nodeName: node?.name ?? report.addressLabel,
        actionType: 'report',
        title: `Issue reported: ${report.title}`,
        detail: `${report.category} (${report.severity}) submitted by ${report.reportedBy}.`,
        actor: report.reportedBy,
      });
      state.activities = state.activities.slice(0, 120);
      return report;
    });
  }

  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from('user_reports')
    .insert({
      id: report.id,
      title: report.title,
      description: report.description,
      category: report.category,
      status: report.status,
      severity: report.severity,
      node_id: report.nodeId,
      lat: report.lat,
      lng: report.lng,
      address_label: report.addressLabel,
      photo_url: report.photoUrl,
      storage_path: input.storagePath ?? null,
      reported_by: report.reportedBy,
      user_id: input.userId ?? null,
      is_simulated: false,
      created_at: report.createdAt,
      updated_at: report.updatedAt,
    })
    .select('*')
    .single();

  if (error) throw new Error(`Failed saving report: ${error.message}`);

  const saved = mapReportFromRow(data);
  await addActivity({
    nodeId: saved.nodeId,
    nodeName: saved.addressLabel,
    actionType: 'report',
    title: `Issue reported: ${saved.title}`,
    detail: `${saved.category} (${saved.severity}) submitted by ${saved.reportedBy}.`,
    actor: saved.reportedBy,
  });

  return saved;
}

export async function updateReportStatus(
  reportId: string,
  status: ReportStatus,
  actor: string,
): Promise<IssueReport> {
  const now = new Date().toISOString();

  if (!shouldUseSupabase()) {
    return mutateLocalDb((state) => {
      const target = state.reports.find((r) => r.id === reportId);
      if (!target) {
        const err = new Error('Report not found.');
        (err as Error & { statusCode?: number }).statusCode = 404;
        throw err;
      }
      target.status = status;
      target.updatedAt = now;
      state.activities.unshift({
        id: `act-${crypto.randomBytes(5).toString('hex')}`,
        timestamp: now,
        nodeId: target.nodeId,
        nodeName: target.addressLabel,
        actionType: status === 'Dispatched' ? 'dispatch' : status === 'Resolved' ? 'cleaning' : 'alert',
        title: `Report marked ${status}`,
        detail: `${target.title} (${target.id.toUpperCase()}).`,
        actor,
      });
      state.activities = state.activities.slice(0, 120);
      return { ...target };
    });
  }

  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from('user_reports')
    .update({ status, updated_at: now })
    .eq('id', reportId)
    .select('*')
    .maybeSingle();

  if (error) throw new Error(`Failed updating report status: ${error.message}`);
  if (!data) {
    const err = new Error('Report not found.');
    (err as Error & { statusCode?: number }).statusCode = 404;
    throw err;
  }

  const updated = mapReportFromRow(data);
  await addActivity({
    nodeId: updated.nodeId,
    nodeName: updated.addressLabel,
    actionType: status === 'Dispatched' ? 'dispatch' : status === 'Resolved' ? 'cleaning' : 'alert',
    title: `Report marked ${status}`,
    detail: `${updated.title} (${updated.id.toUpperCase()}).`,
    actor,
  });
  return updated;
}

export async function deleteReport(reportId: string): Promise<void> {
  if (!shouldUseSupabase()) {
    await mutateLocalDb((state) => {
      state.reports = state.reports.filter((r) => r.id !== reportId);
    });
    return;
  }

  const supabase = getSupabaseAdminClient();
  const { error } = await supabase.from('user_reports').delete().eq('id', reportId);
  if (error) throw new Error(`Failed deleting report: ${error.message}`);
}

export async function createInspection(
  record: InspectionRecord,
  storagePath: string | null,
  userId?: string | null,
): Promise<InspectionRecord> {
  if (!shouldUseSupabase()) {
    return mutateLocalDb((state) => {
      state.inspections.unshift(record);
      state.activities.unshift({
        id: `act-${crypto.randomBytes(5).toString('hex')}`,
        timestamp: record.createdAt,
        nodeId: record.nodeId,
        nodeName: record.nodeName,
        actionType: 'inspection',
        title: `AI inspection saved (${record.overallCondition})`,
        detail: `${record.findings.length} visual finding(s) recorded using ${record.modelName}.`,
        actor: 'AI Inspection Workflow',
      });
      state.activities = state.activities.slice(0, 120);
      return record;
    });
  }

  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from('inspection_reports')
    .insert({
      id: record.id,
      node_id: record.nodeId,
      node_name: record.nodeName,
      image_url: record.imageUrl,
      storage_path: storagePath,
      image_mime_type: record.imageMimeType,
      summary: record.summary,
      overall_condition: record.overallCondition,
      suggested_defect_index: record.suggestedDefectIndex,
      findings: record.findings,
      limitations_note: record.limitationsNote,
      model_name: record.modelName,
      confidence_supported: record.confidenceSupported,
      applied_to_node: record.appliedToNode,
      created_by: userId ?? null,
      created_at: record.createdAt,
    })
    .select('*')
    .single();

  if (error) throw new Error(`Failed saving inspection: ${error.message}`);

  await addActivity({
    nodeId: record.nodeId,
    nodeName: record.nodeName,
    actionType: 'inspection',
    title: `AI inspection saved (${record.overallCondition})`,
    detail: `${record.findings.length} visual finding(s) recorded using ${record.modelName}.`,
    actor: 'AI Inspection Workflow',
  });

  return mapInspectionFromRow(data);
}

export async function markInspectionApplied(
  inspectionId: string,
  nodeId: string,
  actor: string,
): Promise<{ inspection: InspectionRecord; node: DrainageNode }> {
  const now = new Date().toISOString();

  if (!shouldUseSupabase()) {
    return mutateLocalDb((state) => {
      const inspection = state.inspections.find((i) => i.id === inspectionId);
      if (!inspection) {
        const err = new Error('Inspection record not found.');
        (err as Error & { statusCode?: number }).statusCode = 404;
        throw err;
      }
      const node = state.locations.find((l) => l.id === nodeId);
      if (!node) {
        const err = new Error('Target infrastructure location not found.');
        (err as Error & { statusCode?: number }).statusCode = 404;
        throw err;
      }

      node.conditionDefectIndex = inspection.suggestedDefectIndex;
      node.lastInspectedAt = now;
      inspection.appliedToNode = true;
      inspection.nodeId = node.id;
      inspection.nodeName = node.name;

      state.activities.unshift({
        id: `act-${crypto.randomBytes(5).toString('hex')}`,
        timestamp: now,
        nodeId: node.id,
        nodeName: node.name,
        actionType: 'inspection',
        title: `Inspection score applied to ${node.code}`,
        detail: `Suggested defect index (${inspection.suggestedDefectIndex}/100) applied to risk engine.`,
        actor,
      });
      state.activities = state.activities.slice(0, 120);
      return { inspection: { ...inspection }, node: { ...node } };
    });
  }

  const supabase = getSupabaseAdminClient();
  const { data: inspRow, error: inspGetErr } = await supabase
    .from('inspection_reports')
    .select('*')
    .eq('id', inspectionId)
    .maybeSingle();

  if (inspGetErr) throw new Error(`Failed loading inspection: ${inspGetErr.message}`);
  if (!inspRow) {
    const err = new Error('Inspection record not found.');
    (err as Error & { statusCode?: number }).statusCode = 404;
    throw err;
  }

  const inspection = mapInspectionFromRow(inspRow);
  const node = await updateLocationCondition(
    nodeId,
    { conditionDefectIndex: inspection.suggestedDefectIndex },
    actor,
  );

  const { data: updatedInspRow, error: updErr } = await supabase
    .from('inspection_reports')
    .update({
      applied_to_node: true,
      node_id: node.id,
      node_name: node.name,
    })
    .eq('id', inspectionId)
    .select('*')
    .single();

  if (updErr) throw new Error(`Failed marking inspection applied: ${updErr.message}`);

  return { inspection: mapInspectionFromRow(updatedInspRow), node };
}

export async function addActivity(
  entry: Omit<MaintenanceActivity, 'id' | 'timestamp'>,
): Promise<MaintenanceActivity> {
  const activity: MaintenanceActivity = {
    id: `act-${crypto.randomBytes(5).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };

  if (!shouldUseSupabase()) {
    return mutateLocalDb((state) => {
      state.activities.unshift(activity);
      state.activities = state.activities.slice(0, 120);
      return activity;
    });
  }

  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from('maintenance_records')
    .insert({
      id: activity.id,
      node_id: activity.nodeId,
      node_name: activity.nodeName,
      action_type: activity.actionType,
      title: activity.title,
      detail: activity.detail,
      actor: activity.actor,
      created_at: activity.timestamp,
    })
    .select('*')
    .single();

  if (error) throw new Error(`Failed logging maintenance record: ${error.message}`);
  return mapActivityFromRow(data);
}

export async function updateRainfallScenario(
  scenario: RainfallScenario,
): Promise<RainfallScenario> {
  if (!shouldUseSupabase()) {
    return mutateLocalDb((state) => {
      state.rainfallScenario = scenario;
      return scenario;
    });
  }

  const supabase = getSupabaseAdminClient();
  const { error } = await supabase.from('app_settings').upsert(
    {
      key: 'rainfall_scenario',
      value: scenario,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' },
  );
  if (error) throw new Error(`Failed updating rainfall scenario: ${error.message}`);

  const state = await getAppState();
  await persistRiskSnapshotsToSupabase(state.locations, state.edges, scenario);
  return scenario;
}

export async function resetSimulatedDemoState(): Promise<UrbixelState> {
  const seed = createInitialSeedState();

  if (!shouldUseSupabase()) {
    return mutateLocalDb((state) => {
      state.locations = seed.locations;
      state.edges = seed.edges;
      state.reports = seed.reports;
      state.inspections = seed.inspections;
      state.activities = seed.activities;
      state.rainfallScenario = seed.rainfallScenario;
      return structuredClone(state);
    });
  }

  const supabase = getSupabaseAdminClient();
  const delInsp = await supabase.from('inspection_reports').delete().neq('id', '');
  if (delInsp.error) throw new Error(`Failed clearing inspections: ${delInsp.error.message}`);
  const delRep = await supabase.from('user_reports').delete().neq('id', '');
  if (delRep.error) throw new Error(`Failed clearing reports: ${delRep.error.message}`);
  const delAct = await supabase.from('maintenance_records').delete().neq('id', '');
  if (delAct.error) throw new Error(`Failed clearing maintenance records: ${delAct.error.message}`);
  const delRisk = await supabase.from('risk_assessments').delete().neq('scenario_id', '__never__');
  if (delRisk.error) throw new Error(`Failed clearing risk snapshots: ${delRisk.error.message}`);

  const upLoc = await supabase
    .from('infrastructure_locations')
    .upsert(seed.locations.map(mapLocationToRow), { onConflict: 'id' });
  if (upLoc.error) throw new Error(`Failed restoring locations: ${upLoc.error.message}`);
  const upEdge = await supabase.from('drainage_edges').upsert(
    seed.edges.map((e) => ({
      id: e.id,
      from_node_id: e.fromNodeId,
      to_node_id: e.toNodeId,
      length_meters: e.lengthMeters,
      pipe_diameter_mm: e.pipeDiameterMm,
      slope_percent: e.slopePercent,
      is_simulated: e.isSimulated,
    })),
    { onConflict: 'id' },
  );
  if (upEdge.error) throw new Error(`Failed restoring edges: ${upEdge.error.message}`);
  const upRep = await supabase.from('user_reports').upsert(
    seed.reports.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      category: r.category,
      status: r.status,
      severity: r.severity,
      node_id: r.nodeId,
      lat: r.lat,
      lng: r.lng,
      address_label: r.addressLabel,
      photo_url: r.photoUrl,
      reported_by: r.reportedBy,
      is_simulated: r.isSimulated,
      created_at: r.createdAt,
      updated_at: r.updatedAt,
    })),
    { onConflict: 'id' },
  );
  if (upRep.error) throw new Error(`Failed restoring reports: ${upRep.error.message}`);
  const upAct = await supabase.from('maintenance_records').upsert(
    seed.activities.map((a) => ({
      id: a.id,
      node_id: a.nodeId,
      node_name: a.nodeName,
      action_type: a.actionType,
      title: a.title,
      detail: a.detail,
      actor: a.actor,
      created_at: a.timestamp,
    })),
    { onConflict: 'id' },
  );
  if (upAct.error) throw new Error(`Failed restoring maintenance records: ${upAct.error.message}`);
  const upSet = await supabase.from('app_settings').upsert(
    {
      key: 'rainfall_scenario',
      value: seed.rainfallScenario,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' },
  );
  if (upSet.error) throw new Error(`Failed restoring rainfall scenario: ${upSet.error.message}`);

  return getAppState();
}
