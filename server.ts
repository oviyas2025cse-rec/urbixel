import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { z } from 'zod';
import { RAINFALL_SCENARIOS } from './src/data/seedData';
import { assessNetworkRisk } from './src/engine/riskEngine';
import { generateExecutiveBriefing, inspectInfrastructureImage } from './server/gemini';
import {
  addActivity,
  createInspection,
  createReport,
  deleteReport,
  getAppState,
  isSupabaseSchemaPending,
  markInspectionApplied,
  persistUploadedImage,
  resetSimulatedDemoState,
  resolveSafeUploadPath,
  updateLocationCondition,
  updateRainfallScenario,
  updateReportStatus,
} from './server/repository';
import {
  getSupabaseAuthClient,
  isSupabaseAuthConfigured,
  isSupabaseDbConfigured,
} from './server/supabase';
import type { InspectionRecord } from './src/types/urbixel';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

app.disable('x-powered-by');
app.use(express.json({ limit: '10mb' }));

// Helper to verify optional Bearer token against Supabase Auth when configured
async function resolveAuthenticatedUser(req: Request): Promise<{ id: string; email: string | null } | null> {
  if (!isSupabaseAuthConfigured()) return null;
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  try {
    const supabaseAuth = getSupabaseAuthClient();
    const { data, error } = await supabaseAuth.auth.getUser(token);
    if (error || !data?.user) return null;
    return { id: data.user.id, email: data.user.email ?? null };
  } catch {
    return null;
  }
}

const allowedImageMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

function parseBase64DataUrl(dataUrl: string): { mimeType: string; base64: string; buffer: Buffer } | null {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
  if (!match) return null;
  const mimeType = match[1];
  const base64 = match[2].replace(/\s+/g, '');
  if (!allowedImageMimeTypes.has(mimeType)) return null;
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) return null;
  return { mimeType, base64, buffer };
}

function sendError(res: Response, err: unknown, fallback = 'Unexpected server error.'): void {
  const maybeErr = err as Error & { statusCode?: number; status?: number };
  const status = maybeErr?.statusCode ?? maybeErr?.status ?? 500;
  const safeStatus = status >= 400 && status < 600 ? status : 500;
  console.error('[URBIXEL API]', maybeErr?.message ?? err);
  res.status(safeStatus).json({
    error: maybeErr?.message || fallback,
  });
}

// ---------------------------------------------------------------------------
// Configuration Capabilities (never exposes keys or secrets)
// ---------------------------------------------------------------------------
app.get('/api/meta', (_req, res) => {
  const schemaPending = isSupabaseSchemaPending();
  res.json({
    storageMode: isSupabaseDbConfigured() && !schemaPending ? 'supabase' : 'local_file',
    schemaPending,
    authConfigured: isSupabaseAuthConfigured(),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  });
});

// ---------------------------------------------------------------------------
// Optional Supabase Auth Server Proxy (keeps keys off client)
// ---------------------------------------------------------------------------
const authCredsSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(6).max(128),
});

app.post('/api/auth/signup', async (req, res) => {
  if (!isSupabaseAuthConfigured()) {
    res.status(503).json({
      error: 'Supabase authentication is not configured. Add SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY to environment secrets.',
    });
    return;
  }
  const parsed = authCredsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid email address and password (minimum 6 characters).' });
    return;
  }
  try {
    const supabaseAuth = getSupabaseAuthClient();
    const { data, error } = await supabaseAuth.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
    });
    if (error) {
      res.status(400).json({ error: error.message });
      return;
    }
    res.json({
      user: data.user ? { id: data.user.id, email: data.user.email } : null,
      accessToken: data.session?.access_token ?? null,
      needsEmailConfirmation: Boolean(data.user && !data.session),
    });
  } catch (err) {
    sendError(res, err, 'Unable to complete sign up.');
  }
});

app.post('/api/auth/signin', async (req, res) => {
  if (!isSupabaseAuthConfigured()) {
    res.status(503).json({
      error: 'Supabase authentication is not configured. Add SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY to environment secrets.',
    });
    return;
  }
  const parsed = authCredsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid email address and password.' });
    return;
  }
  try {
    const supabaseAuth = getSupabaseAuthClient();
    const { data, error } = await supabaseAuth.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });
    if (error || !data.session || !data.user) {
      res.status(401).json({ error: error?.message || 'Invalid email or password.' });
      return;
    }
    res.json({
      user: { id: data.user.id, email: data.user.email },
      accessToken: data.session.access_token,
    });
  } catch (err) {
    sendError(res, err, 'Unable to sign in.');
  }
});

app.get('/api/auth/session', async (req, res) => {
  const user = await resolveAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'No active authenticated session.' });
    return;
  }
  res.json({ user });
});

app.post('/api/auth/signout', (_req, res) => {
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Uploaded image serving (local fallback storage only, strictly confined)
// ---------------------------------------------------------------------------
app.get('/api/uploads/:filename', async (req, res) => {
  const safePath = resolveSafeUploadPath(req.params.filename);
  if (!safePath) {
    res.status(400).json({ error: 'Invalid filename.' });
    return;
  }
  try {
    const data = await fs.readFile(safePath);
    const ext = path.extname(safePath).toLowerCase();
    const mime =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(data);
  } catch {
    res.status(404).json({ error: 'Image not found.' });
  }
});

// ---------------------------------------------------------------------------
// Core Application State & Scenario Routes
// ---------------------------------------------------------------------------
app.get('/api/state', async (_req, res) => {
  try {
    const state = await getAppState();
    res.json(state);
  } catch (err) {
    sendError(res, err, 'Failed to load infrastructure state.');
  }
});

const scenarioSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  label: z.string().min(1).max(80).optional(),
  intensityMmHr: z.number().min(0).max(200),
  durationHours: z.number().min(0).max(72).optional(),
  description: z.string().max(300).optional(),
});

app.patch('/api/scenario', async (req, res) => {
  const parsed = scenarioSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid rainfall scenario parameters.' });
    return;
  }
  try {
    const preset = parsed.data.id
      ? RAINFALL_SCENARIOS.find((s) => s.id === parsed.data.id)
      : undefined;
    const scenario = preset
      ? preset
      : {
          id: 'custom-scenario',
          label: parsed.data.label || 'Custom Scenario',
          intensityMmHr: Math.round(parsed.data.intensityMmHr),
          durationHours: parsed.data.durationHours ?? 2,
          description:
            parsed.data.description ||
            `User-configured simulated intensity (${Math.round(parsed.data.intensityMmHr)} mm/hr).`,
          isSimulated: true as const,
        };
    const saved = await updateRainfallScenario(scenario);
    res.json(saved);
  } catch (err) {
    sendError(res, err, 'Failed updating rainfall scenario.');
  }
});

const updateLocationSchema = z.object({
  conditionDefectIndex: z.number().min(0).max(100).optional(),
  notes: z.string().max(600).optional(),
});

app.patch('/api/locations/:id', async (req, res) => {
  const parsed = updateLocationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid location update fields.' });
    return;
  }
  try {
    const user = await resolveAuthenticatedUser(req);
    const updated = await updateLocationCondition(
      req.params.id,
      parsed.data,
      user?.email || 'Operations Console',
    );
    res.json(updated);
  } catch (err) {
    sendError(res, err, 'Failed updating infrastructure location.');
  }
});

// ---------------------------------------------------------------------------
// Reports CRUD
// ---------------------------------------------------------------------------
const createReportSchema = z.object({
  title: z.string().trim().min(4, 'Title must be at least 4 characters.').max(140),
  description: z.string().trim().min(8, 'Description must be at least 8 characters.').max(1200),
  category: z.enum([
    'Blocked Drain',
    'Waste Accumulation',
    'Structural Crack',
    'Standing Water',
    'Damaged Grate',
    'Silt Buildup',
  ]),
  severity: z.enum(['Critical', 'High', 'Moderate', 'Low']),
  nodeId: z.string().max(64).nullable().optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  addressLabel: z.string().trim().min(2).max(180),
  reportedBy: z.string().trim().min(2).max(100).optional(),
  photoDataUrl: z.string().nullable().optional(),
});

app.post('/api/reports', async (req, res) => {
  const parsed = createReportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid report payload.' });
    return;
  }
  try {
    const user = await resolveAuthenticatedUser(req);
    let photoUrl: string | null = null;
    let storagePath: string | null = null;

    if (parsed.data.photoDataUrl) {
      const parsedImg = parseBase64DataUrl(parsed.data.photoDataUrl);
      if (!parsedImg) {
        res.status(400).json({ error: 'Report image must be a valid JPEG, PNG, or WebP under 5 MB.' });
        return;
      }
      const uploaded = await persistUploadedImage(parsedImg.buffer, parsedImg.mimeType, 'reports');
      photoUrl = uploaded.url;
      storagePath = uploaded.storagePath;
    }

    const saved = await createReport({
      title: parsed.data.title,
      description: parsed.data.description,
      category: parsed.data.category,
      severity: parsed.data.severity,
      nodeId: parsed.data.nodeId || null,
      lat: parsed.data.lat,
      lng: parsed.data.lng,
      addressLabel: parsed.data.addressLabel,
      photoUrl,
      storagePath,
      reportedBy: parsed.data.reportedBy || user?.email || 'Field Operator',
      userId: user?.id ?? null,
    });

    res.status(201).json(saved);
  } catch (err) {
    sendError(res, err, 'Failed to submit infrastructure report.');
  }
});

const updateStatusSchema = z.object({
  status: z.enum(['Open', 'Under Review', 'Dispatched', 'Resolved']),
});

app.patch('/api/reports/:id', async (req, res) => {
  const parsed = updateStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid report status value.' });
    return;
  }
  try {
    const user = await resolveAuthenticatedUser(req);
    const updated = await updateReportStatus(
      req.params.id,
      parsed.data.status,
      user?.email || 'Operations Console',
    );
    res.json(updated);
  } catch (err) {
    sendError(res, err, 'Failed to update report status.');
  }
});

app.delete('/api/reports/:id', async (req, res) => {
  try {
    await deleteReport(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err, 'Failed to delete report.');
  }
});

// ---------------------------------------------------------------------------
// AI Infrastructure Inspection (Gemini Vision — Server-Side Only)
// ---------------------------------------------------------------------------
const inspectSchema = z.object({
  imageDataUrl: z.string().min(30),
  nodeId: z.string().max(64).nullable().optional(),
  nodeName: z.string().max(140).optional(),
  contextNote: z.string().max(400).optional(),
});

app.post('/api/inspect', async (req, res) => {
  const parsed = inspectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please attach a valid infrastructure image before running analysis.' });
    return;
  }

  const parsedImg = parseBase64DataUrl(parsed.data.imageDataUrl);
  if (!parsedImg) {
    res.status(400).json({ error: 'Image must be JPEG, PNG, or WebP format and under 5 MB.' });
    return;
  }

  try {
    const user = await resolveAuthenticatedUser(req);
    const result = await inspectInfrastructureImage(
      parsedImg.base64,
      parsedImg.mimeType,
      parsed.data.contextNote,
    );

    const uploaded = await persistUploadedImage(
      parsedImg.buffer,
      parsedImg.mimeType,
      'inspections',
    );

    const record: InspectionRecord = {
      id: `insp-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      nodeId: parsed.data.nodeId || null,
      nodeName: parsed.data.nodeName || 'Unassigned Location',
      imageUrl: uploaded.url,
      imageMimeType: parsedImg.mimeType,
      summary: result.summary,
      overallCondition: result.overallCondition,
      suggestedDefectIndex: result.suggestedDefectIndex,
      findings: result.findings,
      limitationsNote: result.limitationsNote,
      modelName: result.modelName,
      confidenceSupported: result.confidenceSupported,
      createdAt: new Date().toISOString(),
      appliedToNode: false,
    };

    const saved = await createInspection(record, uploaded.storagePath, user?.id ?? null);
    res.status(201).json(saved);
  } catch (err) {
    sendError(res, err, 'Gemini vision inspection failed. Please try again.');
  }
});

app.post('/api/inspections/:id/apply', async (req, res) => {
  const bodySchema = z.object({ nodeId: z.string().min(1).max(64) });
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Select a target drainage node.' });
    return;
  }
  try {
    const user = await resolveAuthenticatedUser(req);
    const result = await markInspectionApplied(
      req.params.id,
      parsed.data.nodeId,
      user?.email || 'Operations Console',
    );
    res.json(result);
  } catch (err) {
    sendError(res, err, 'Failed applying inspection findings to location.');
  }
});

// ---------------------------------------------------------------------------
// Activity & Analytics Briefing Routes
// ---------------------------------------------------------------------------
const logActivitySchema = z.object({
  nodeId: z.string().max(64).nullable().optional(),
  nodeName: z.string().min(1).max(160),
  actionType: z.enum(['alert', 'inspection', 'dispatch', 'repair', 'cleaning', 'report', 'simulation']),
  title: z.string().min(2).max(160),
  detail: z.string().min(2).max(500),
});

app.post('/api/activities', async (req, res) => {
  const parsed = logActivitySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid maintenance activity entry.' });
    return;
  }
  try {
    const user = await resolveAuthenticatedUser(req);
    const created = await addActivity({
      nodeId: parsed.data.nodeId ?? null,
      nodeName: parsed.data.nodeName,
      actionType: parsed.data.actionType,
      title: parsed.data.title,
      detail: parsed.data.detail,
      actor: user?.email || 'Operations Console',
    });
    res.status(201).json(created);
  } catch (err) {
    sendError(res, err, 'Failed logging activity.');
  }
});

app.post('/api/briefing', async (_req, res) => {
  try {
    const state = await getAppState();
    const risks = assessNetworkRisk(
      state.locations,
      state.edges,
      state.rainfallScenario.intensityMmHr,
    );
    const openReports = state.reports.filter((r) => r.status !== 'Resolved');
    const briefing = await generateExecutiveBriefing({
      scenarioLabel: state.rainfallScenario.label,
      rainfallMmHr: state.rainfallScenario.intensityMmHr,
      locations: state.locations,
      risks,
      openReports,
    });
    res.json(briefing);
  } catch (err) {
    sendError(res, err, 'Failed to generate executive briefing.');
  }
});

app.post('/api/reset-demo', async (_req, res) => {
  try {
    const reset = await resetSimulatedDemoState();
    res.json(reset);
  } catch (err) {
    sendError(res, err, 'Failed resetting simulated demo dataset.');
  }
});

// Unknown API routes return clean JSON 404
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Global error guard
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  sendError(res, err, 'Internal server error.');
});

// ---------------------------------------------------------------------------
// Mount Vite middleware in dev, static dist/ in production
// ---------------------------------------------------------------------------
async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`URBIXEL server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start URBIXEL server:', err);
  process.exit(1);
});
