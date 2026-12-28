import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  ChevronRight,
  Copy,
  Crown,
  DoorOpen,
  Download,
  Eye,
  EyeOff,
  Heart,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { QUESTIONS, tierForScore } from '../../shared/love-data.js';
import { AdminApiError, fetchAdminData, loadAdminKey, removeAdminRoom, saveAdminKey } from './api';
import type { AdminData, AdminRoom, AdminScore } from './types';

const POLL_MS = 5000;
const DEV_KEY_HINT = 'love-admin-local';
const IS_LOCAL = typeof window !== 'undefined' && ['localhost', '127.0.0.1', '::1', '[::1]'].includes(window.location.hostname);

type Screen = 'login' | 'checking' | 'app';
type Tab = 'scores' | 'rooms';
type ScoreSort = 'recent' | 'high' | 'low';
type PhaseFilter = 'all' | AdminRoom['phase'];
type ToneName = 'rose' | 'gold' | 'plum' | 'muted';

interface Tone {
  label: string;
  tone: ToneName;
}

interface Selection {
  code: string;
  /** Present when opened from a score row, so old rounds stay viewable. */
  round?: number;
}

// ---------- pure helpers ----------

function initials(name: string | null): string {
  const clean = (name || '').trim();
  if (!clean) return '?';
  const parts = clean.split(/\s+/).filter(Boolean);
  const chars =
    parts.length > 1
      ? [Array.from(parts[0])[0], Array.from(parts[1])[0]]
      : Array.from(clean).slice(0, 2);
  return chars.join('').toUpperCase();
}

function coupleLabel(p1: string | null, p2: string | null): string {
  const a = p1 || 'Partner 1';
  if (!p2) return a;
  return `${a} & ${p2}`;
}

function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString([], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function relativeTime(ts: number | null | undefined, now: number): string {
  if (!ts) return '—';
  const diff = Math.max(0, now - ts);
  if (diff < 10_000) return 'just now';
  if (diff < 60_000) return `${Math.floor(diff / 1000)}s ago`;
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)}d ago`;
  return new Date(ts).toLocaleDateString([], { day: 'numeric', month: 'short' });
}

function phaseInfo(room: AdminRoom): Tone {
  switch (room.phase) {
    case 'lobby':
      return room.p2
        ? { label: 'Lobby · ready', tone: 'gold' }
        : { label: 'Waiting for partner', tone: 'muted' };
    case 'quiz':
      return { label: 'Answering quiz', tone: 'rose' };
    case 'reveal_ready':
      return { label: 'Ready to reveal', tone: 'plum' };
    case 'revealed':
      return { label: 'Score revealed', tone: 'rose' };
    case 'celebration':
      return { label: 'Celebrating 🎉', tone: 'rose' };
    case 'celebrated':
      if (!room.cakeCut) return { label: 'Celebrating 🎉', tone: 'rose' };
      return room.activitiesDone > 0
        ? { label: `Challenges · ${room.activitiesDone} done`, tone: 'gold' }
        : { label: 'Cake cut 🎂', tone: 'gold' };
    case 'finale':
      return { label: 'Finale reached ✨', tone: 'gold' };
    default:
      return { label: room.phase, tone: 'muted' };
  }
}

function scoreStage(score: AdminScore, room?: AdminRoom): Tone {
  const tier = tierForScore(score.score);
  if (room && room.round === score.round) {
    if (room.phase === 'finale') return { label: 'Finale reached ✨', tone: 'gold' };
    if (room.phase === 'celebrated') {
      return room.activitiesDone > 0
        ? { label: `Challenges · ${room.activitiesDone} done`, tone: 'gold' }
        : { label: 'Cake cut 🎂', tone: 'gold' };
    }
    if (room.phase === 'celebration') return { label: 'Celebrating 🎉', tone: 'rose' };
  }
  if (score.finaleAt) return { label: 'Finale reached ✨', tone: 'gold' };
  if (score.cakeCut) {
    return score.activitiesDone > 0
      ? { label: `Challenges · ${score.activitiesDone} done`, tone: 'gold' }
      : { label: 'Cake cut 🎂', tone: 'gold' };
  }
  if (tier.unlocks) return { label: 'Surprise unlocked 🎁', tone: 'rose' };
  return { label: 'Award revealed 🏅', tone: 'plum' };
}

function csvCell(value: string): string {
  if (/[",\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

// ---------- small shared UI ----------

function Badge({ tone, children }: { tone: ToneName; children: ReactNode }) {
  return <span className={`ad-badge ad-badge--${tone}`}>{children}</span>;
}

function TierChip({ score }: { score: number }) {
  const tier = tierForScore(score);
  return (
    <span
      className="ad-tier-chip"
      style={{ '--tier-accent': tier.accent } as CSSProperties}
      title={`${tier.title} — ${tier.tagline}`}
    >
      <span aria-hidden="true">{tier.emoji}</span> {tier.badge}
    </span>
  );
}

function MatchDots({ matches }: { matches: boolean[] | null }) {
  if (!matches || !matches.length) return null;
  return (
    <span className="ad-dots" aria-hidden="true">
      {matches.map((matched, index) => (
        <span key={index} className={matched ? 'is-on' : ''} />
      ))}
    </span>
  );
}

function CopyCodeButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    []
  );

  async function handleCopy(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be blocked (insecure context / permissions) — ignore.
    }
  }

  return (
    <button
      type="button"
      className={`ad-code-btn${copied ? ' is-copied' : ''}`}
      onClick={handleCopy}
      onKeyDown={(event) => event.stopPropagation()}
      aria-label={copied ? `Copied room code ${code}` : `Copy room code ${code}`}
      title="Copy room code"
    >
      {code}
      {copied ? <Check size={13} /> : <Copy size={13} />}
    </button>
  );
}

function Backdrop() {
  return (
    <div className="ad-bg" aria-hidden="true">
      <span className="ad-orb ad-orb--1" />
      <span className="ad-orb ad-orb--2" />
      <span className="ad-orb ad-orb--3" />
      <Heart className="ad-float ad-float--1" size={22} />
      <Heart className="ad-float ad-float--2" size={14} />
      <Heart className="ad-float ad-float--3" size={18} />
      <Heart className="ad-float ad-float--4" size={12} />
    </div>
  );
}

function Brand() {
  return (
    <a className="ad-brand" href="/anniversary" aria-label="Our Love Story — open the quiz">
      <span className="ad-brand-mark" aria-hidden="true">
        <Heart size={17} fill="currentColor" />
      </span>
      <span className="ad-brand-script">Our Love Story</span>
      <span className="ad-brand-pill">Admin</span>
    </a>
  );
}

function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="ad-empty">
      <span className="ad-empty-icon" aria-hidden="true">
        {icon}
      </span>
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  );
}

// ---------- login ----------

function LoginView({
  checking,
  notice,
  onLogin,
}: {
  checking: boolean;
  notice: string;
  onLogin: (key: string) => Promise<string | null>;
}) {
  const [draft, setDraft] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const shownError = error || notice;
  const working = busy || checking;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const candidate = draft.trim();
    if (!candidate) {
      setError('Enter the admin key to continue.');
      return;
    }
    setBusy(true);
    setError('');
    const message = await onLogin(candidate);
    setBusy(false);
    if (message) setError(message);
  }

  return (
    <div className="ad-login">
      <Backdrop />
      <header className="ad-topbar">
        <Brand />
        <div className="ad-topbar-right">
          <a className="ad-ghost-link" href="/anniversary">
            Open the quiz <ArrowUpRight size={15} />
          </a>
        </div>
      </header>
      <main className="ad-login-main">
        <form className="ad-login-card" onSubmit={handleSubmit} aria-busy={working}>
          <div className="ad-lock" aria-hidden="true">
            <Lock size={23} />
          </div>
          <p className="ad-eyebrow">Backstage pass</p>
          <h1>Love Admin</h1>
          <p className="ad-login-sub">
            See every room, every couple, and the score they revealed to each other.
          </p>

          <label className="ad-label" htmlFor="ad-key">
            Admin key
          </label>
          <div className="ad-key-field">
            <KeyRound size={17} className="ad-key-icon" aria-hidden="true" />
            <input
              id="ad-key"
              type={show ? 'text' : 'password'}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                if (error) setError('');
              }}
              placeholder="Enter your secret admin key"
              autoComplete="current-password"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
              disabled={working}
            />
            <button
              type="button"
              className="ad-key-toggle"
              onClick={() => setShow((value) => !value)}
              aria-label={show ? 'Hide admin key' : 'Show admin key'}
              title={show ? 'Hide admin key' : 'Show admin key'}
              disabled={working}
            >
              {show ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>

          {shownError && (
            <div className="ad-form-error" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{shownError}</span>
            </div>
          )}

          <button className="ad-btn ad-btn--primary ad-btn--block" type="submit" disabled={working}>
            {working ? (
              <>
                <Loader2 size={18} className="ad-spin" aria-hidden="true" /> Checking…
              </>
            ) : (
              <>
                <LogIn size={18} aria-hidden="true" /> Enter Dashboard
              </>
            )}
          </button>

          {IS_LOCAL && (
            <p className="ad-hint">
              <Sparkles size={14} aria-hidden="true" /> Local dev key: <code>{DEV_KEY_HINT}</code>
            </p>
          )}
          <p className="ad-login-foot">
            <ShieldCheck size={14} aria-hidden="true" />
            <span>Scores appear here only after both partners reveal them together.</span>
          </p>
        </form>
      </main>
    </div>
  );
}

// ---------- stats ----------

function StatsRow({ rooms, scores }: { rooms: AdminRoom[]; scores: AdminScore[] }) {
  const couples = rooms.filter((room) => room.p2).length;
  const pending = rooms.filter((room) => !room.revealed).length;
  const average = scores.length
    ? Math.round(scores.reduce((sum, score) => sum + score.score, 0) / scores.length)
    : null;
  const top = scores.length
    ? scores.reduce((best, score) => (score.score > best.score ? score : best), scores[0])
    : null;
  const topTier = top ? tierForScore(top.score) : null;
  const perfect = scores.filter((score) => score.score === 100).length;

  return (
    <section className="ad-stats" aria-label="At a glance">
      <article className="ad-stat">
        <div className="ad-stat-top">
          <span className="ad-stat-icon" aria-hidden="true">
            <DoorOpen size={18} />
          </span>
          <span className="ad-stat-label">Rooms created</span>
        </div>
        <div className="ad-stat-value">{rooms.length}</div>
        <div className="ad-stat-sub">
          {couples} with both partners joined
        </div>
      </article>

      <article className="ad-stat">
        <div className="ad-stat-top">
          <span className="ad-stat-icon ad-stat-icon--rose" aria-hidden="true">
            <Heart size={18} />
          </span>
          <span className="ad-stat-label">Scores revealed</span>
        </div>
        <div className="ad-stat-value">{scores.length}</div>
        <div className="ad-stat-sub">
          {pending} room{pending === 1 ? '' : 's'} yet to reveal
        </div>
      </article>

      <article className="ad-stat">
        <div className="ad-stat-top">
          <span className="ad-stat-icon ad-stat-icon--gold" aria-hidden="true">
            <Sparkles size={18} />
          </span>
          <span className="ad-stat-label">Average score</span>
        </div>
        <div className="ad-stat-value">
          {average === null ? (
            '—'
          ) : (
            <>
              {average}
              <small>%</small>
            </>
          )}
        </div>
        <div className="ad-stat-sub">
          {scores.length
            ? `Across ${scores.length} revealed round${scores.length === 1 ? '' : 's'}`
            : 'No scores revealed yet'}
        </div>
      </article>

      <article className="ad-stat">
        <div className="ad-stat-top">
          <span className="ad-stat-icon ad-stat-icon--gold" aria-hidden="true">
            <Crown size={18} />
          </span>
          <span className="ad-stat-label">Top score</span>
        </div>
        <div className="ad-stat-value">
          {top ? (
            <>
              {top.score}
              <small>%</small>
            </>
          ) : (
            '—'
          )}
        </div>
        <div
          className="ad-stat-sub"
          title={top && topTier ? `${coupleLabel(top.p1, top.p2)} · ${topTier.title}` : undefined}
        >
          {top && topTier
            ? `${topTier.emoji} ${topTier.badge}${perfect > 1 ? ` · ${perfect} perfect` : ''}`
            : 'Waiting for the first reveal'}
        </div>
      </article>
    </section>
  );
}

// ---------- scores table ----------

function ScoresView({
  rows,
  rooms,
  now,
  onOpen,
}: {
  rows: AdminScore[];
  rooms: AdminRoom[];
  now: number;
  onOpen: (selection: Selection) => void;
}) {
  const roomByCode = useMemo(() => new Map(rooms.map((room) => [room.code, room])), [rooms]);

  return (
    <div className="ad-panel">
      <div className="ad-table-wrap">
        <table className="ad-table ad-table--cards" aria-label="Revealed scores">
          <thead>
            <tr>
              <th scope="col">Couple</th>
              <th scope="col">Score</th>
              <th scope="col">Matches</th>
              <th scope="col">Stage</th>
              <th scope="col">Room</th>
              <th scope="col">Revealed</th>
              <th scope="col">
                <span className="ad-sr-only">Open details</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const tier = tierForScore(row.score);
              const room = roomByCode.get(row.code);
              const stage = scoreStage(row, room);
              const label = coupleLabel(row.p1, row.p2);
              return (
                <tr
                  key={`${row.code}-${row.round}`}
                  className="ad-row"
                  onClick={() => onOpen({ code: row.code, round: row.round })}
                >
                  <td data-label="Couple" className="ad-td-couple">
                    <div className="ad-couple">
                      <span className="ad-avatars" aria-hidden="true">
                        <span className="ad-avatar ad-avatar--p1">{initials(row.p1)}</span>
                        <span className="ad-avatar ad-avatar--p2">{initials(row.p2)}</span>
                      </span>
                      <span className="ad-couple-names">
                        <strong>
                          {row.p1 || 'Partner 1'} <span className="ad-amp">&amp;</span> {row.p2 || 'Partner 2'}
                        </strong>
                        <small>
                          Round {row.round} · 10 answers each
                        </small>
                      </span>
                    </div>
                  </td>
                  <td data-label="Score" className="ad-td-score">
                    <div className="ad-score-cell">
                      <span className="ad-score-num" style={{ color: tier.accent }}>
                        {row.score}
                        <small>%</small>
                      </span>
                      <TierChip score={row.score} />
                    </div>
                  </td>
                  <td data-label="Matches" className="ad-td-matches">
                    <div className="ad-matches-wrap">
                      <span className="ad-match-count">{row.matchedCount}/10 matched</span>
                      <MatchDots matches={row.matches} />
                    </div>
                  </td>
                  <td data-label="Stage" className="ad-td-stage">
                    <Badge tone={stage.tone}>{stage.label}</Badge>
                  </td>
                  <td data-label="Room" className="ad-td-room">
                    <CopyCodeButton code={row.code} />
                  </td>
                  <td data-label="Revealed" className="ad-td-when">
                    <span className="ad-time" title={formatDateTime(row.revealedAt)}>
                      {relativeTime(row.revealedAt, now)}
                      <small>{formatDateTime(row.revealedAt)}</small>
                    </span>
                  </td>
                  <td className="ad-td-chevron">
                    <button
                      type="button"
                      className="ad-view-btn"
                      onClick={(event) => {
                        event.stopPropagation();
                        onOpen({ code: row.code, round: row.round });
                      }}
                      aria-label={`View ${label} — room ${row.code}, round ${row.round}`}
                    >
                      <ChevronRight size={16} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="ad-table-foot">
        <ShieldCheck size={13} aria-hidden="true" /> Scores mirror what both partners saw — calculated on the server
        only after both pressed reveal.
      </p>
    </div>
  );
}

// ---------- rooms cards ----------

function RoomsView({
  rooms,
  now,
  onOpen,
}: {
  rooms: AdminRoom[];
  now: number;
  onOpen: (selection: Selection) => void;
}) {
  return (
    <div className="ad-room-grid">
      {rooms.map((room) => {
        const phase = phaseInfo(room);
        const score = room.revealed && room.score != null ? room.score : null;
        const tier = score != null ? tierForScore(score) : null;
        return (
          <article
            key={room.code}
            className="ad-room-card"
            role="button"
            tabIndex={0}
            onClick={() => onOpen({ code: room.code })}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onOpen({ code: room.code });
              }
            }}
            aria-label={`Open room ${room.code} — ${coupleLabel(room.p1, room.p2)}`}
          >
            <div className="ad-room-card-top">
              <CopyCodeButton code={room.code} />
              <Badge tone={phase.tone}>{phase.label}</Badge>
            </div>
            <div className="ad-room-card-couple">
              <span className="ad-avatars" aria-hidden="true">
                <span className="ad-avatar ad-avatar--p1">{initials(room.p1)}</span>
                <span className="ad-avatar ad-avatar--p2">{initials(room.p2)}</span>
              </span>
              <span className="ad-room-card-names">
                <strong>
                  {room.p1 || 'Partner 1'} <span className="ad-amp">&amp;</span> {room.p2 || 'Partner 2'}
                </strong>
                <small>
                  Round {room.round} · {room.p2 ? 'Both joined' : 'Waiting for partner 2'}
                </small>
              </span>
            </div>
            {score != null && tier ? (
              <div className="ad-room-card-score" style={{ '--tier-accent': tier.accent } as CSSProperties}>
                <span className="ad-score-num" style={{ color: tier.accent }}>
                  {score}
                  <small>%</small>
                </span>
                <TierChip score={score} />
              </div>
            ) : (
              <div className="ad-room-hidden">
                <Lock size={14} aria-hidden="true" /> Score hidden until they reveal together
              </div>
            )}
            <div className="ad-room-card-foot">
              <span title={room.createdAt ? formatDateTime(room.createdAt) : undefined}>
                Created {relativeTime(room.createdAt, now)}
              </span>
              <span title={room.updatedAt ? formatDateTime(room.updatedAt) : undefined}>
                Active {relativeTime(room.updatedAt, now)}
              </span>
            </div>
          </article>
        );
      })}
    </div>
  );
}

// ---------- detail modal ----------

function InfoItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ad-info">
      <span className="ad-info-label">{label}</span>
      <span className="ad-info-value">{children}</span>
    </div>
  );
}

function DetailModal({
  room,
  score,
  now,
  adminKey,
  onClose,
  onRemoved,
}: {
  room?: AdminRoom;
  score?: AdminScore;
  now: number;
  adminKey: string;
  onClose: () => void;
  onRemoved: (code: string) => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState('');

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // preventScroll keeps the modal pinned to the top instead of jumping to the Close button.
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !removing) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose, removing]);

  const code = room?.code ?? score?.code ?? '';
  const round = score?.round ?? room?.round ?? 1;
  const p1 = score?.p1 ?? room?.p1 ?? null;
  const p2 = score?.p2 ?? room?.p2 ?? null;
  const revealedScore =
    score != null ? score.score : room?.revealed && room.score != null ? room.score : null;
  const matchedCount =
    score != null ? score.matchedCount : room?.matchedCount != null ? room.matchedCount : null;
  const matches =
    score?.matches ?? (room && room.round === round ? room.matches : null) ?? null;
  const revealedAt = score?.revealedAt ?? room?.revealedAt ?? null;
  const tier = revealedScore != null ? tierForScore(revealedScore) : null;
  const stage: Tone = score
    ? scoreStage(score, room)
    : room
      ? phaseInfo(room)
      : { label: 'Waiting', tone: 'muted' };
  const activitiesDone = score
    ? score.activitiesDone
    : room && room.round === round
      ? room.activitiesDone
      : 0;
  const finaleAt = score ? score.finaleAt : room && room.round === round ? room.finaleAt : null;
  const sealedCount = revealedScore != null ? 2 : room ? Number(room.submitted.p1) + Number(room.submitted.p2) : 0;
  const revealPresses = revealedScore != null ? 2 : room ? Number(room.revealClicks.p1) + Number(room.revealClicks.p2) : 0;
  const titleId = 'ad-modal-title';

  async function handleRemove() {
    setRemoving(true);
    setRemoveError('');
    try {
      await removeAdminRoom(adminKey, code);
      onRemoved(code);
    } catch (error) {
      setRemoveError(
        error instanceof AdminApiError ? error.message : 'Could not remove this room. Please try again.'
      );
      setRemoving(false);
    }
  }

  return (
    <div
      className="ad-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !removing) onClose();
      }}
    >
      <div className="ad-modal" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <button
          type="button"
          className="ad-modal-close"
          onClick={onClose}
          aria-label="Close details"
          disabled={removing}
        >
          <X size={18} />
        </button>

        <header className="ad-modal-head">
          <div className="ad-modal-top">
            <span className="ad-modal-code">{code}</span>
            <Badge tone={stage.tone}>{stage.label}</Badge>
          </div>
          <h2 id={titleId}>
            {p1 || 'Partner 1'} <span className="ad-amp">&amp;</span> {p2 || 'Partner 2'}
          </h2>
          <p className="ad-modal-sub">
            {revealedAt
              ? `Score revealed ${formatDateTime(revealedAt)} · Round ${round}`
              : `Round ${round} · ${room ? phaseInfo(room).label : 'Waiting for reveal'}`}
          </p>
        </header>

        <div className="ad-score-hero">
          {tier && revealedScore != null ? (
            <>
              <div
                className="ad-ring"
                style={{ '--tier-accent': tier.accent, '--pct': revealedScore } as CSSProperties}
                aria-label={`${revealedScore} percent match`}
              >
                <div className="ad-ring-inner">
                  <strong>
                    {revealedScore}
                    <small>%</small>
                  </strong>
                  <span>match</span>
                </div>
              </div>
              <div className="ad-tier-info">
                <span className="ad-tier-emoji" aria-hidden="true">
                  {tier.emoji}
                </span>
                <p className="ad-tier-title">{tier.title}</p>
                <p className="ad-tier-tag">
                  {tier.badge} · {tier.tagline}
                </p>
                <p className="ad-tier-count">
                  {matchedCount ?? Math.round(revealedScore / 10)} of 10 answers matched
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="ad-ring ad-ring--locked" aria-hidden="true">
                <div className="ad-ring-inner">
                  <Lock size={26} />
                  <span>hidden</span>
                </div>
              </div>
              <div className="ad-tier-info">
                <p className="ad-tier-title">Score not revealed yet</p>
                <p className="ad-tier-tag">
                  It stays hidden until both partners seal their answers and press reveal together.
                </p>
                {room && (
                  <p className="ad-tier-count">
                    Answers sealed: {sealedCount}/2 · Reveal presses: {revealPresses}/2
                  </p>
                )}
              </div>
            </>
          )}
        </div>

        <div className="ad-info-grid">
          <InfoItem label="Room code">{code}</InfoItem>
          <InfoItem label="Round">Round {round}</InfoItem>
          <InfoItem label="Answers sealed">{sealedCount} of 2</InfoItem>
          <InfoItem label="Revealed">{revealedAt ? formatDateTime(revealedAt) : 'Not yet'}</InfoItem>
          <InfoItem label="Challenges completed">{activitiesDone}/10</InfoItem>
          <InfoItem label="Finale">{finaleAt ? formatDateTime(finaleAt) : 'Not yet'}</InfoItem>
          <InfoItem label="Room created">
            {room?.createdAt ? formatDateTime(room.createdAt) : '—'}
          </InfoItem>
          <InfoItem label="Last activity">
            {room?.updatedAt ? relativeTime(room.updatedAt, now) : '—'}
          </InfoItem>
        </div>

        {tier && revealedScore != null && (
          <section className="ad-q-section" aria-label="Question by question">
            <h3>How they matched</h3>
            {matches && matches.length ? (
              <ul className="ad-q-list">
                {matches.map((isMatch, index) => {
                  const question = QUESTIONS[index];
                  return (
                    <li key={index} className={`ad-q-row${isMatch ? ' is-match' : ''}`}>
                      <span className="ad-q-emoji" aria-hidden="true">
                        {question?.emoji || '❤️'}
                      </span>
                      <span className="ad-q-text">
                        <span className="ad-q-num">Q{index + 1}</span>{' '}
                        {question?.question || `Question ${index + 1}`}
                      </span>
                      <span className="ad-q-tag">
                        {isMatch ? (
                          <>
                            <Heart size={12} fill="currentColor" aria-hidden="true" /> Matched
                          </>
                        ) : (
                          <>
                            <X size={12} aria-hidden="true" /> Different
                          </>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="ad-modal-note">Per-question details aren’t available for this attempt.</p>
            )}
          </section>
        )}

        <div className="ad-modal-foot">
          {confirming ? (
            <div className="ad-confirm-box" role="group" aria-label="Confirm remove from dashboard">
              <span>
                Hide <strong>{code}</strong> from the dashboard? Players keep their room.
              </span>
              <button
                type="button"
                className="ad-btn ad-btn--danger ad-btn--sm"
                onClick={handleRemove}
                disabled={removing}
              >
                {removing ? (
                  <Loader2 size={14} className="ad-spin" aria-hidden="true" />
                ) : (
                  <Trash2 size={14} aria-hidden="true" />
                )}
                {removing ? 'Removing…' : 'Remove'}
              </button>
              <button
                type="button"
                className="ad-btn ad-btn--ghost ad-btn--sm"
                onClick={() => {
                  setConfirming(false);
                  setRemoveError('');
                }}
                disabled={removing}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="ad-text-danger"
              onClick={() => setConfirming(true)}
              disabled={removing}
            >
              <Trash2 size={14} aria-hidden="true" /> Remove from dashboard
            </button>
          )}
          <button
            type="button"
            className="ad-btn ad-btn--primary ad-btn--sm"
            onClick={onClose}
            ref={closeRef}
            disabled={removing}
          >
            Close
          </button>
        </div>
        {removeError && (
          <p className="ad-modal-error" role="alert">
            <AlertCircle size={14} aria-hidden="true" /> {removeError}
          </p>
        )}
      </div>
    </div>
  );
}

// ---------- dashboard ----------

function Dashboard({
  data,
  lastUpdated,
  refreshing,
  error,
  onRefresh,
  onLogout,
  adminKey,
}: {
  data: AdminData;
  lastUpdated: number | null;
  refreshing: boolean;
  error: string;
  onRefresh: () => void;
  onLogout: () => void;
  adminKey: string;
}) {
  const [tab, setTab] = useState<Tab>('scores');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<ScoreSort>('recent');
  const [phaseFilter, setPhaseFilter] = useState<PhaseFilter>('all');
  const [selection, setSelection] = useState<Selection | null>(null);
  const now = Date.now();

  const { rooms, scores } = data;

  const filteredScores = useMemo(() => {
    const sorted = [...scores].sort((a, b) => {
      if (sort === 'high') return b.score - a.score || b.revealedAt - a.revealedAt;
      if (sort === 'low') return a.score - b.score || b.revealedAt - a.revealedAt;
      return b.revealedAt - a.revealedAt;
    });
    const needle = query.trim().toLowerCase();
    if (!needle) return sorted;
    return sorted.filter((row) => {
      const tier = tierForScore(row.score);
      return [row.code, row.p1, row.p2, tier.title, tier.badge].some((value) =>
        (value || '').toLowerCase().includes(needle)
      );
    });
  }, [scores, sort, query]);

  const filteredRooms = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rooms.filter((room) => {
      if (phaseFilter !== 'all' && room.phase !== phaseFilter) return false;
      if (!needle) return true;
      return [room.code, room.p1, room.p2, phaseInfo(room).label].some((value) =>
        (value || '').toLowerCase().includes(needle)
      );
    });
  }, [rooms, phaseFilter, query]);

  // Keep an open modal in sync with fresh polling data.
  const selectedRoom = selection ? rooms.find((room) => room.code === selection.code) : undefined;
  const selectedScore =
    selection?.round != null
      ? scores.find((row) => row.code === selection.code && row.round === selection.round)
      : undefined;
  const modalOpen = !!selection && (!!selectedRoom || !!selectedScore);

  const closeModal = useCallback(() => setSelection(null), []);
  const handleRemoved = useCallback(() => {
    setSelection(null);
    onRefresh();
  }, [onRefresh]);

  function handleExport() {
    if (!filteredScores.length) return;
    const header = [
      'Room code',
      'Round',
      'Partner 1',
      'Partner 2',
      'Score (%)',
      'Matched',
      'Tier',
      'Tier badge',
      'Stage',
      'Revealed at',
    ];
    const lines = [header.map(csvCell).join(',')];
    for (const row of filteredScores) {
      const tier = tierForScore(row.score);
      const room = rooms.find((item) => item.code === row.code);
      lines.push(
        [
          row.code,
          String(row.round),
          row.p1 || '',
          row.p2 || '',
          String(row.score),
          `${row.matchedCount}/10`,
          tier.title,
          tier.badge,
          scoreStage(row, room).label,
          new Date(row.revealedAt).toISOString(),
        ]
          .map(csvCell)
          .join(',')
      );
    }
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `anniversary-scores-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  const activeFilterCount =
    (tab === 'rooms' && phaseFilter !== 'all' ? 1 : 0) + (query.trim() ? 1 : 0);

  return (
    <div className="ad-app">
      <Backdrop />
      <header className="ad-topbar">
        <Brand />
        <div className="ad-topbar-right">
          <a className="ad-ghost-link ad-ghost-link--desktop" href="/anniversary" target="_blank" rel="noreferrer">
            Open the quiz <ArrowUpRight size={15} aria-hidden="true" />
          </a>
          <button type="button" className="ad-icon-btn" onClick={onLogout} aria-label="Sign out of admin" title="Sign out">
            <LogOut size={17} />
          </button>
        </div>
      </header>

      <main className="ad-main">
        <section className="ad-hero">
          <div>
            <p className="ad-eyebrow">Backstage pass · Admin portal</p>
            <h1>
              Every love story, <em>at a glance.</em>
            </h1>
            <p className="ad-hero-sub">
              Live rooms and every revealed score from the 2nd Anniversary Couple Quiz. Your partners never see this
              page.
            </p>
          </div>
          <div className="ad-live" aria-live="polite">
            <span className="ad-live-dot" aria-hidden="true" />
            <span className="ad-live-text">Live · auto-refresh every 5s</span>
            <span className="ad-live-sep" aria-hidden="true">
              ·
            </span>
            <span className="ad-live-time">{lastUpdated ? formatClock(lastUpdated) : '—'}</span>
            <button
              type="button"
              className="ad-refresh"
              onClick={onRefresh}
              disabled={refreshing}
              aria-label="Refresh now"
            >
              <RefreshCw size={14} className={refreshing ? 'ad-spin' : ''} aria-hidden="true" /> Refresh
            </button>
          </div>
        </section>

        {error && (
          <div className="ad-banner" role="alert">
            <AlertCircle size={17} aria-hidden="true" />
            <span>{error}</span>
            <button type="button" onClick={onRefresh}>
              Retry
            </button>
          </div>
        )}

        <StatsRow rooms={rooms} scores={scores} />

        <section className="ad-tabs-row" aria-label="Dashboard views and filters">
          <div className="ad-tabs" role="tablist" aria-label="Views">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'scores'}
              className="ad-tab"
              onClick={() => setTab('scores')}
            >
              <Trophy size={16} aria-hidden="true" /> Scores
              <span className="ad-tab-count">{scores.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'rooms'}
              className="ad-tab"
              onClick={() => setTab('rooms')}
            >
              <Users size={16} aria-hidden="true" /> Rooms
              <span className="ad-tab-count">{rooms.length}</span>
            </button>
          </div>

          <div className="ad-tools">
            <div className="ad-search">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search names or room code"
                aria-label="Search couples, names or room code"
              />
              {query && (
                <button
                  type="button"
                  className="ad-search-clear"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {tab === 'scores' ? (
              <select
                className="ad-select"
                value={sort}
                onChange={(event) => setSort(event.target.value as ScoreSort)}
                aria-label="Sort scores"
              >
                <option value="recent">Newest first</option>
                <option value="high">Highest score</option>
                <option value="low">Lowest score</option>
              </select>
            ) : (
              <select
                className="ad-select"
                value={phaseFilter}
                onChange={(event) => setPhaseFilter(event.target.value as PhaseFilter)}
                aria-label="Filter rooms by status"
              >
                <option value="all">All stages</option>
                <option value="lobby">Lobby</option>
                <option value="quiz">Answering quiz</option>
                <option value="reveal_ready">Ready to reveal</option>
                <option value="revealed">Score revealed</option>
                <option value="celebration">Celebrating</option>
                <option value="celebrated">Cake cut · Challenges</option>
                <option value="finale">Finale</option>
              </select>
            )}

            {tab === 'scores' && scores.length > 0 && (
              <button type="button" className="ad-btn ad-btn--ghost ad-btn--sm" onClick={handleExport}>
                <Download size={15} aria-hidden="true" /> Export CSV
              </button>
            )}
          </div>
        </section>

        {tab === 'scores' ? (
          scores.length === 0 ? (
            <div className="ad-panel">
              <EmptyState
                icon={<Heart size={28} />}
                title="No scores revealed yet"
                text="As soon as a couple seals their answers and both press reveal together, their real score appears here automatically — no refresh needed."
              />
            </div>
          ) : filteredScores.length === 0 ? (
            <div className="ad-panel">
              <EmptyState
                icon={<Search size={26} />}
                title="No couples match that search"
                text={`Nobody found for “${query.trim()}”. Try a partner’s name, a tier, or a room code.`}
                action={
                  <button type="button" className="ad-btn ad-btn--ghost ad-btn--sm" onClick={() => setQuery('')}>
                    Clear search
                  </button>
                }
              />
            </div>
          ) : (
            <ScoresView rows={filteredScores} rooms={rooms} now={now} onOpen={setSelection} />
          )
        ) : rooms.length === 0 ? (
          <div className="ad-panel">
            <EmptyState
              icon={<DoorOpen size={28} />}
              title="No rooms created yet"
              text="When someone opens the anniversary quiz and creates a private room, it shows up here within five seconds."
            />
          </div>
        ) : filteredRooms.length === 0 ? (
          <div className="ad-panel">
            <EmptyState
              icon={<Search size={26} />}
              title="No rooms match these filters"
              text="Try a different stage or clear the search to see every room again."
              action={
                <button
                  type="button"
                  className="ad-btn ad-btn--ghost ad-btn--sm"
                  onClick={() => {
                    setQuery('');
                    setPhaseFilter('all');
                  }}
                >
                  Clear {activeFilterCount > 1 ? 'filters' : 'filter'}
                </button>
              }
            />
          </div>
        ) : (
          <RoomsView rooms={filteredRooms} now={now} onOpen={setSelection} />
        )}
      </main>

      <footer className="ad-footer">
        <span>Made for two hearts · Our Love Story · 2nd Anniversary</span>
        <span className="ad-footer-dot" aria-hidden="true">
          ·
        </span>
        <a href="/anniversary">Open the quiz</a>
      </footer>

      {selection && modalOpen && (
        <DetailModal
          room={selectedRoom}
          score={selectedScore}
          now={now}
          adminKey={adminKey}
          onClose={closeModal}
          onRemoved={handleRemoved}
        />
      )}
    </div>
  );
}

// ---------- root ----------

export default function AdminApp() {
  const keyRef = useRef<string>(loadAdminKey());
  const screenRef = useRef<Screen>(keyRef.current ? 'checking' : 'login');
  const abortRef = useRef<AbortController | null>(null);
  const [screen, setScreen] = useState<Screen>(() => (keyRef.current ? 'checking' : 'login'));
  const [data, setData] = useState<AdminData | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [loginNotice, setLoginNotice] = useState('');

  const changeScreen = useCallback((next: Screen) => {
    screenRef.current = next;
    setScreen(next);
  }, []);

  const logout = useCallback(
    (notice = '') => {
      abortRef.current?.abort();
      saveAdminKey('');
      keyRef.current = '';
      setData(null);
      setLastUpdated(null);
      setRefreshing(false);
      setError('');
      setLoginNotice(notice);
      changeScreen('login');
    },
    [changeScreen]
  );

  const refresh = useCallback(async () => {
    const currentKey = keyRef.current;
    if (!currentKey) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRefreshing(true);
    try {
      const next = await fetchAdminData(currentKey, controller.signal);
      if (controller.signal.aborted) return;
      setData(next);
      setLastUpdated(Date.now());
      setError('');
      changeScreen('app');
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (err instanceof AdminApiError && (err.status === 401 || err.status === 403)) {
        logout('Your admin key is no longer valid. Please sign in again.');
        return;
      }
      const message =
        err instanceof AdminApiError
          ? err.message
          : 'Could not reach the server. Check your connection and try again.';
      if (screenRef.current === 'app') {
        setError(message);
      } else {
        setLoginNotice(message);
        changeScreen('login');
      }
    } finally {
      if (!controller.signal.aborted) setRefreshing(false);
    }
  }, [changeScreen, logout]);

  const handleLogin = useCallback(
    async (candidate: string): Promise<string | null> => {
      setLoginNotice('');
      try {
        const next = await fetchAdminData(candidate);
        saveAdminKey(candidate);
        keyRef.current = candidate;
        setData(next);
        setLastUpdated(Date.now());
        setError('');
        changeScreen('app');
        return null;
      } catch (err) {
        if (err instanceof AdminApiError) return err.message;
        return 'Could not reach the server. Check your connection and try again.';
      }
    },
    [changeScreen]
  );

  // Verify a remembered key once on load.
  useEffect(() => {
    if (keyRef.current) void refresh();
  }, [refresh]);

  // Poll while on the dashboard and the tab is visible.
  useEffect(() => {
    if (screen !== 'app') return;
    const tick = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const interval = window.setInterval(tick, POLL_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [screen, refresh]);

  // Abort any in-flight request when the portal unmounts.
  useEffect(() => () => abortRef.current?.abort(), []);

  if (screen === 'login' || screen === 'checking') {
    return (
      <LoginView
        checking={screen === 'checking'}
        notice={loginNotice}
        onLogin={handleLogin}
      />
    );
  }

  if (!data) return null;

  return (
    <Dashboard
      data={data}
      lastUpdated={lastUpdated}
      refreshing={refreshing}
      error={error}
      onRefresh={() => void refresh()}
      onLogout={() => logout()}
      adminKey={keyRef.current}
    />
  );
}
