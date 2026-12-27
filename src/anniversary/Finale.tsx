import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Camera, Download, Heart, RotateCcw, Sparkles, X } from 'lucide-react';
import { tierForScore } from '../../shared/love-data.js';
import { audio } from './audio';
import { cardFileName, renderAnniversaryCard } from './card';
import MemoryLane from './MemoryLane';
import type { ActionResult, LoveAction, PublicState } from './types';
import { GoldCrown, Modal, Ornament, Spinner, useUi } from './ui';
import { formatDate } from './utils';

interface FinaleProps {
  room: PublicState;
  act: (action: LoveAction, payload?: Record<string, unknown>) => Promise<ActionResult>;
  onLeave: () => void;
}

interface CardPreview {
  url: string;
  filename: string;
}

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.09, delayChildren: 0.05 } },
};

const rise = {
  hidden: { opacity: 0, y: 22 },
  show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: [0.22, 0.9, 0.3, 1] as const } },
};

export default function Finale({ room, act, onLeave }: FinaleProps) {
  const { notify, confirm } = useUi();
  const p1Name = room.names.p1;
  const p2Name = room.names.p2 ?? 'Partner 2';
  const score = room.result?.score ?? 0;
  const matchedCount = room.result?.matchedCount ?? 0;
  const tier = tierForScore(score);
  const isSoulmate = tier.id === 'soulmate';
  const completedCount = room.completedActivities.length;
  const finaleDate = formatDate(room.finaleAt ?? room.updatedAt);

  const [memoryOpen, setMemoryOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<'celebrate' | 'fresh' | null>(null);
  const [cardBusy, setCardBusy] = useState(false);
  const [cardPreview, setCardPreview] = useState<CardPreview | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    []
  );

  function celebrateAgain() {
    if (busyAction) return;
    confirm({
      title: 'Celebrate all over again?',
      body: 'The cake becomes whole again, the candles are relit and the fireworks wait for a second grand entrance. You will cut the cake together once more, and the funny challenges reset for a fresh set.',
      confirmLabel: '🎂 Celebrate Again',
      cancelLabel: 'Not yet',
      tone: 'gold',
      onConfirm: async () => {
        setBusyAction('celebrate');
        const response = await act('celebrate_again');
        setBusyAction(null);
        if (!response.ok) {
          notify(response.message ?? 'Could not restart the celebration right now.', 'error');
          audio.play('error');
        }
      },
    });
  }

  function freshQuiz() {
    if (busyAction) return;
    confirm({
      title: 'Start a brand-new quiz round?',
      body: 'You will both go back to ten blank questions. The answers, score and challenges from this round will be cleared for both partners.',
      confirmLabel: 'Start Fresh Quiz 🔁',
      cancelLabel: 'Keep our finale',
      tone: 'primary',
      onConfirm: async () => {
        setBusyAction('fresh');
        const response = await act('replay_quiz');
        setBusyAction(null);
        if (!response.ok) {
          notify(response.message ?? 'Could not start a fresh quiz right now.', 'error');
          audio.play('error');
        }
      },
    });
  }

  async function saveCard() {
    if (cardBusy || !room.result) return;
    setCardBusy(true);
    audio.play('tap');
    try {
      const blob = await renderAnniversaryCard({
        names: { p1: p1Name, p2: p2Name },
        score,
        matchedCount,
        matches: room.result.matches.map((item) => item.match),
        completedCount,
        dateText: finaleDate,
        roomCode: room.code,
      });
      const filename = cardFileName(room.code);
      const url = URL.createObjectURL(blob);
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = url;

      // Save it immediately, and keep a preview open for sharing or re-saving.
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.rel = 'noopener';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setCardPreview({ url, filename });
      notify('Your anniversary card is ready — saved to your downloads 💌', 'success');
      audio.play('confetti');
    } catch (error) {
      notify(
        error instanceof Error ? error.message : 'Could not paint your anniversary card. Please try again.',
        'error'
      );
      audio.play('error');
    } finally {
      setCardBusy(false);
    }
  }

  return (
    <motion.section className="lv-finale" variants={container} initial="hidden" animate="show">
      <motion.div className="lv-finale-hero lv-glass" variants={rise}>
        <div className="lv-finale-ornaments" aria-hidden="true">
          <span className="lv-finale-ornament lv-finale-ornament--one">❤</span>
          <span className="lv-finale-ornament lv-finale-ornament--two">✦</span>
          <span className="lv-finale-ornament lv-finale-ornament--three">❤</span>
          <span className="lv-finale-ornament lv-finale-ornament--four">✦</span>
        </div>

        {isSoulmate ? (
          <div className="lv-finale-crown">
            <GoldCrown size={96} />
          </div>
        ) : null}

        <span className="lv-eyebrow">
          <span className="lv-eyebrow-dot" aria-hidden="true" />
          Our anniversary finale
        </span>
        <p className="lv-script lv-finale-script">Happy Anniversary, you two</p>
        <h1 className="lv-finale-title">
          2 YEARS OF LOVE <span aria-hidden="true">❤️</span>
        </h1>

        <p className="lv-script lv-finale-names">
          <span>{p1Name}</span>
          <Heart size={22} className="lv-finale-names-heart" aria-hidden="true" />
          <span>{p2Name}</span>
        </p>

        <Ornament />

        <p className="lv-finale-message">
          Every little moment became a beautiful memory. Here's to more laughter, adventures, silly
          fights and endless happiness together.
        </p>

        <div className="lv-finale-stats" aria-label="Our anniversary highlights">
          <div className="lv-finale-stat">
            <span className="lv-finale-stat-value">{score}%</span>
            <span className="lv-finale-stat-label">Match score</span>
          </div>
          <div className="lv-finale-stat">
            <span className="lv-finale-stat-value" aria-hidden="true">
              {tier.emoji}
            </span>
            <span className="lv-finale-stat-label">{tier.title}</span>
          </div>
          <div className="lv-finale-stat">
            <span className="lv-finale-stat-value">{completedCount}</span>
            <span className="lv-finale-stat-label">
              {completedCount === 1 ? 'Challenge completed' : 'Challenges completed'}
            </span>
          </div>
        </div>

        <div className="lv-finale-actions">
          <button
            type="button"
            className="lv-btn lv-btn--ghost lv-btn--lg lv-finale-btn"
            onClick={() => {
              audio.play('tap');
              setMemoryOpen(true);
            }}
          >
            <span aria-hidden="true">❤️</span> Replay Our Memories
          </button>
          <button
            type="button"
            className="lv-btn lv-btn--gold lv-btn--lg lv-finale-btn"
            disabled={busyAction !== null}
            aria-busy={busyAction === 'celebrate'}
            onClick={celebrateAgain}
          >
            {busyAction === 'celebrate' ? <Spinner /> : null}
            <span aria-hidden="true">🎂</span> Celebrate Again
          </button>
          <button
            type="button"
            className="lv-btn lv-btn--primary lv-btn--lg lv-finale-btn"
            disabled={cardBusy}
            aria-busy={cardBusy}
            onClick={() => void saveCard()}
          >
            {cardBusy ? <Spinner /> : <Camera size={18} aria-hidden="true" />}
            <span aria-hidden="true">📸</span> Save Our Anniversary Card
          </button>
        </div>

        <div className="lv-finale-meta">
          <span className="lv-finale-meta-date">
            <Sparkles size={14} aria-hidden="true" /> Celebrated together on {finaleDate}
          </span>
          <span className="lv-finale-meta-sep" aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            className="lv-link-btn"
            disabled={busyAction !== null}
            onClick={freshQuiz}
          >
            <RotateCcw size={13} aria-hidden="true" />
            {busyAction === 'fresh' ? 'Starting a fresh quiz…' : 'Start a Fresh Quiz 🔁'}
          </button>
          <span className="lv-finale-meta-sep" aria-hidden="true">
            ·
          </span>
          <button type="button" className="lv-link-btn" onClick={onLeave}>
            Leave room
          </button>
        </div>
      </motion.div>

      <motion.p className="lv-finale-foot" variants={rise}>
        <Heart size={13} aria-hidden="true" /> From our first hello to forever · room {room.code} ·{' '}
        {formatDate(room.createdAt)}
      </motion.p>

      <MemoryLane open={memoryOpen} onClose={() => setMemoryOpen(false)} room={room} />

      <Modal
        open={cardPreview !== null}
        onClose={() => setCardPreview(null)}
        label="Our anniversary card preview"
        className="lv-card-modal"
        scrimClassName="lv-card-scrim"
      >
        {cardPreview ? (
          <div className="lv-card-modal-inner">
            <header className="lv-card-modal-head">
              <div>
                <span className="lv-card-kicker">Your keepsake</span>
                <h2>Our Anniversary Card</h2>
              </div>
              <button
                type="button"
                className="lv-icon-btn"
                onClick={() => setCardPreview(null)}
                aria-label="Close card preview"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </header>
            <div className="lv-card-preview-wrap">
              <img
                className="lv-card-preview"
                src={cardPreview.url}
                alt={`Our 2nd anniversary card: ${p1Name} and ${p2Name}, ${score} percent match, ${tier.title}`}
              />
            </div>
            <div className="lv-card-modal-actions">
              <a
                className="lv-btn lv-btn--primary lv-btn--lg"
                href={cardPreview.url}
                download={cardPreview.filename}
              >
                <Download size={17} aria-hidden="true" /> Download PNG
              </a>
              <button
                type="button"
                className="lv-btn lv-btn--ghost lv-btn--lg"
                onClick={() => setCardPreview(null)}
              >
                Close
              </button>
            </div>
            <p className="lv-card-modal-note">
              1080 × 1350 px · ready for WhatsApp, Instagram or your lock screen.
            </p>
          </div>
        ) : null}
      </Modal>
    </motion.section>
  );
}
