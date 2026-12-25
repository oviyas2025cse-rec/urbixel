import type { NodeType, RiskLevel, ReportStatus } from '../types/urbixel';

export function riskColorHex(level: RiskLevel): string {
  switch (level) {
    case 'Critical':
      return '#fb7185';
    case 'High':
      return '#f59e0b';
    case 'Moderate':
      return '#B7FF4A';
    case 'Low':
      return '#00C781';
  }
}

export function riskTextClass(level: RiskLevel): string {
  switch (level) {
    case 'Critical':
      return 'text-rose-400';
    case 'High':
      return 'text-amber-400';
    case 'Moderate':
      return 'text-[#B7FF4A]';
    case 'Low':
      return 'text-[#00C781]';
  }
}

export function statusTextClass(status: ReportStatus): string {
  switch (status) {
    case 'Open':
      return 'text-rose-400';
    case 'Under Review':
      return 'text-amber-400';
    case 'Dispatched':
      return 'text-[#B7FF4A]';
    case 'Resolved':
      return 'text-[#00C781]';
  }
}

export function formatNodeType(type: NodeType): string {
  switch (type) {
    case 'intake_grate':
      return 'Intake Grate';
    case 'box_culvert':
      return 'Box Culvert';
    case 'junction_chamber':
      return 'Junction Chamber';
    case 'storm_channel':
      return 'Storm Channel';
    case 'pump_station':
      return 'Pump Station';
    case 'outfall':
      return 'Outfall';
  }
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read file as data URL.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed reading selected image file.'));
    reader.readAsDataURL(file);
  });
}

export async function assetUrlToDataUrl(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error('Could not load sample inspection image.');
  }
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed encoding image.'));
    };
    reader.onerror = () => reject(new Error('Failed encoding sample image.'));
    reader.readAsDataURL(blob);
  });
}
