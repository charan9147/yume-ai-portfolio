import type { AdminData } from './types';

const STORAGE_KEY = 'love.admin.key';

export class AdminApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.code = code;
  }
}

export function loadAdminKey(): string {
  try {
    return sessionStorage.getItem(STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveAdminKey(key: string): void {
  try {
    if (key) sessionStorage.setItem(STORAGE_KEY, key);
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // sessionStorage can be unavailable in private / embedded contexts
  }
}

function humanMessage(status: number, code: string): string {
  if (status === 401 || status === 403) {
    return 'That admin key was not recognised. Check the key and try again.';
  }
  if (status === 503 && code === 'admin-not-configured') {
    return 'The admin portal is not configured on this server yet (missing LOVE_ADMIN_KEY).';
  }
  if (status === 503) {
    return 'The admin index is not ready. Deploy the realtime Worker and bind LOVE_ADMIN, then try again.';
  }
  return `The server replied with an error (${status}${code ? ` · ${code}` : ''}). Please try again.`;
}

async function readJson(res: Response): Promise<Record<string, unknown> | null> {
  try {
    const body = (await res.json()) as unknown;
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function fetchAdminData(key: string, signal?: AbortSignal): Promise<AdminData> {
  const res = await fetch('/api/love/admin/rooms', {
    method: 'GET',
    headers: { authorization: `Bearer ${key}`, accept: 'application/json' },
    cache: 'no-store',
    signal,
  });
  const body = await readJson(res);
  if (!res.ok || !body || body.ok !== true) {
    const code = typeof body?.error === 'string' ? body.error : '';
    throw new AdminApiError(res.status, code, humanMessage(res.status, code));
  }
  return {
    ok: true,
    serverNow: Number(body.serverNow) || Date.now(),
    rooms: Array.isArray(body.rooms) ? (body.rooms as AdminData['rooms']) : [],
    scores: Array.isArray(body.scores) ? (body.scores as AdminData['scores']) : [],
  };
}

export async function removeAdminRoom(key: string, code: string): Promise<void> {
  const res = await fetch(`/api/love/admin/rooms?code=${encodeURIComponent(code)}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${key}`, accept: 'application/json' },
    cache: 'no-store',
  });
  const body = await readJson(res);
  if (!res.ok || !body || body.ok !== true) {
    const errCode = typeof body?.error === 'string' ? body.error : '';
    throw new AdminApiError(res.status, errCode, humanMessage(res.status, errCode));
  }
}
