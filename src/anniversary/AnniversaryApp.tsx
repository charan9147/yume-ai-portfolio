import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Heart, LogOut, Volume2, VolumeX } from 'lucide-react';
import { audio } from './audio';
import RomanticBackdrop from './Backdrop';
import Celebration from './Celebration';
import Finale from './Finale';
import Landing from './Landing';
import Lobby from './Lobby';
import PartyFx from './PartyFx';
import Quiz from './Quiz';
import RevealGate from './RevealGate';
import ScoreReveal from './ScoreReveal';
import type { ConnectionStatus, LastEvent } from './types';
import {
  Modal,
  UiContext,
  type ConfirmOptions,
  type ToastTone,
  type UiApi,
} from './ui';
import { useLoveRoom } from './useLoveRoom';
import { useSound } from './useSound';
import { cx, roleLabel, useRoomEvent } from './utils';

interface ToastState {
  id: number;
  message: string;
  tone: ToastTone;
}

const PAGE_TITLES: Record<string, string> = {
  landing: 'Our Love Story · 2nd Anniversary Couple Quiz',
  reconnecting: 'Reconnecting · Our Love Story',
  lobby: 'Private Lounge · Our Love Story',
  quiz: 'Our Love Quiz · Our Love Story',
  reveal: 'The Reveal · Our Love Story',
  score: 'Our Match Score · Our Love Story',
  celebrate: 'Anniversary Celebration · Our Love Story',
  finale: '2 Years of Love · Our Love Story',
};

function titleFor(viewKey: string): string {
  if (viewKey.startsWith('quiz')) return PAGE_TITLES.quiz;
  return PAGE_TITLES[viewKey] ?? PAGE_TITLES.landing;
}

export default function AnniversaryApp() {
  const love = useLoveRoom();
  const { session, room, status, fatal, clockOffset, inviteCode, createRoom, joinRoom, leaveRoom, clearFatal, act } =
    love;
  const { muted, toggle: toggleSound } = useSound();

  /* ---------------- toasts + confirm dialog ---------------- */
  const [toast, setToast] = useState<ToastState | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmOptions | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((message: string, tone: ToastTone = 'info') => {
    setToast({ id: Date.now() + Math.random(), message, tone });
    if (toastTimerRef.current != null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3800);
  }, []);

  useEffect(
    () => () => {
      if (toastTimerRef.current != null) window.clearTimeout(toastTimerRef.current);
    },
    []
  );

  const askConfirm = useCallback((options: ConfirmOptions) => setConfirmState(options), []);

  const uiValue = useMemo<UiApi>(() => ({ notify, confirm: askConfirm }), [notify, askConfirm]);

  function handleConfirm() {
    const current = confirmState;
    if (!current) return;
    setConfirmState(null);
    void Promise.resolve()
      .then(() => current.onConfirm())
      .catch((error: unknown) => {
        notify(error instanceof Error ? error.message : 'Something went wrong. Please try again.', 'error');
      });
  }

  /* ---------------- room event sounds (the other partner's moves) ---------------- */
  const role = session?.role ?? null;
  useRoomEvent(room?.lastEvent, (kind, event) => {
    const by = (event as LastEvent).by;
    const fromPartner = by !== 'system' && by !== role;
    switch (kind) {
      case 'partner_joined':
        audio.play('join');
        if (room?.names.p2) notify(`${room.names.p2} joined your room 💕`, 'success');
        break;
      case 'quiz_started':
        audio.play('next');
        break;
      case 'answer_submitted':
        if (fromPartner) audio.play('message');
        break;
      case 'both_submitted':
        audio.play('lock');
        break;
      case 'reveal_waiting':
        if (fromPartner) audio.play('message');
        break;
      case 'celebration_started':
        audio.play('celebrate');
        break;
      case 'cake_ready':
        if (fromPartner) audio.play('message');
        break;
      case 'celebrate_again':
        audio.play('again');
        break;
      case 'activity_new':
        audio.play('activity');
        break;
      case 'timer_started':
        audio.play('timer');
        break;
      case 'activity_ready':
        if (fromPartner) audio.play('message');
        break;
      case 'activity_completed':
        audio.play('done');
        break;
      case 'finale':
        audio.play('finale');
        break;
      case 'quiz_restarted':
        audio.play('again');
        break;
      default:
        break;
    }
  });

  /* ---------------- leaving a room ---------------- */
  const askLeave = useCallback(() => {
    if (!room) {
      leaveRoom();
      return;
    }
    askConfirm({
      title: 'Leave this room?',
      body:
        room.phase === 'finale'
          ? 'Your partner can keep the room as it is, but this device will forget your secret seat. Save your anniversary card first if you have not already.'
          : 'This device will forget your secret seat in the room, so you would need a brand-new room to play again. Your partner keeps their spot here.',
      confirmLabel: 'Leave Room',
      cancelLabel: 'Stay',
      tone: 'danger',
      onConfirm: () => {
        audio.play('back');
        leaveRoom();
      },
    });
  }, [askConfirm, leaveRoom, room]);

  /* ---------------- decide which screen to show ---------------- */
  const viewKey = !session ? 'landing' : !room ? 'reconnecting' : screenKeyForPhase(room.phase, room.round);

  let view: ReactNode = null;
  if (!session) {
    view = (
      <Landing
        status={status}
        fatal={fatal}
        inviteCode={inviteCode}
        onCreate={createRoom}
        onJoin={joinRoom}
        onClearFatal={clearFatal}
      />
    );
  } else if (!room) {
    view = <ReconnectView status={status} onLeave={askLeave} />;
  } else {
    const activeRole = session.role;
    switch (room.phase) {
      case 'lobby':
        view = <Lobby room={room} role={activeRole} act={act} onLeave={askLeave} />;
        break;
      case 'quiz':
        view = <Quiz room={room} role={activeRole} act={act} />;
        break;
      case 'reveal_ready':
        view = <RevealGate room={room} role={activeRole} act={act} />;
        break;
      case 'revealed':
        view = <ScoreReveal room={room} role={activeRole} act={act} />;
        break;
      case 'celebration':
      case 'celebrated':
        view = <Celebration room={room} role={activeRole} act={act} clockOffset={clockOffset} />;
        break;
      case 'finale':
        view = <Finale room={room} act={act} onLeave={askLeave} />;
        break;
      default:
        view = null;
    }
  }

  useEffect(() => {
    document.title = titleFor(viewKey);
  }, [viewKey]);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [viewKey]);

  /* ---------------- backdrop + fireworks ---------------- */
  const phase = room?.phase ?? null;
  const backdropIntensity =
    phase === 'celebration' || phase === 'celebrated'
      ? 0.55
      : phase === 'finale'
        ? 0.8
        : phase === 'revealed'
          ? 1.15
          : phase === 'quiz'
            ? 0.85
            : 1;

  let fxActive = false;
  let fxMode: 'soft' | 'party' | 'finale' = 'party';
  let fxKey = '';
  if (room) {
    const score = room.result?.score ?? 0;
    if (room.phase === 'celebration' || room.phase === 'celebrated') {
      fxActive = true;
      fxMode = 'party';
      fxKey =
        room.phase === 'celebrated'
          ? `cut-${room.cakeCutAt ?? 'cake'}-${room.round}`
          : `celebrate-${room.round}`;
    } else if (room.phase === 'finale') {
      fxActive = true;
      fxMode = 'finale';
      fxKey = `finale-${room.finaleAt ?? 'finale'}-${room.round}`;
    } else if (room.phase === 'revealed' && score >= 80) {
      fxActive = true;
      fxMode = 'soft';
      fxKey = `reveal-${room.revealedAt ?? 0}-${room.round}`;
    }
  }

  const inRoom = Boolean(session && room);

  return (
    <UiContext.Provider value={uiValue}>
      <RomanticBackdrop intensity={backdropIntensity} />

      <header className="lv-topbar">
        <div className="lv-brand" aria-label="Our Love Story, 2nd Anniversary">
          <span className="lv-brand-mark" aria-hidden="true">
            <Heart size={16} strokeWidth={2.4} />
          </span>
          <span className="lv-brand-copy">
            <span className="lv-brand-script">Our Love Story</span>
            <span className="lv-brand-tag">2nd Anniversary</span>
          </span>
        </div>

        <div className="lv-topbar-right">
          {inRoom && room && session ? (
            <span className="lv-room-chip" aria-label={`Room ${room.code}, you are ${roleLabel(session.role)}`}>
              <span className="lv-room-chip-label">Room</span>
              <b>{room.code}</b>
              <span className="lv-room-chip-role">{roleLabel(session.role)}</span>
            </span>
          ) : null}

          <button
            type="button"
            className={cx('lv-icon-btn', muted && 'is-muted')}
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
            aria-pressed={muted}
            title={muted ? 'Sounds are off — tap to unmute' : 'Sounds are on — tap to mute'}
            onClick={toggleSound}
          >
            {muted ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
          </button>

          {inRoom ? (
            <button
              type="button"
              className="lv-icon-btn"
              aria-label="Leave room"
              title="Leave room"
              onClick={askLeave}
            >
              <LogOut size={18} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </header>

      <AnimatePresence>
        {inRoom && status !== 'connected' ? (
          <motion.div
            className="lv-net-banner"
            role="status"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.22 }}
          >
            <span className="lv-spinner" aria-hidden="true" /> Reconnecting to your room — hang tight…
          </motion.div>
        ) : null}
      </AnimatePresence>

      <main className="lv-shell">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={viewKey}
            className="lv-view"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.3, ease: [0.22, 0.9, 0.3, 1] }}
          >
            {view}
          </motion.div>
        </AnimatePresence>
      </main>

      {inRoom && viewKey !== 'finale' ? (
        <footer className="lv-footer">
          <Heart size={12} aria-hidden="true" /> Made for two hearts · Our Love Story · 2nd Anniversary
        </footer>
      ) : null}

      <PartyFx active={fxActive} mode={fxMode} eventKey={fxKey} />

      <div className="lv-toast-region" aria-live="polite" aria-atomic="true">
        <AnimatePresence>
          {toast ? (
            <motion.div
              key={toast.id}
              className={cx('lv-toast', `lv-toast--${toast.tone}`)}
              initial={{ opacity: 0, y: 22, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.97 }}
              transition={{ duration: 0.26, ease: [0.22, 0.9, 0.3, 1] }}
              role="status"
            >
              <span className="lv-toast-dot" aria-hidden="true" />
              <span>{toast.message}</span>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      <Modal
        open={confirmState !== null}
        onClose={() => setConfirmState(null)}
        label={confirmState?.title ?? 'Confirm'}
        className="lv-confirm-modal"
        scrimClassName="lv-confirm-scrim"
      >
        {confirmState ? (
          <div className="lv-confirm">
            <div className="lv-confirm-icon" aria-hidden="true">
              <Heart size={20} />
            </div>
            <h2>{confirmState.title}</h2>
            <p>{confirmState.body}</p>
            <div className="lv-confirm-actions">
              <button type="button" className="lv-btn lv-btn--ghost" onClick={() => setConfirmState(null)}>
                {confirmState.cancelLabel ?? 'Cancel'}
              </button>
              <button
                type="button"
                className={cx(
                  'lv-btn',
                  confirmState.tone === 'danger'
                    ? 'lv-btn--danger'
                    : confirmState.tone === 'gold'
                      ? 'lv-btn--gold'
                      : 'lv-btn--primary'
                )}
                onClick={handleConfirm}
              >
                {confirmState.confirmLabel ?? 'Confirm'}
              </button>
            </div>
          </div>
        ) : null}
      </Modal>
    </UiContext.Provider>
  );
}

function screenKeyForPhase(phase: string, round: number): string {
  switch (phase) {
    case 'lobby':
      return 'lobby';
    case 'quiz':
      return `quiz-${round}`;
    case 'reveal_ready':
      return 'reveal';
    case 'revealed':
      return 'score';
    case 'celebration':
    case 'celebrated':
      return 'celebrate';
    case 'finale':
      return 'finale';
    default:
      return 'landing';
  }
}

function ReconnectView({ status, onLeave }: { status: ConnectionStatus; onLeave: () => void }) {
  return (
    <motion.section
      className="lv-reconnect lv-glass"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 0.9, 0.3, 1] }}
    >
      <div className="lv-reconnect-heart" aria-hidden="true">
        <span className="lv-reconnect-ring" />
        <Heart size={38} strokeWidth={1.6} />
      </div>
      <span className="lv-eyebrow">
        <span className="lv-eyebrow-dot" aria-hidden="true" />
        A quick heartbeat
      </span>
      <h1 className="lv-page-title">Reconnecting to your private room…</h1>
      <p className="lv-lead lv-lead--center">
        {status === 'connecting'
          ? 'Opening the doors and setting the table for two…'
          : 'Your seat at the table is saved. Hang tight for a heartbeat while we find your partner again.'}
      </p>
      <div className="lv-reconnect-bar" aria-hidden="true">
        <span />
      </div>
      <button type="button" className="lv-btn lv-btn--quiet lv-btn--sm" onClick={onLeave}>
        Leave room
      </button>
    </motion.section>
  );
}
