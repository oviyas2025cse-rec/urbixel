import type {
  DrainageNode,
  InspectionRecord,
  IssueReport,
  MaintenanceActivity,
  RainfallScenario,
  ReportStatus,
  UrbixelState,
} from '../types/urbixel';

let inMemoryAccessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export interface ApiMeta {
  storageMode: 'supabase' | 'local_file';
  supabaseConfigured?: boolean;
  schemaPending?: boolean;
  authConfigured: boolean;
  geminiConfigured: boolean;
}

export interface AuthUser {
  id: string;
  email: string | null;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  };

  if (inMemoryAccessToken) {
    headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }

  const res = await fetch(url, { ...init, headers });
  const contentType = res.headers.get('content-type') ?? '';
  const payload = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const message =
      (payload && typeof payload.error === 'string' && payload.error) ||
      `Request failed with status ${res.status}.`;
    throw new Error(message);
  }

  return payload as T;
}

export const api = {
  getMeta(): Promise<ApiMeta> {
    return requestJson<ApiMeta>('/api/meta');
  },

  getState(): Promise<UrbixelState> {
    return requestJson<UrbixelState>('/api/state');
  },

  updateScenario(scenario: Partial<RainfallScenario> & { intensityMmHr: number }): Promise<RainfallScenario> {
    return requestJson<RainfallScenario>('/api/scenario', {
      method: 'PATCH',
      body: JSON.stringify(scenario),
    });
  },

  updateLocation(
    nodeId: string,
    patch: { conditionDefectIndex?: number; notes?: string },
  ): Promise<DrainageNode> {
    return requestJson<DrainageNode>(`/api/locations/${encodeURIComponent(nodeId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  createReport(payload: {
    title: string;
    description: string;
    category: IssueReport['category'];
    severity: IssueReport['severity'];
    nodeId: string | null;
    lat: number;
    lng: number;
    addressLabel: string;
    reportedBy?: string;
    photoDataUrl?: string | null;
  }): Promise<IssueReport> {
    return requestJson<IssueReport>('/api/reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateReportStatus(reportId: string, status: ReportStatus): Promise<IssueReport> {
    return requestJson<IssueReport>(`/api/reports/${encodeURIComponent(reportId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  deleteReport(reportId: string): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(`/api/reports/${encodeURIComponent(reportId)}`, {
      method: 'DELETE',
    });
  },

  inspectImage(payload: {
    imageDataUrl: string;
    nodeId: string | null;
    nodeName?: string;
    contextNote?: string;
  }): Promise<InspectionRecord> {
    return requestJson<InspectionRecord>('/api/inspect', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  applyInspection(
    inspectionId: string,
    nodeId: string,
  ): Promise<{ inspection: InspectionRecord; node: DrainageNode }> {
    return requestJson<{ inspection: InspectionRecord; node: DrainageNode }>(
      `/api/inspections/${encodeURIComponent(inspectionId)}/apply`,
      {
        method: 'POST',
        body: JSON.stringify({ nodeId }),
      },
    );
  },

  logActivity(payload: {
    nodeId: string | null;
    nodeName: string;
    actionType: MaintenanceActivity['actionType'];
    title: string;
    detail: string;
  }): Promise<MaintenanceActivity> {
    return requestJson<MaintenanceActivity>('/api/activities', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  generateBriefing(): Promise<{ text: string; modelName: string }> {
    return requestJson<{ text: string; modelName: string }>('/api/briefing', {
      method: 'POST',
    });
  },

  resetDemo(): Promise<UrbixelState> {
    return requestJson<UrbixelState>('/api/reset-demo', {
      method: 'POST',
    });
  },

  signIn(email: string, password: string): Promise<{ user: AuthUser; accessToken: string }> {
    return requestJson<{ user: AuthUser; accessToken: string }>('/api/auth/signin', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  signUp(
    email: string,
    password: string,
  ): Promise<{ user: AuthUser | null; accessToken: string | null; needsEmailConfirmation: boolean }> {
    return requestJson('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  signOut(): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>('/api/auth/signout', { method: 'POST' });
  },
};
