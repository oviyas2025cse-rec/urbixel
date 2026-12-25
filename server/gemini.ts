import { GoogleGenAI } from '@google/genai';
import type { InspectionFinding, NodeRiskAssessment, DrainageNode, IssueReport } from '../src/types/urbixel';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured in server environment secrets.',
    );
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export interface VisionInspectionOutput {
  summary: string;
  overallCondition: 'Severe' | 'Degraded' | 'Fair' | 'Good';
  suggestedDefectIndex: number;
  findings: InspectionFinding[];
  limitationsNote: string;
  modelName: string;
  confidenceSupported: false;
}

const INSPECTION_MODEL = 'gemini-helium';

const INSPECTION_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description: 'Concise engineering summary describing only what is visibly observable in the photograph.',
    },
    overallCondition: {
      type: 'string',
      enum: ['Severe', 'Degraded', 'Fair', 'Good'],
      description: 'Qualitative visible condition class of the drainage or urban infrastructure shown.',
    },
    suggestedDefectIndex: {
      type: 'integer',
      description: 'Estimated visual blockage/defect index from 0 (clear intact) to 100 (severely blocked or damaged). Must be grounded in visible evidence only.',
    },
    findings: {
      type: 'array',
      description: 'Specific observable drainage blockage, waste, sediment, vegetation, waterlogging, or structural defect findings.',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          category: {
            type: 'string',
            enum: [
              'blockage',
              'waste',
              'structural_defect',
              'sediment',
              'vegetation',
              'standing_water',
              'clear',
            ],
          },
          severity: {
            type: 'string',
            enum: ['Critical', 'High', 'Moderate', 'Low'],
          },
          visualEvidence: {
            type: 'string',
            description: 'Exact visible cues (location in frame, material, approximate coverage, cracking pattern) supporting this finding.',
          },
          recommendedAction: { type: 'string' },
        },
        required: ['title', 'category', 'severity', 'visualEvidence', 'recommendedAction'],
      },
    },
    limitationsNote: {
      type: 'string',
      description: 'Clear note on what cannot be confirmed from a single photograph (e.g., subsurface pipe blockages, structural depth, hydraulic capacity).',
    },
  },
  required: [
    'summary',
    'overallCondition',
    'suggestedDefectIndex',
    'findings',
    'limitationsNote',
  ],
};

function clampInt(val: unknown, fallback: number): number {
  const num = typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : fallback;
  return Math.max(0, Math.min(100, num));
}

export async function inspectInfrastructureImage(
  base64Data: string,
  mimeType: string,
  contextNote?: string,
): Promise<VisionInspectionOutput> {
  const ai = getGeminiClient();

  const prompt = [
    'Analyze this urban drainage or civil infrastructure photograph strictly from visible visual evidence.',
    'Identify any visible drainage blockage, waste/plastic accumulation, sediment/silt buildup, vegetation intrusion, standing water, or structural defects (cracks, spalling, grate damage).',
    'If the image does not show drainage or urban infrastructure, clearly state that in the summary and limitationsNote, keep overallCondition conservative, and report what is visible without inventing defects.',
    'If the drain appears clear and unobstructed, include a "clear" finding explaining the unobstructed flow evidence and assign a low suggestedDefectIndex (0-20).',
    'Do not claim calibrated probability or confidence percentages. Do not speculate on unseen underground conditions.',
    contextNote ? `Field operator context note: ${contextNote}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const interaction = await ai.interactions.create({
    model: INSPECTION_MODEL,
    system_instruction:
      'You are a careful municipal civil and stormwater inspection assistant. Base every finding solely on visible pixels, state visual evidence precisely, and acknowledge single-image limitations honestly.',
    input: [
      {
        type: 'image',
        mime_type: mimeType,
        data: base64Data,
      },
      {
        type: 'text',
        text: prompt,
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: INSPECTION_RESPONSE_SCHEMA,
    },
    store: false,
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('The vision model returned an empty response.');
  }

  let parsed: Partial<VisionInspectionOutput>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('The vision model returned an unreadable structured response.');
  }

  const validConditions = new Set(['Severe', 'Degraded', 'Fair', 'Good']);
  const overallCondition =
    parsed.overallCondition && validConditions.has(parsed.overallCondition)
      ? parsed.overallCondition
      : 'Fair';

  const findings: InspectionFinding[] = Array.isArray(parsed.findings)
    ? parsed.findings.slice(0, 8).map((f) => ({
        title: String(f?.title ?? 'Observed condition').slice(0, 140),
        category: (
          [
            'blockage',
            'waste',
            'structural_defect',
            'sediment',
            'vegetation',
            'standing_water',
            'clear',
          ].includes(String(f?.category))
            ? f.category
            : 'clear'
        ) as InspectionFinding['category'],
        severity: (
          ['Critical', 'High', 'Moderate', 'Low'].includes(String(f?.severity))
            ? f.severity
            : 'Moderate'
        ) as InspectionFinding['severity'],
        visualEvidence: String(f?.visualEvidence ?? 'No additional visual cue reported.').slice(0, 400),
        recommendedAction: String(f?.recommendedAction ?? 'Perform routine visual verification.').slice(0, 300),
      }))
    : [];

  return {
    summary: String(parsed.summary ?? 'Visual inspection completed.').slice(0, 600),
    overallCondition,
    suggestedDefectIndex: clampInt(parsed.suggestedDefectIndex, 35),
    findings,
    limitationsNote: String(
      parsed.limitationsNote ??
        'Single-image assessment reflects surface visibility only and cannot confirm subsurface flow capacity or hidden structural deterioration.',
    ).slice(0, 400),
    modelName: INSPECTION_MODEL,
    confidenceSupported: false,
  };
}

export async function generateExecutiveBriefing(input: {
  scenarioLabel: string;
  rainfallMmHr: number;
  locations: DrainageNode[];
  risks: Record<string, NodeRiskAssessment>;
  openReports: IssueReport[];
}): Promise<{ text: string; modelName: string }> {
  const ai = getGeminiClient();

  const sorted = [...input.locations]
    .sort(
      (a, b) =>
        (input.risks[b.id]?.totalScore ?? 0) - (input.risks[a.id]?.totalScore ?? 0),
    )
    .slice(0, 6)
    .map((n) => {
      const r = input.risks[n.id];
      return `- ${n.code} ${n.name} (${n.zone}): score ${r?.totalScore ?? 0}/100 (${r?.level ?? 'Low'}), defect ${n.conditionDefectIndex}/100, downstream affected ${r?.downstreamAffectedCount ?? 0}`;
    })
    .join('\n');

  const prompt = [
    `Write a concise, practical municipal executive briefing (max 220 words, structured in 3 short paragraphs with plain headings: Situation Summary, Priority Actions, Model Caveats) for the URBIXEL drainage network under the simulated rainfall scenario "${input.scenarioLabel}" (${input.rainfallMmHr} mm/hr).`,
    `Total monitored nodes: ${input.locations.length}. Open/active reports: ${input.openReports.length}.`,
    `Top priority nodes:\n${sorted}`,
    'Explicitly state that all metrics are heuristic risk indices on simulated scenario data and are not validated flood forecasts. Do not invent sensor readings or weather forecasts.',
  ].join('\n\n');

  const interaction = await ai.interactions.create({
    model: INSPECTION_MODEL,
    system_instruction:
      'You are an urban drainage engineering strategist writing crisp briefings for municipal decision-makers. Use plain, direct language with zero hype.',
    input: prompt,
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Executive briefing generation returned empty text.');
  }

  return { text, modelName: INSPECTION_MODEL };
}
