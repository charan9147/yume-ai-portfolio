/**
 * Integration test for the Anniversary Quiz realtime protocol.
 * Spins up the local room server on a random port and drives two independent
 * WebSocket clients through a full session, asserting every rule.
 *
 *   npm run test:realtime
 */
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { startRealtimeServer } from '../server/realtime.mjs';
import { QUESTIONS, ACTIVITIES } from '../shared/love-data.js';
import { generateRoomCode, normalizeCode, isValidCode, cleanName } from '../shared/love-engine.js';

const dataFile = path.join(os.tmpdir(), `love-rooms-test-${process.pid}-${Date.now()}.json`);
const ADMIN_KEY = 'test-admin-key-123';
let server;
let passed = 0;

async function admin(method, path = '/api/love/admin/rooms', key = ADMIN_KEY) {
  const headers = {};
  if (key) headers.authorization = `Bearer ${key}`;
  const res = await fetch(`http://127.0.0.1:${server.port}${path}`, { method, headers });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

function adminRoomFrom(payload, code) {
  return payload && payload.rooms ? payload.rooms.find((room) => room.code === code) : undefined;
}

function ok(condition, label) {
  assert.ok(condition, label);
  passed += 1;
  console.log(`  ✓ ${label}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class TestClient {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.queue = [];
    this.waiters = [];
    this.state = null;
    this.role = null;
    this.token = null;
    this.code = null;
    this.fatal = null;
    this.closed = false;
    this.seq = 0;
    this.ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'state') this.state = msg.state;
      if (msg.type === 'welcome') {
        this.role = msg.role;
        this.token = msg.token;
        this.code = msg.code;
        this.state = msg.state;
      }
      if (msg.type === 'fatal') this.fatal = msg;
      this.queue.push(msg);
      this.flushWaiters();
    });
    this.ws.on('close', () => {
      this.closed = true;
      this.flushWaiters();
    });
    this.ws.on('error', () => {});
  }

  flushWaiters() {
    const remaining = [];
    for (const waiter of this.waiters) {
      const index = this.queue.findIndex(waiter.match);
      if (index >= 0) {
        const [msg] = this.queue.splice(index, 1);
        clearTimeout(waiter.timer);
        waiter.resolve(msg);
      } else if (this.closed) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error('socket closed while waiting'));
      } else {
        remaining.push(waiter);
      }
    }
    this.waiters = remaining;
  }

  open() {
    return new Promise((resolve, reject) => {
      if (this.ws.readyState === WebSocket.OPEN) return resolve();
      this.ws.once('open', resolve);
      this.ws.once('error', reject);
    });
  }

  waitFor(match, timeout = 4000) {
    const index = this.queue.findIndex(match);
    if (index >= 0) return Promise.resolve(this.queue.splice(index, 1)[0]);
    return new Promise((resolve, reject) => {
      const waiter = { match, resolve, reject, timer: null };
      waiter.timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== waiter);
        reject(new Error('timed out waiting for message'));
      }, timeout);
      this.waiters.push(waiter);
    });
  }

  send(obj) {
    this.ws.send(JSON.stringify(obj));
  }

  drainStates() {
    this.queue = this.queue.filter((m) => m.type !== 'state');
  }

  async action(action, payload = {}) {
    this.drainStates();
    const actionId = `a${++this.seq}`;
    this.send({ type: 'action', actionId, action, ...payload });
    const msg = await this.waitFor((m) => (m.type === 'ack' || m.type === 'error') && m.actionId === actionId);
    if (msg.type === 'error') return { ok: false, code: msg.code, message: msg.message, state: this.state };
    if (msg.event === null) return { ok: true, event: null, state: this.state };
    const stateMsg = await this.waitFor((m) => m.type === 'state');
    this.state = stateMsg.state;
    return { ok: true, event: msg.event, state: stateMsg.state };
  }

  close() {
    try {
      this.ws.close();
    } catch {
      /* ignore */
    }
  }
}

async function waitForState(client, predicate, label, timeout = 4000) {
  const deadline = Date.now() + timeout;
  for (;;) {
    if (client.state && predicate(client.state)) return client.state;
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error(`state predicate not met: ${label}`);
    try {
      await client.waitFor((m) => m.type === 'state', remaining);
    } catch {
      if (client.state && predicate(client.state)) return client.state;
      throw new Error(`state predicate not met: ${label}`);
    }
  }
}

async function main() {
  // ---------- pure engine helpers ----------
  console.log('Engine');
  const seen = new Set();
  for (let i = 0; i < 200; i += 1) {
    const code = generateRoomCode();
    assert.ok(isValidCode(code), `invalid generated code ${code}`);
    seen.add(code);
  }
  ok(seen.size > 190, 'room codes are unique and well-formed');
  ok(normalizeCode(' ab-cd ef ') === 'ABCDEF', 'room codes normalize input');
  ok(cleanName('   ') === 'Partner', 'empty names fall back safely');

  server = await startRealtimeServer({ port: 0, dataFile, quiet: true, adminKey: ADMIN_KEY });
  const base = () => `ws://127.0.0.1:${server.port}/api/love/ws`;

  // ---------- admin API auth + empty state ----------
  console.log('Admin API');
  let adminRes = await admin('GET', '/api/love/admin/rooms', '');
  ok(adminRes.status === 401, 'admin API rejects a missing key');
  adminRes = await admin('GET', '/api/love/admin/rooms', 'wrong-key');
  ok(adminRes.status === 401, 'admin API rejects a wrong key');
  const xKeyRes = await fetch(`http://127.0.0.1:${server.port}/api/love/admin/rooms`, {
    headers: { 'x-admin-key': ADMIN_KEY },
  });
  ok(xKeyRes.status === 200, 'admin API accepts the x-admin-key header');
  adminRes = await admin('GET');
  ok(
    adminRes.status === 200 && adminRes.body?.ok === true && adminRes.body.rooms.length === 0 && adminRes.body.scores.length === 0,
    'admin API starts empty with the right key'
  );

  async function createRoomClient(name) {
    const client = new TestClient(base());
    await client.open();
    client.send({ type: 'hello', mode: 'create', name });
    const welcome = await client.waitFor((m) => m.type === 'welcome');
    client.role = welcome.role;
    client.token = welcome.token;
    client.code = welcome.code;
    client.state = welcome.state;
    return client;
  }

  async function joinRoomClient(code, name) {
    const client = new TestClient(`${base()}?mode=join&code=${code}`);
    await client.open();
    client.send({ type: 'hello', mode: 'join', name });
    const msg = await client.waitFor((m) => m.type === 'welcome' || m.type === 'fatal');
    if (msg.type === 'welcome') {
      client.role = msg.role;
      client.token = msg.token;
      client.code = msg.code;
      client.state = msg.state;
    } else {
      client.fatal = msg;
    }
    return { client, msg };
  }

  // ---------- lobby + privacy ----------
  console.log('Lobby + privacy');
  const p1 = await createRoomClient('Aarav');
  ok(p1.role === 'p1', 'creator becomes Partner 1');
  ok(isValidCode(p1.code), 'private room code generated');
  ok(p1.state.phase === 'lobby' && p1.state.names.p1 === 'Aarav', 'lobby state has creator name');

  adminRes = await admin('GET');
  let adminRoom = adminRoomFrom(adminRes.body, p1.code);
  ok(
    adminRoom && adminRoom.p1 === 'Aarav' && adminRoom.p2 === null && adminRoom.revealed === false && adminRoom.score === null,
    'admin sees the created room without a score yet'
  );
  ok(!JSON.stringify(adminRes.body).includes(p1.token), 'admin payload never includes private resume tokens');

  let res = await p1.action('start_quiz');
  ok(!res.ok && res.code === 'PARTNER_MISSING', 'quiz cannot start before partner joins');

  {
    const { client: g, msg } = await joinRoomClient('ZZZZZZ', 'Ghost');
    ok(msg.type === 'fatal' && msg.code === 'ROOM_NOT_FOUND', 'unknown room code cannot join');
    g.close();
  }

  const { client: p2, msg: p2msg } = await joinRoomClient(p1.code, 'Meera');
  ok(p2msg.type === 'welcome' && p2.role === 'p2', 'Partner 2 joins with the room code');
  const joinedState = await waitForState(p1, (s) => s.names.p2 === 'Meera', 'p1 sees p2 join');
  ok(joinedState.lastEvent.kind === 'partner_joined', 'Partner 1 is notified in real time');

  adminRes = await admin('GET');
  adminRoom = adminRoomFrom(adminRes.body, p1.code);
  ok(adminRoom && adminRoom.p2 === 'Meera' && adminRoom.joined === true, 'admin summary updates when Partner 2 joins');

  {
    const { client: third, msg } = await joinRoomClient(p1.code, 'Third wheel');
    ok(msg.type === 'fatal' && msg.code === 'ROOM_FULL', 'a third person cannot enter a full room');
    third.close();
  }

  res = await p2.action('start_quiz');
  ok(!res.ok && res.code === 'HOST_ONLY', 'only Partner 1 can start the quiz');

  res = await p1.action('start_quiz');
  ok(res.ok, 'Partner 1 starts the quiz');
  const startedState = await waitForState(p2, (s) => s.phase === 'quiz', 'p2 enters quiz');
  ok(startedState.phase === 'quiz', 'Partner 2 is moved into the quiz in real time');

  // ---------- quiz ----------
  console.log('Quiz + duplicate protection');
  res = await p2.action('progress', { count: 4 });
  ok(res.ok, 'progress update accepted');
  const progState = await waitForState(p1, (s) => s.progress.p2 === 4, 'p1 sees progress');
  ok(progState.progress.p2 === 4 && progState.answers === undefined, 'partner progress is visible (count only, no answers)');

  res = await p1.action('submit_answers', { answers: [0, 1] });
  ok(!res.ok && res.code === 'INVALID_ANSWERS', 'incomplete answers are rejected');

  const a1 = QUESTIONS.map((_, i) => i % 4);
  const a2 = QUESTIONS.map((_, i) => (i < 6 ? i % 4 : (i + 1) % 4)); // 6 matches => 60%
  res = await p1.action('submit_answers', { answers: a1 });
  ok(res.ok, 'Partner 1 submits ten answers');
  res = await p1.action('submit_answers', { answers: a2 });
  ok(!res.ok && res.code === 'ALREADY_SUBMITTED', 'duplicate submission from Partner 1 is rejected');

  const waitState = await waitForState(p2, (s) => s.submitted.p1 && !s.submitted.p2, 'p2 sees p1 submitted');
  ok(waitState.result === null, 'no score or answers leak before both submit');

  res = await p2.action('submit_answers', { answers: a2 });
  ok(res.ok, 'Partner 2 submits ten answers');
  const ready1 = await waitForState(p1, (s) => s.phase === 'reveal_ready', 'p1 reaches reveal gate');
  ok(ready1.phase === 'reveal_ready' && ready1.result === null, 'both submitted → reveal gate, score still hidden');
  ok(ready1.lastEvent.kind === 'both_submitted', 'both-submitted event broadcast');

  adminRes = await admin('GET');
  adminRoom = adminRoomFrom(adminRes.body, p1.code);
  ok(
    adminRoom &&
      adminRoom.phase === 'reveal_ready' &&
      adminRoom.revealed === false &&
      adminRoom.score === null &&
      adminRoom.submitted.p1 === true &&
      adminRoom.submitted.p2 === true &&
      adminRes.body.scores.length === 0,
    'admin score stays hidden until both partners reveal'
  );

  // ---------- joint reveal ----------
  console.log('Joint reveal');
  res = await p1.action('reveal_click');
  ok(res.ok, 'Partner 1 presses reveal');
  ok(res.state.phase === 'reveal_ready' && res.state.result === null, 'one reveal click alone reveals nothing');
  res = await p1.action('reveal_click');
  ok(res.ok && res.event === null, 'duplicate reveal click from same partner is a no-op');
  ok(p1.state.result === null && p2.state.result === null, 'score stays hidden after duplicate click');

  res = await p2.action('reveal_click');
  ok(res.ok, 'Partner 2 presses reveal');
  const revealedP1 = await waitForState(p1, (s) => s.phase === 'revealed', 'p1 sees result');
  ok(revealedP1.result.score === 60 && revealedP1.result.matchedCount === 6, 'real score computed from answers (60%)');
  ok(revealedP1.result.tier === 'anniversary', 'tier derived from real score');
  ok(revealedP1.result.matches.length === 10, 'all ten answers compared');
  const revealedP2 = await waitForState(p2, (s) => s.phase === 'revealed', 'p2 sees result');
  ok(revealedP2.result.score === 60, 'both partners get the same real score');

  adminRes = await admin('GET');
  adminRoom = adminRoomFrom(adminRes.body, p1.code);
  let adminScore = adminRes.body.scores.find((row) => row.code === p1.code && row.round === 1);
  ok(
    adminRoom &&
      adminRoom.revealed === true &&
      adminRoom.score === 60 &&
      adminRoom.matchedCount === 6 &&
      adminRoom.tier === 'anniversary' &&
      Array.isArray(adminRoom.matches) &&
      adminRoom.matches.length === 10 &&
      adminRoom.matches.filter(Boolean).length === 6,
    'admin sees the real revealed score, tier and per-question matches'
  );
  ok(
    adminScore && adminScore.score === 60 && adminScore.p1 === 'Aarav' && adminScore.p2 === 'Meera' && adminScore.round === 1,
    'revealed round is recorded in the admin score history'
  );

  // ---------- celebration ----------
  console.log('Celebration + joint cake cut');
  res = await p1.action('enter_celebration');
  ok(res.ok, 'score >= 60 unlocks the surprise');
  await waitForState(p2, (s) => s.phase === 'celebration', 'p2 enters celebration');

  res = await p1.action('cut_cake');
  ok(res.ok, 'Partner 1 cuts');
  ok(res.state.cakeCuts.p1 && !res.state.cakeCut && res.state.phase === 'celebration', 'one partner cannot trigger the joint cake cut');
  res = await p1.action('cut_cake');
  ok(res.ok && res.event === null, 'duplicate cut click is idempotent');
  ok(p1.state.cakeCut === false, 'still not cut after duplicate click');

  const cut2 = await p2.action('cut_cake');
  ok(cut2.ok, 'Partner 2 cuts');
  const cutDone = await waitForState(p1, (s) => s.cakeCut && s.phase === 'celebrated', 'joint cake cut');
  ok(cutDone.lastEvent.kind === 'cake_cut', 'cake_cut event broadcast to both');
  ok(cutDone.cakeCuts.p1 && cutDone.cakeCuts.p2, 'both cut acknowledgements recorded');

  // ---------- challenges ----------
  console.log('Funny challenges');
  res = await p1.action('go_finale');
  ok(!res.ok && res.code === 'NEED_ACTIVITY', 'finale needs at least one completed challenge');

  const ids = new Set();
  let previousId = null;
  for (let i = 0; i < 10; i += 1) {
    const actor = i % 2 === 0 ? p1 : p2;
    const other = actor === p1 ? p2 : p1;
    res = await actor.action('next_activity');
    assert.ok(res.ok, 'next_activity accepted');
    const nonce = i + 1;
    const st = await waitForState(other, (s) => s.activity?.nonce === nonce, `activity ${nonce} broadcast`);
    assert.ok(ACTIVITIES.some((a) => a.id === st.activity.id), 'activity is one of the ten defined challenges');
    assert.notEqual(st.activity.id, previousId, 'no immediate repeat');
    ids.add(st.activity.id);
    previousId = st.activity.id;
    if (i === 0) ok(st.lastEvent.kind === 'activity_new', 'new challenge event broadcast to partner');
  }
  ok(ids.size === 10, 'all ten challenges drawn once before any repeat (shuffle bag)');

  res = await p1.action('next_activity');
  const refreshed = await waitForState(p2, (s) => s.activity?.nonce === 11, 'bag refill');
  ok(refreshed.activity.id !== previousId && ids.has(refreshed.activity.id), 'fresh bag starts without immediate repeat');

  // Find a timed challenge.
  let guard = 0;
  let current = refreshed;
  while (!ACTIVITIES.find((a) => a.id === current.activity.id)?.seconds && guard < 15) {
    guard += 1;
    res = await p1.action('next_activity');
    assert.ok(res.ok);
    current = await waitForState(p2, (s) => s.activity?.nonce === res.state.activity.nonce, 'timer hunt');
  }
  ok(!!ACTIVITIES.find((a) => a.id === current.activity.id)?.seconds, 'found a timed challenge');
  res = await p1.action('start_timer');
  ok(res.ok, 'timer started');
  const timerState = await waitForState(p2, (s) => s.timerEndsAt !== null, 'timer broadcast');
  ok(timerState.timerSeconds > 0 && timerState.timerEndsAt > Date.now(), 'timer deadline shared with both partners');

  res = await p1.action('mark_activity_done');
  ok(res.ok, 'Partner 1 marks challenge done');
  const halfDone = await waitForState(p2, (s) => s.activityDone.p1, 'p2 sees p1 marked done');
  ok(!halfDone.activityDone.p2 && halfDone.completedActivities.length === 0, 'one partner marking done does not complete the challenge');
  const done2 = await p2.action('mark_activity_done');
  ok(done2.ok, 'Partner 2 marks challenge done');
  ok(done2.state.completedActivities.length === 1 && done2.state.lastEvent.kind === 'activity_completed', 'both done → challenge completed + event broadcast');
  const doneState = await waitForState(p1, (s) => s.completedActivities.length === 1, 'p1 sees completion');
  ok(doneState.completedActivities.length === 1, 'completion synced to partner');

  res = await p1.action('go_finale');
  ok(res.ok, 'finale unlocked after completing a challenge');
  const finaleP2 = await waitForState(p2, (s) => s.phase === 'finale', 'p2 enters finale');
  ok(finaleP2.lastEvent.kind === 'finale', 'both partners reach the finale in real time');

  adminRes = await admin('GET');
  adminRoom = adminRoomFrom(adminRes.body, p1.code);
  adminScore = adminRes.body.scores.find((row) => row.code === p1.code && row.round === 1);
  ok(
    adminRoom &&
      adminRoom.phase === 'finale' &&
      adminRoom.cakeCut === true &&
      adminRoom.activitiesDone >= 1 &&
      !!adminRoom.finaleAt,
    'admin room summary tracks cake cut, challenges and finale'
  );
  ok(
    adminScore && adminScore.cakeCut === true && adminScore.finaleAt === adminRoom.finaleAt,
    'admin score history row updates with the finale stage'
  );

  // ---------- celebrate again + replay ----------
  console.log('Celebrate again + replay');
  res = await p2.action('celebrate_again');
  ok(res.ok, 'celebrate again resets celebration');
  const again = await waitForState(p1, (s) => s.phase === 'celebration', 'p1 back to celebration');
  ok(!again.cakeCut && !again.cakeCuts.p1 && !again.cakeCuts.p2 && again.activity === null, 'cake + challenges reset');
  ok(again.result.score === 60, 'score kept after celebrate again');

  res = await p1.action('replay_quiz');
  ok(!res.ok && res.code === 'BAD_PHASE', 'replay_quiz not allowed mid-celebration');

  await p1.action('cut_cake');
  await p2.action('cut_cake');
  await waitForState(p1, (s) => s.phase === 'celebrated', 'celebrated again');
  await p1.action('next_activity');
  await p1.action('mark_activity_done');
  await p2.action('mark_activity_done');
  await waitForState(p1, (s) => s.completedActivities.length === 1, 'activity complete again');
  await p1.action('go_finale');
  await waitForState(p2, (s) => s.phase === 'finale', 'finale again');

  res = await p2.action('replay_quiz');
  ok(res.ok, 'replay quiz from finale');
  const restarted = await waitForState(p1, (s) => s.phase === 'quiz' && s.round === 2, 'p1 back in quiz');
  ok(restarted.progress.p1 === 0 && restarted.result === null && restarted.cakeCut === false, 'quiz restart clears round data and hides results');
  ok(restarted.answers === undefined, 'answers are never part of public state');

  adminRes = await admin('GET');
  adminRoom = adminRoomFrom(adminRes.body, p1.code);
  ok(
    adminRoom && adminRoom.round === 2 && adminRoom.revealed === false && adminRoom.score === null,
    'admin hides the score for a replay round until it is revealed again'
  );
  const historyRow = adminRes.body.scores.find((row) => row.code === p1.code && row.round === 1);
  ok(historyRow && historyRow.score === 60, 'admin keeps the previous revealed round in score history after a replay');

  // ---------- refresh / reconnect / persistence ----------
  console.log('Refresh + reconnect + persistence');
  p1.close();
  const offlineState = await waitForState(p2, (s) => s.online.p1 === false, 'p2 sees p1 offline');
  ok(offlineState.online.p2 === true, 'online flags tracked per role');

  const resume = new TestClient(`${base()}?mode=resume&code=${p1.code}`);
  await resume.open();
  resume.send({ type: 'hello', mode: 'resume', token: p1.token });
  const wResume = await resume.waitFor((m) => m.type === 'welcome');
  ok(wResume.role === 'p1' && wResume.state.phase === 'quiz' && wResume.state.round === 2, 'refresh resumes same role and room state');
  resume.token = p1.token;
  resume.code = p1.code;
  resume.role = 'p1';
  const backOnline = await waitForState(p2, (s) => s.online.p1 === true, 'p2 sees p1 back online');
  ok(backOnline.online.p1 === true, 'partner sees partner return in real time');

  {
    const thief = new TestClient(`${base()}?mode=resume&code=${p1.code}`);
    await thief.open();
    thief.send({ type: 'hello', mode: 'resume', token: 'deadbeef'.repeat(6) });
    const fatal = await thief.waitFor((m) => m.type === 'fatal');
    ok(fatal.code === 'INVALID_TOKEN', 'invalid token cannot resume a private room');
    thief.close();
  }

  res = await resume.action('submit_answers', { answers: a1 });
  ok(res.ok, 'resumed partner can submit in the new round');

  await sleep(120);
  resume.close();
  p2.close();
  await sleep(80);
  await server.close();
  server = await startRealtimeServer({ port: 0, dataFile, quiet: true, adminKey: ADMIN_KEY });
  ok(!!server.rooms[p1.code], 'room persisted to disk and reloaded after server restart');

  // ---------- below-60 gating ----------
  console.log('Below-60 gating (independent room)');
  const q1 = await createRoomClient('One');
  const { client: q2 } = await joinRoomClient(q1.code, 'Two');
  await q1.action('start_quiz');
  const low1 = QUESTIONS.map((_, i) => i % 4);
  const low2 = low1.map((value, i) => (i < 2 ? value : (value + 1) % 4)); // only 2 matches => 20%
  await q1.action('submit_answers', { answers: low1 });
  await q1.action('submit_answers', { answers: low2 }); // duplicate: rejected
  await q2.action('submit_answers', { answers: low2 });
  await q1.action('reveal_click');
  await q2.action('reveal_click');
  const lowState = await waitForState(q1, (s) => s.phase === 'revealed', 'low score revealed');
  ok(lowState.result.score === 20 && lowState.result.tier === 'friendship', 'low score gets the positive friendship tier');
  res = await q1.action('enter_celebration');
  ok(!res.ok && res.code === 'LOCKED', 'scores below 60 cannot unlock the cake surprise');
  res = await q2.action('cut_cake');
  ok(!res.ok && res.code === 'BAD_PHASE', 'cake cannot be cut without unlocking the surprise');
  res = await q1.action('next_activity');
  ok(!res.ok && res.code === 'BAD_PHASE', 'challenges are locked below 60');
  res = await q1.action('hack_score', { score: 100 });
  ok(!res.ok && res.code === 'UNKNOWN_ACTION', 'unknown actions / forged scores are rejected');
  res = await q1.action('replay_quiz');
  ok(res.ok, 'low scorers can replay the quiz together');
  res = await q2.action('start_quiz');
  ok(!res.ok, 'start_quiz is not accepted once the round restarted');

  // ---------- admin delete ----------
  adminRes = await admin('DELETE', `/api/love/admin/rooms?code=${q1.code}`, '');
  ok(adminRes.status === 401, 'admin delete requires the key');
  adminRes = await admin('GET');
  adminRoom = adminRoomFrom(adminRes.body, q1.code);
  ok(
    adminRoom && adminRoom.round === 2 && adminRoom.revealed === false && adminRoom.score === null,
    'admin shows the replayed low-score room with the new round hidden'
  );
  adminRes = await admin('DELETE', `/api/love/admin/rooms?code=${q1.code}`);
  ok(adminRes.status === 200 && adminRes.body?.ok === true, 'admin can remove a room from the dashboard');
  adminRes = await admin('GET');
  ok(
    !adminRes.body.rooms.some((room) => room.code === q1.code) &&
      !adminRes.body.scores.some((row) => row.code === q1.code),
    'removed room disappears from admin rooms and scores'
  );
  adminRes = await admin('DELETE', '/api/love/admin/rooms?code=BAD');
  ok(adminRes.status === 400, 'admin delete validates the room code');

  q1.close();
  q2.close();
  await server.close();
  await fsp.rm(dataFile, { force: true });
  console.log(`\nAll ${passed} realtime checks passed ✅`);
}

main().catch(async (error) => {
  console.error('\n❌ Test failed:', error);
  try {
    await server?.close();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
