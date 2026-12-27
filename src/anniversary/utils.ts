import { useEffect, useRef, useState } from 'react';
import type { Role } from './types';

export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;

export const STORAGE = {
  session: 'love.session.v1',
  name: 'love.name.v1',
  sound: 'love.sound.v1',
  draft: (code: string, role: Role, round: number) => `love.draft.v1.${code}.${role}.r${round}`,
} as const;

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function partnerOf(role: Role): Role {
  return role === 'p1' ? 'p2' : 'p1';
}

export function roleLabel(role: Role): string {
  return role === 'p1' ? 'Partner 1' : 'Partner 2';
}

export function normalizeCode(input: string): string {
  return String(input ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, CODE_LENGTH);
}

export function isValidCode(code: string): boolean {
  if (code.length !== CODE_LENGTH) return false;
  for (const ch of code) if (!CODE_ALPHABET.includes(ch)) return false;
  return true;
}

export function readInviteCode(): string {
  try {
    const raw = new URLSearchParams(window.location.search).get('room') || '';
    return normalizeCode(raw);
  } catch {
    return '';
  }
}

export function buildInviteUrl(code: string): string {
  const url = new URL('/anniversary', window.location.origin);
  url.searchParams.set('room', code);
  return url.toString();
}

export function formatDate(ts: number | null | undefined): string {
  if (!ts) return '';
  try {
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(
      new Date(ts)
    );
  } catch {
    return new Date(ts).toDateString();
  }
}

export function formatTime(ts: number | null | undefined): string {
  if (!ts) return '';
  try {
    return new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit' }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleTimeString();
  }
}

export function loadJSON<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function saveJSON(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage can be unavailable in private mode — the room still works live
  }
}

export function removeKey(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** Reads the animation state of a "has this event fired already" helper. */
export function useLatestEventId(roomEventId: string | null | undefined): string | null {
  const ref = useRef<string | null>(null);
  ref.current = roomEventId ?? null;
  return ref.current;
}

/** Ticking countdown against a server deadline, corrected by the measured clock offset. */
export function useCountdown(endsAt: number | null, clockOffset: number): number {
  const [remaining, setRemaining] = useState(() => (endsAt ? Math.max(0, endsAt - (Date.now() + clockOffset)) : 0));

  useEffect(() => {
    if (!endsAt) {
      setRemaining(0);
      return;
    }
    const tick = () => setRemaining(Math.max(0, endsAt - (Date.now() + clockOffset)));
    tick();
    const id = window.setInterval(tick, 100);
    return () => window.clearInterval(id);
  }, [endsAt, clockOffset]);

  return remaining;
}

/** Fires a callback once per new event id (ignores the event already present on mount). */
export function useRoomEvent(
  event: { id: string; kind: string } | null | undefined,
  handler: (kind: string, event: { id: string; kind: string }) => void,
  options: { skipInitial?: boolean } = {}
): void {
  const seenRef = useRef<string | null>(options.skipInitial === false ? null : event?.id ?? null);
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!event) return;
    if (seenRef.current === event.id) return;
    seenRef.current = event.id;
    handlerRef.current(event.kind, event);
  }, [event]);
}

/** Measure how long ago something happened, live. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}
