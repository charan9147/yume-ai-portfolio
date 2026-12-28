/**
 * Anniversary Couple Quiz — room state machine.
 *
 * Pure, deterministic logic shared by the local Node realtime server and the
 * Cloudflare Durable Object worker. Nothing in here touches the network, the
 * filesystem or a clock: callers pass `now` and the engine mutates / returns
 * plain JSON so a room can be persisted as-is.
 *
 * Trust boundary: every rule (host-only start, exactly one submission per
 * partner, joint reveal, joint cake cut, score >= 60 gate, at-least-one
 * challenge before the finale) is enforced here, never in the browser.
 */

import {
  ACTIVITIES,
  CAKE_MIN_SCORE,
  MAX_NAME_LENGTH,
  OPTIONS_PER_QUESTION,
  POINTS_PER_MATCH,
  QUESTIONS,
  ROOM_CODE_LENGTH,
  ROOM_EXPIRY_DAYS,
  TOTAL_QUESTIONS,
  activityById,
  tierForScore,
} from './love-data.js';

export const ROOM_EXPIRY_MS = ROOM_EXPIRY_DAYS * 24 * 60 * 60 * 1000;
export const MAX_MESSAGE_BYTES = 4096;

/** Unambiguous alphabet: no 0/O or 1/I/L to avoid mis-read codes. */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_PATTERN = new RegExp(`^[${CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

const REVEALED_PHASES = new Set(['revealed', 'celebration', 'celebrated', 'finale']);

function randomInts(length) {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

/** Create a 6-character room code from a cryptographically random source. */
export function generateRoomCode() {
  const bytes = randomInts(ROOM_CODE_LENGTH);
  let out = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
    // 248 is the largest multiple of the alphabet size (31) below 256; using
    // modulo only when the byte is in range keeps the distribution uniform.
    let b = bytes[i];
    while (b >= 248) {
      b = randomInts(1)[0];
    }
    out += CODE_ALPHABET[b % CODE_ALPHABET.length];
  }
  return out;
}

/** Uppercase and strip anything that is not a letter or digit. */
export function normalizeCode(input) {
  return String(input ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, ROOM_CODE_LENGTH);
}

export function isValidCode(code) {
  return CODE_PATTERN.test(String(code ?? ''));
}

/** 192 bits of randomness, hex encoded — stored only on the participant. */
export function generateToken() {
  const bytes = randomInts(24);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

/** Trim, collapse spaces, strip control characters and cap the length. */
export function cleanName(input, fallback = 'Partner') {
  const name = String(input ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME_LENGTH)
    .trim();
  return name || fallback;
}

function emit(state, kind, by, now) {
  state.eventSeq += 1;
  state.lastEvent = {
    id: `e${state.eventSeq}`,
    seq: state.eventSeq,
    kind,
    by: by ?? 'system',
    at: now,
  };
}

function fail(code, message) {
  return { ok: false, code, message };
}

function emptyRoundFields() {
  return {
    answers: { p1: null, p2: null },
    progress: { p1: 0, p2: 0 },
    submittedAt: { p1: null, p2: null },
    revealClicks: { p1: false, p2: false },
    revealedAt: null,
    result: null,
  };
}

function emptyCelebrationFields() {
  return {
    cakeCuts: { p1: false, p2: false },
    cakeCut: false,
    cakeCutAt: null,
    activity: null,
    activityBag: [],
    activityCounter: 0,
    activityDone: { p1: false, p2: false },
    activityCompletedAt: null,
    completedActivities: [],
    timerEndsAt: null,
    timerSeconds: null,
    timerStartedAt: null,
    finaleAt: null,
  };
}

/** Fresh room owned by Partner 1. */
export function createRoom({ code, name, now = Date.now() }) {
  if (!isValidCode(code)) throw new Error('Invalid room code');
  const state = {
    version: 1,
    code,
    createdAt: now,
    updatedAt: now,
    phase: 'lobby',
    round: 1,
    participants: {
      p1: { name: cleanName(name, 'Partner 1'), token: generateToken(), joinedAt: now },
      p2: null,
    },
    ...emptyRoundFields(),
    ...emptyCelebrationFields(),
    eventSeq: 0,
    lastEvent: null,
  };
  emit(state, 'room_created', 'p1', now);
  return state;
}

/** Add Partner 2 to a lobby. Returns the new participant or an error. */
export function joinRoom(state, { name, now = Date.now() }) {
  if (state.phase !== 'lobby') {
    return fail(
      state.participants.p2 ? 'ROOM_FULL' : 'ROOM_STARTED',
      state.participants.p2
        ? 'This room already has two lovebirds.'
        : 'This room has already started its quiz.'
    );
  }
  if (state.participants.p2) {
    return fail('ROOM_FULL', 'This room already has two lovebirds.');
  }
  const participant = {
    name: cleanName(name, 'Partner 2'),
    token: generateToken(),
    joinedAt: now,
  };
  state.participants.p2 = participant;
  state.updatedAt = now;
  emit(state, 'partner_joined', 'p2', now);
  return { ok: true, role: 'p2', token: participant.token, name: participant.name };
}

/** Match a secret token to a role. Returns 'p1' | 'p2' | null. */
export function resumeSession(state, token) {
  if (typeof token !== 'string' || token.length < 16) return null;
  const p1 = state.participants?.p1;
  const p2 = state.participants?.p2;
  if (p1 && timingSafeEqual(p1.token, token)) return 'p1';
  if (p2 && timingSafeEqual(p2.token, token)) return 'p2';
  return null;
}

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function isRoomStale(state, now = Date.now()) {
  return !state || now - (Number(state.updatedAt) || 0) > ROOM_EXPIRY_MS;
}

/** True when the partner is the only one missing from the lobby, etc. */
export function validateAnswers(answers) {
  if (!Array.isArray(answers) || answers.length !== TOTAL_QUESTIONS) return false;
  for (let i = 0; i < TOTAL_QUESTIONS; i += 1) {
    const value = answers[i];
    if (!Number.isInteger(value) || value < 0 || value >= OPTIONS_PER_QUESTION) return false;
  }
  return true;
}

export function computeResult(state) {
  const p1 = state.answers?.p1;
  const p2 = state.answers?.p2;
  if (!validateAnswers(p1) || !validateAnswers(p2)) {
    throw new Error('Cannot compute a result before both partners have submitted');
  }
  const matches = [];
  let matchedCount = 0;
  for (let i = 0; i < TOTAL_QUESTIONS; i += 1) {
    const match = p1[i] === p2[i];
    if (match) matchedCount += 1;
    matches.push({ q: i, p1: p1[i], p2: p2[i], match });
  }
  const score = matchedCount * POINTS_PER_MATCH;
  return { score, matchedCount, matches, tier: tierForScore(score).id };
}

function shuffled(list, rng) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Pick the next challenge from a shuffle bag so all 10 appear before repeats. */
function drawActivity(state, rng) {
  const allIds = ACTIVITIES.map((a) => a.id);
  let bag = Array.isArray(state.activityBag)
    ? state.activityBag.filter((id) => allIds.includes(id))
    : [];
  if (bag.length === 0) {
    bag = shuffled(allIds, rng);
    const currentId = state.activity?.id;
    // Never hand out the same challenge twice in a row when a fresh bag begins.
    if (currentId && bag.length > 1 && bag[0] === currentId) {
      [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
    }
  }
  const id = bag.shift();
  state.activityBag = bag;
  return id;
}

/**
 * Apply one partner action to the room. Mutates `state` only when the action
 * is accepted. Returns `{ ok: true, changed, event }` or
 * `{ ok: false, code, message }`.
 *
 * @param {any} state
 * @param {'p1'|'p2'} role
 * @param {any} message
 * @param {number} now
 * @param {() => number} [rng]
 */
export function applyAction(state, role, message, now = Date.now(), rng = Math.random) {
  if (role !== 'p1' && role !== 'p2') return fail('NOT_AUTHED', 'Join a room first.');
  if (!state || typeof state !== 'object') return fail('ROOM_NOT_FOUND', 'Room not found.');
  if (!message || typeof message !== 'object' || typeof message.action !== 'string') {
    return fail('BAD_MESSAGE', 'Unknown request.');
  }

  const partner = role === 'p1' ? 'p2' : 'p1';
  let changed = true;

  switch (message.action) {
    case 'start_quiz': {
      if (role !== 'p1') return fail('HOST_ONLY', 'Only Partner 1 can start the quiz.');
      if (state.phase !== 'lobby') return fail('BAD_PHASE', 'The quiz has already started.');
      if (!state.participants[partner]) {
        return fail('PARTNER_MISSING', 'Wait for your partner to join before starting.');
      }
      state.phase = 'quiz';
      emit(state, 'quiz_started', role, now);
      break;
    }

    case 'progress': {
      if (state.phase !== 'quiz') return fail('BAD_PHASE', 'The quiz is not open right now.');
      if (state.submittedAt[role]) return { ok: true, changed: false };
      const count = Math.floor(Number(message.count));
      if (!Number.isFinite(count) || count < 0 || count >= TOTAL_QUESTIONS) {
        return fail('INVALID_PROGRESS', 'Progress must be between 0 and 9.');
      }
      if (state.progress[role] === count) return { ok: true, changed: false };
      state.progress[role] = count;
      break;
    }

    case 'submit_answers': {
      if (state.phase !== 'quiz') return fail('BAD_PHASE', 'The quiz is not open right now.');
      if (state.submittedAt[role]) {
        return fail('ALREADY_SUBMITTED', 'Your answers are already sealed.');
      }
      if (!validateAnswers(message.answers)) {
        return fail('INVALID_ANSWERS', 'Please answer all ten questions first.');
      }
      state.answers[role] = message.answers.slice();
      state.progress[role] = TOTAL_QUESTIONS;
      state.submittedAt[role] = now;
      if (state.submittedAt.p1 && state.submittedAt.p2) {
        state.phase = 'reveal_ready';
        emit(state, 'both_submitted', role, now);
      } else {
        emit(state, 'answer_submitted', role, now);
      }
      break;
    }

    case 'reveal_click': {
      if (state.phase !== 'reveal_ready') {
        return fail('BAD_PHASE', 'Both answer sheets are not sealed yet.');
      }
      if (state.revealClicks[role]) return { ok: true, changed: false };
      state.revealClicks[role] = true;
      if (state.revealClicks.p1 && state.revealClicks.p2) {
        state.result = computeResult(state);
        state.revealedAt = now;
        state.phase = 'revealed';
        emit(state, 'score_revealed', role, now);
      } else {
        emit(state, 'reveal_waiting', role, now);
      }
      break;
    }

    case 'enter_celebration': {
      if (state.phase !== 'revealed') return fail('BAD_PHASE', 'Reveal your score first.');
      if (!state.result || state.result.score < CAKE_MIN_SCORE) {
        return fail('LOCKED', 'The anniversary surprise unlocks at 60% or higher.');
      }
      state.phase = 'celebration';
      emit(state, 'celebration_started', role, now);
      break;
    }

    case 'cut_cake': {
      if (state.phase !== 'celebration') {
        return fail('BAD_PHASE', 'The cake is not ready to cut right now.');
      }
      if (state.cakeCuts[role]) return { ok: true, changed: false };
      state.cakeCuts[role] = true;
      if (state.cakeCuts.p1 && state.cakeCuts.p2) {
        // Only the second partner's press flips this — one partner alone can
        // never trigger the joint cake-cutting animation.
        state.cakeCut = true;
        state.cakeCutAt = now;
        state.phase = 'celebrated';
        emit(state, 'cake_cut', role, now);
      } else {
        emit(state, 'cake_ready', role, now);
      }
      break;
    }

    case 'celebrate_again': {
      if (state.phase !== 'celebrated' && state.phase !== 'finale') {
        return fail('BAD_PHASE', 'There is nothing to celebrate again yet.');
      }
      Object.assign(state, emptyCelebrationFields());
      state.phase = 'celebration';
      emit(state, 'celebrate_again', role, now);
      break;
    }

    case 'next_activity': {
      if (state.phase !== 'celebrated') {
        return fail('BAD_PHASE', 'Cut the cake together first.');
      }
      const id = drawActivity(state, rng);
      const def = activityById(id);
      if (!def) return fail('NO_ACTIVITIES', 'No challenges are available.');
      state.activityCounter += 1;
      state.activity = { id, nonce: state.activityCounter, startedAt: now };
      state.activityDone = { p1: false, p2: false };
      state.activityCompletedAt = null;
      state.timerEndsAt = null;
      state.timerSeconds = null;
      state.timerStartedAt = null;
      emit(state, 'activity_new', role, now);
      break;
    }

    case 'start_timer': {
      if (state.phase !== 'celebrated' || !state.activity) {
        return fail('BAD_PHASE', 'Pick a challenge first.');
      }
      const def = activityById(state.activity.id);
      if (!def || !def.seconds) return fail('NO_TIMER', 'This challenge has no timer.');
      state.timerSeconds = def.seconds;
      state.timerStartedAt = now;
      state.timerEndsAt = now + def.seconds * 1000;
      emit(state, 'timer_started', role, now);
      break;
    }

    case 'mark_activity_done': {
      if (state.phase !== 'celebrated' || !state.activity) {
        return fail('BAD_PHASE', 'Pick a challenge first.');
      }
      if (state.activityDone[role]) return { ok: true, changed: false };
      state.activityDone[role] = true;
      if (state.activityDone.p1 && state.activityDone.p2) {
        state.activityCompletedAt = now;
        const nonce = state.activity.nonce;
        if (!state.completedActivities.some((c) => c.nonce === nonce)) {
          state.completedActivities.push({ id: state.activity.id, nonce, at: now });
        }
        emit(state, 'activity_completed', role, now);
      } else {
        emit(state, 'activity_ready', role, now);
      }
      break;
    }

    case 'go_finale': {
      if (state.phase !== 'celebrated') return fail('BAD_PHASE', 'The finale is not open yet.');
      if (!state.completedActivities.length) {
        return fail('NEED_ACTIVITY', 'Complete at least one funny challenge together first.');
      }
      state.phase = 'finale';
      state.finaleAt = now;
      emit(state, 'finale', role, now);
      break;
    }

    case 'replay_quiz': {
      if (state.phase !== 'revealed' && state.phase !== 'finale') {
        return fail('BAD_PHASE', 'Finish this round before starting a new one.');
      }
      Object.assign(state, emptyRoundFields(), emptyCelebrationFields());
      state.round += 1;
      state.phase = 'quiz';
      emit(state, 'quiz_restarted', role, now);
      break;
    }

    default:
      changed = false;
  }

  if (!changed) return fail('UNKNOWN_ACTION', 'Unknown action.');
  state.updatedAt = now;
  return { ok: true, changed: true, event: state.lastEvent };
}

/**
 * Admin-facing summary of a room. Contains only public, token-free fields and
 * withholds the score until both partners have revealed it — the same privacy
 * boundary the players see.
 */
export function roomSummary(state) {
  const revealed = REVEALED_PHASES.has(state.phase) && state.result != null;
  const completed = Array.isArray(state.completedActivities) ? state.completedActivities.length : 0;
  return {
    code: state.code,
    phase: state.phase,
    round: state.round,
    p1: state.participants?.p1?.name ?? null,
    p2: state.participants?.p2?.name ?? null,
    joined: !!state.participants?.p2,
    createdAt: state.createdAt ?? null,
    updatedAt: state.updatedAt ?? null,
    revealed,
    score: revealed ? state.result.score : null,
    matchedCount: revealed ? state.result.matchedCount : null,
    tier: revealed ? state.result.tier : null,
    matches:
      revealed && Array.isArray(state.result.matches)
        ? state.result.matches.map((m) => !!m.match)
        : null,
    revealedAt: revealed ? state.revealedAt ?? null : null,
    progress: {
      p1: state.progress?.p1 ?? 0,
      p2: state.progress?.p2 ?? 0,
    },
    submitted: {
      p1: !!state.submittedAt?.p1,
      p2: !!state.submittedAt?.p2,
    },
    revealClicks: {
      p1: !!state.revealClicks?.p1,
      p2: !!state.revealClicks?.p2,
    },
    cakeCut: !!state.cakeCut,
    cakeCutAt: state.cakeCutAt ?? null,
    activitiesDone: completed,
    activityDone: {
      p1: !!state.activityDone?.p1,
      p2: !!state.activityDone?.p2,
    },
    finaleAt: state.finaleAt ?? null,
  };
}

/** Build one leaderboard/score-history row from a room summary (or null if not revealed). */
export function scoreEntry(summary) {
  if (!summary || !summary.revealed || summary.score == null) return null;
  return {
    code: summary.code,
    round: summary.round,
    p1: summary.p1,
    p2: summary.p2,
    score: summary.score,
    matchedCount: summary.matchedCount,
    tier: summary.tier,
    matches: summary.matches,
    revealedAt: summary.revealedAt,
    cakeCut: !!summary.cakeCut,
    cakeCutAt: summary.cakeCutAt ?? null,
    activitiesDone: summary.activitiesDone ?? 0,
    finaleAt: summary.finaleAt ?? null,
    updatedAt: summary.updatedAt ?? null,
  };
}

/**
 * Everything the browser is allowed to know. Answers and the computed result
 * are withheld until the phase is revealed — which only happens after BOTH
 * partners press the reveal button.
 *
 * @param {any} state
 * @param {{ p1?: boolean, p2?: boolean }} [online]
 */
export function toPublicState(state, online = { p1: false, p2: false }) {
  const revealed = REVEALED_PHASES.has(state.phase) && state.result != null;
  return {
    code: state.code,
    phase: state.phase,
    round: state.round,
    createdAt: state.createdAt,
    updatedAt: state.updatedAt,
    names: {
      p1: state.participants.p1?.name ?? 'Partner 1',
      p2: state.participants.p2?.name ?? null,
    },
    online: { p1: !!online.p1, p2: !!online.p2 },
    progress: { p1: state.progress.p1, p2: state.progress.p2 },
    submitted: { p1: !!state.submittedAt.p1, p2: !!state.submittedAt.p2 },
    revealClicks: { p1: !!state.revealClicks.p1, p2: !!state.revealClicks.p2 },
    // Never leak answers or the score before both partners have clicked reveal.
    result: revealed
      ? {
          score: state.result.score,
          matchedCount: state.result.matchedCount,
          matches: state.result.matches.map((m) => ({ ...m })),
          tier: state.result.tier,
        }
      : null,
    revealedAt: revealed ? state.revealedAt : null,
    cakeCuts: { p1: !!state.cakeCuts.p1, p2: !!state.cakeCuts.p2 },
    cakeCut: !!state.cakeCut,
    cakeCutAt: state.cakeCutAt,
    activity: state.activity
      ? {
          id: state.activity.id,
          nonce: state.activity.nonce,
          startedAt: state.activity.startedAt,
        }
      : null,
    activityNumber: state.activityCounter,
    activityDone: { p1: !!state.activityDone.p1, p2: !!state.activityDone.p2 },
    activityCompletedAt: state.activityCompletedAt,
    completedActivities: (state.completedActivities || []).map((c) => ({ ...c })),
    timerEndsAt: state.timerEndsAt,
    timerSeconds: state.timerSeconds,
    timerStartedAt: state.timerStartedAt,
    finaleAt: state.finaleAt,
    eventSeq: state.eventSeq,
    lastEvent: state.lastEvent ? { ...state.lastEvent } : null,
  };
}

/** Lightweight room validation when loading persisted data. */
export function isRoomShape(value) {
  return !!(
    value &&
    typeof value === 'object' &&
    value.version === 1 &&
    typeof value.code === 'string' &&
    typeof value.phase === 'string' &&
    value.participants &&
    value.participants.p1 &&
    typeof value.participants.p1.token === 'string'
  );
}

export { QUESTIONS, ACTIVITIES, TOTAL_QUESTIONS, POINTS_PER_MATCH, CAKE_MIN_SCORE, tierForScore };
