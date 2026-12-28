export interface PairFlags {
  p1: boolean;
  p2: boolean;
}

export interface AdminRoom {
  code: string;
  phase: string;
  round: number;
  p1: string | null;
  p2: string | null;
  joined: boolean;
  createdAt: number | null;
  updatedAt: number | null;
  revealed: boolean;
  score: number | null;
  matchedCount: number | null;
  tier: string | null;
  matches: boolean[] | null;
  revealedAt: number | null;
  progress: { p1: number; p2: number };
  submitted: PairFlags;
  revealClicks: PairFlags;
  cakeCut: boolean;
  cakeCutAt: number | null;
  activitiesDone: number;
  activityDone: PairFlags;
  finaleAt: number | null;
}

export interface AdminScore {
  code: string;
  round: number;
  p1: string | null;
  p2: string | null;
  score: number;
  matchedCount: number;
  tier: string | null;
  matches: boolean[] | null;
  revealedAt: number;
  cakeCut: boolean;
  cakeCutAt: number | null;
  activitiesDone: number;
  finaleAt: number | null;
  updatedAt: number | null;
}

export interface AdminData {
  ok: true;
  serverNow: number;
  rooms: AdminRoom[];
  scores: AdminScore[];
}
