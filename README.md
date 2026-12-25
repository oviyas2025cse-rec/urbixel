# URBIXEL — AI-Powered Urban Infrastructure Intelligence Platform

URBIXEL transforms urban drainage management from reactive issue reporting into explainable predictive risk intelligence, network dependency analysis, and what-if intervention simulation.

## Core Modules

1. **Command Center** — Executive overview of monitored assets, open field reports, critical/high-risk counts, rainfall scenario selector, risk distribution charts, and maintenance activity timeline.
2. **AI Infrastructure Inspection** — Photo upload and preview backed by server-side **Gemini Vision** (`gemini-helium`) via the `@google/genai` Interactions API. Returns structured findings with visible evidence, defect severity, suggested defect index, and limitations without fabricating confidence values.
3. **Predictive Risk Engine** — Deterministic, transparent heuristic risk model weighting infrastructure condition (32%), rainfall intensity (24%), geographic vulnerability (18%), historical waterlogging incidents (14%), and upstream network dependency pressure (12%). Clearly documented as an explainable risk index rather than a validated flood forecast.
4. **Geospatial Intelligence** — Interactive Leaflet + OpenStreetMap map with risk-coded drainage assets, directed network conduits, downstream impact highlighting, and location-linked reports.
5. **Infrastructure Dependency Engine** — Directed graph model with cycle-safe BFS traversal tracing upstream contributors and downstream blast radius with plain-language hydraulic backup explanations.
6. **What-If Intervention Simulator** — Simulate cleaning, inspecting, repairing, or upgrading one or multiple connected nodes and compare before-and-after risk scores, priority rank shifts, indirect downstream cascade reductions, and explicit calculation assumptions.
7. **Smart Maintenance Prioritization** — Ranked maintenance queue combining composite risk, downstream asset exposure, and open report volume with clear prioritization rationales.
8. **Reporting System** — Submit infrastructure issues with photos, categories, severity, and GPS coordinates, plus status tracking (`Open → Under Review → Dispatched → Resolved`).
9. **Analytics & Report Generation** — Zone risk breakdown, scenario comparison, printable executive brief, CSV export, JSON export, and optional server-side Gemini executive narrative generation.

## Architecture & Security

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Leaflet, Recharts, Lucide React
- **Backend**: Node.js + Express (`server.ts`)
- **Database & Storage**: Supabase PostgreSQL + Supabase Storage (`urbixel-images` bucket) accessed securely through server-side `@supabase/supabase-js` clients (secret keys never leave the server)
- **Authentication**: Optional server-side Supabase Auth proxy (`/api/auth/signin`, `/api/auth/signup`, `/api/auth/session`, `/api/auth/signout`) holding short-lived access tokens strictly in client memory
- **AI Vision**: Server-side `@google/genai` Interactions API (`ai.interactions.create`) reading `GEMINI_API_KEY` from `process.env`
- **Local Preview Fallback**: When `SUPABASE_URL` / `SUPABASE_SECRET_KEY` are not yet set in the environment, the backend persists state atomically to `data/urbixel-db.json` and uploaded images to `data/uploads/`. Once Supabase secrets are configured and `supabase/schema.sql` is applied, the server automatically operates against Supabase PostgreSQL and Storage.

## Environment Variables

Configure these in **Settings > Secrets** (or `.env` for local self-hosting):

| Variable | Scope | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Server-only | Gemini Vision inspection & executive brief generation |
| `SUPABASE_URL` | Server-only | Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable (RLS-scoped) | Supabase Auth proxy client (safe with RLS; kept server-proxied here) |
| `SUPABASE_SECRET_KEY` | Server-only | Supabase PostgreSQL & Storage server client (never expose to browser/logs) |
| `SUPABASE_STORAGE_BUCKET` | Server-only | Image bucket name (default: `urbixel-images`) |

## Supabase Setup

1. Create a Supabase project and open the **SQL Editor**.
2. Paste and execute `supabase/schema.sql` to create all tables (`infrastructure_locations`, `drainage_edges`, `inspection_reports`, `risk_assessments`, `user_reports`, `maintenance_records`, `app_settings`), indexes, RLS policies, and the `urbixel-images` storage bucket.
3. Add `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SECRET_KEY` to your environment secrets.
4. Restart the server; URBIXEL will automatically seed initial simulated baseline nodes on first read if `infrastructure_locations` is empty.

## Local Development & Verification

```bash
npm install
npm run dev
```

Run unit tests for the risk, dependency, simulation, and maintenance engines:

```bash
npx --yes tsx --test src/engine/engines.test.ts
```

Type-check and build for production:

```bash
npm run lint
npm run build
npm run start
```

## Data Transparency Notice

All preloaded drainage assets, network topology, rainfall scenarios, historical incident counts, and seeded field reports are **simulated scenario data** designed for engineering demonstration. Risk scores are deterministic heuristic indices—not validated real-world hydrodynamic flood predictions. Live weather and IoT sensor telemetry are intentionally not fabricated.
