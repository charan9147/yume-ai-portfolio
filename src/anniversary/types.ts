import type { TierId } from '../../shared/love-data.js';

export type Role = 'p1' | 'p2';
export type Phase =
  | 'lobby'
  | 'quiz'
  | 'reveal_ready'
  | 'revealed'
  | 'celebration'
  | 'celebrated'
  | 'finale';

export type EventKind =
  | 'room_created'
  | 'partner_joined'
  | 'quiz_started'
  | 'answer_submitted'
  | 'both_submitted'
  | 'reveal_waiting'
  | 'score_revealed'
  | 'celebration_started'
  | 'cake_ready'
  | 'cake_cut'
  | 'celebrate_again'
  | 'activity_new'
  | 'timer_started'
  | 'activity_ready'
  | 'activity_completed'
  | 'finale'
  | 'quiz_restarted';

export type LoveAction =
  | 'start_quiz'
  | 'progress'
  | 'submit_answers'
  | 'reveal_click'
  | 'enter_celebration'
  | 'cut_cake'
  | 'celebrate_again'
  | 'next_activity'
  | 'start_timer'
  | 'mark_activity_done'
  | 'go_finale'
  | 'replay_quiz';

export interface MatchItem {
  q: number;
  p1: number;
  p2: number;
  match: boolean;
}

export interface QuizResult {
  score: number;
  matchedCount: number;
  matches: MatchItem[];
  tier: TierId;
}

export interface LastEvent {
  id: string;
  seq: number;
  kind: EventKind;
  by: Role | 'system';
  at: number;
}

export interface RoomActivity {
  id: string;
  nonce: number;
  startedAt: number;
}

export interface CompletedActivity {
  id: string;
  nonce: number;
  at: number;
}

export interface PublicState {
  code: string;
  phase: Phase;
  round: number;
  createdAt: number;
  updatedAt: number;
  names: { p1: string; p2: string | null };
  online: { p1: boolean; p2: boolean };
  progress: { p1: number; p2: number };
  submitted: { p1: boolean; p2: boolean };
  revealClicks: { p1: boolean; p2: boolean };
  result: QuizResult | null;
  revealedAt: number | null;
  cakeCuts: { p1: boolean; p2: boolean };
  cakeCut: boolean;
  cakeCutAt: number | null;
  activity: RoomActivity | null;
  activityNumber: number;
  activityDone: { p1: boolean; p2: boolean };
  activityCompletedAt: number | null;
  completedActivities: CompletedActivity[];
  timerEndsAt: number | null;
  timerSeconds: number | null;
  timerStartedAt: number | null;
  finaleAt: number | null;
  eventSeq: number;
  lastEvent: LastEvent | null;
}

export interface Session {
  code: string;
  role: Role;
  token: string;
  name: string;
}

export type ServerMessage =
  | {
      type: 'welcome';
      role: Role;
      code: string;
      token: string;
      state: PublicState;
      serverNow: number;
    }
  | { type: 'state'; state: PublicState; serverNow: number }
  | { type: 'ack'; actionId?: string; event?: LastEvent | null }
  | { type: 'error'; actionId?: string; code: string; message: string }
  | { type: 'fatal'; code: string; message: string }
  | { type: 'pong'; t?: number; serverNow: number };

export interface ActionResult {
  ok: boolean;
  code?: string;
  message?: string;
  event?: LastEvent | null;
}

export interface FatalInfo {
  code: string;
  message: string;
}

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'fatal';
