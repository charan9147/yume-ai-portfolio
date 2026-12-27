import { useEffect, useId, useState, type CSSProperties } from 'react';
import { motion } from 'framer-motion';
import { Heart, Lock, RotateCcw, Sparkles } from 'lucide-react';
import { CAKE_MIN_SCORE, QUESTIONS, tierForScore } from '../../shared/love-data.js';
import { audio } from './audio';
import MemoryLane from './MemoryLane';
import type { ActionResult, LoveAction, PublicState, QuizResult, Role } from './types';
import { GoldCrown, Spinner, useUi } from './ui';
import { cx, partnerOf, prefersReducedMotion } from './utils';

interface ScoreRevealProps {
  room: PublicState;
  role: Role;
  act: (action: LoveAction, payload?: Record<string, unknown>) => Promise<ActionResult>;
}

const HEART_PATH =
  'M120 202 C 58 162, 10 124, 10 76 C 10 42, 36 18, 68 18 C 92 18, 110 30, 120 50 C 130 30, 148 18, 172 18 C 204 18, 230 42, 230 76 C 230 124, 182 162, 120 202 Z';

export default function ScoreReveal(props: ScoreRevealProps) {
  const result = props.room.result;
  if (!result) return null;
  return <ScoreContent room={props.room} role={props.role} act={props.act} result={result} />;
}

function ScoreContent({
  room,
  role,
  act,
  result,
}: {
  room: PublicState;
  role: Role;
  act: (action: LoveAction, payload?: Record<string, unknown>) => Promise<ActionResult>;
  result: QuizResult;
}) {
  const { notify, confirm } = useUi();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const partner = partnerOf(role);
  const myName = room.names[role];
  const p1Name = room.names.p1;
  const p2Name = room.names.p2 ?? 'Partner 2';
  const partnerName = room.names[partner] ?? 'Your partner';

  const score = result.score;
  const tier = tierForScore(score);
  const unlocked = score >= CAKE_MIN_SCORE;
  const isSoulmate = tier.id === 'soulmate';

  const [display, setDisplay] = useState(0);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);

  useEffect(() => {
    if (prefersReducedMotion() || score === 0) {
      setDisplay(score);
      setDone(true);
      audio.play('scoreReveal');
      return;
    }
    let raf = 0;
    let start = 0;
    let lastBucket = -1;
    const duration = Math.max(1100, 700 + score * 14);
    const step = (now: number) => {
      if (!start) start = now;
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const value = Math.round(score * eased);
      setDisplay(value);
      const bucket = Math.floor(value / 5);
      if (bucket !== lastBucket) {
        lastBucket = bucket;
        audio.play('scoreTick', value / 100);
      }
      if (t < 1) {
        raf = window.requestAnimationFrame(step);
      } else {
        setDisplay(score);
        setDone(true);
        audio.play('scoreReveal');
      }
    };
    raf = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(raf);
  }, [score]);

  async function enterCelebration() {
    if (busy) return;
    setBusy(true);
    audio.play('tap');
    const response = await act('enter_celebration');
    setBusy(false);
    if (!response.ok) {
      notify(response.message ?? 'The surprise is not ready just yet. Please try again.', 'error');
      audio.play('error');
    }
  }

  function replayTogether() {
    if (busy) return;
    confirm({
      title: 'Play a fresh round together?',
      body: 'Both of you will get ten blank questions, and the answers and score from this round will be cleared for both partners.',
      confirmLabel: 'Play Again Together 🔁',
      tone: 'primary',
      onConfirm: async () => {
        const response = await act('replay_quiz');
        if (!response.ok) {
          notify(response.message ?? 'Could not start a new round right now.', 'error');
          audio.play('error');
        }
      },
    });
  }

  const headline = unlocked
    ? isSoulmate
      ? 'A perfect ten out of ten!'
      : score >= 80
        ? 'You two are practically telepathic!'
        : 'You two really do get each other!'
    : score >= 50
      ? 'So close — and so much fun!'
      : 'The fun is in the surprises!';

  const fillHeight = (220 * display) / 100;
  const heartOnFill = display >= 56;

  return (
    <section className="lv-score-page">
      <motion.header
        className="lv-page-head"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.22, 0.9, 0.3, 1] }}
      >
        <span className="lv-eyebrow">
          <span className="lv-eyebrow-dot" aria-hidden="true" />
          The hearts have spoken
        </span>
        <p className="lv-script lv-page-script">Our match score</p>
        <h1 className="lv-page-title">{headline}</h1>
        <p className="lv-lead lv-lead--center">
          Ten questions, two hearts, one honest little number. {myName} &amp; {partnerName}, this one is
          yours.
        </p>
      </motion.header>

      <div className="lv-score-stage">
        <motion.div
          className={cx('lv-score-heart-card lv-glass', isSoulmate && 'is-soulmate', done && 'is-done')}
          initial={{ opacity: 0, scale: 0.94, y: 18 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 0.9, 0.3, 1] }}
        >
          {isSoulmate ? (
            <div className="lv-score-crown">
              <GoldCrown size={104} />
            </div>
          ) : null}

          <div
            className="lv-score-heart"
            role="img"
            aria-label={`${myName} and ${partnerName} matched ${score} percent: ${result.matchedCount} of 10 answers`}
          >
            <svg viewBox="0 0 240 220" className="lv-score-heart-svg" aria-hidden="true">
              <defs>
                <clipPath id={`lv-heart-clip-${uid}`}>
                  <path d={HEART_PATH} />
                </clipPath>
                <linearGradient id={`lv-heart-fill-${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#ffcdd8" />
                  <stop offset="0.42" stopColor="#f26d92" />
                  <stop offset="1" stopColor="#a30f36" />
                </linearGradient>
                <linearGradient id={`lv-heart-stroke-${uid}`} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#f3d896" />
                  <stop offset="0.55" stopColor="#c99a4b" />
                  <stop offset="1" stopColor="#9d6d25" />
                </linearGradient>
              </defs>

              <path d={HEART_PATH} fill="#fff7f1" stroke="rgba(125, 11, 40, 0.12)" strokeWidth="5" />
              <g clipPath={`url(#lv-heart-clip-${uid})`}>
                <rect
                  x="0"
                  y={220 - fillHeight}
                  width="240"
                  height={fillHeight}
                  fill={`url(#lv-heart-fill-${uid})`}
                />
                <ellipse cx="76" cy="56" rx="30" ry="18" fill="#ffffff" opacity="0.3" transform="rotate(-28 76 56)" />
              </g>
              <path
                d={HEART_PATH}
                fill="none"
                stroke={`url(#lv-heart-stroke-${uid})`}
                strokeWidth="5.5"
                strokeLinecap="round"
                pathLength={100}
                strokeDasharray={100}
                strokeDashoffset={100 - display}
              />
            </svg>

            <div className={cx('lv-score-num', heartOnFill && 'is-on-fill')} aria-hidden="true">
              <span className="lv-score-value">{display}</span>
              <span className="lv-score-pct">%</span>
            </div>
          </div>

          <div className="lv-score-under">
            <div className="lv-score-tier-pill" style={{ '--tier-accent': tier.accent } as CSSProperties}>
              <span aria-hidden="true">{tier.emoji}</span> {tier.badge}
            </div>
            <p className="lv-score-caption">
              {isSoulmate ? 'A perfect ten out of ten!' : `${result.matchedCount} of 10 answers matched`}
            </p>
          </div>
        </motion.div>

        <motion.div
          className="lv-tier-card lv-glass"
          initial={{ opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.12, ease: [0.22, 0.9, 0.3, 1] }}
        >
          <div className="lv-tier-top">
            <span className="lv-tier-badge">{tier.emoji} {tier.badge}</span>
            {isSoulmate ? (
              <span className="lv-tier-crown-tag">
                <GoldCrown size={24} /> Golden crown club
              </span>
            ) : null}
          </div>

          <div className="lv-tier-emoji" aria-hidden="true">
            {tier.emoji}
          </div>
          <h2 className="lv-tier-title">{tier.title}</h2>
          <p className="lv-tier-tagline">{tier.tagline}</p>
          <p className="lv-tier-msg">{tier.message}</p>

          {unlocked ? (
            <div className="lv-tier-cta">
              <button
                type="button"
                className="lv-btn lv-btn--primary lv-btn--xl lv-btn--block"
                disabled={busy}
                aria-busy={busy}
                onClick={() => void enterCelebration()}
              >
                {busy ? <Spinner /> : <Sparkles size={18} aria-hidden="true" />}
                {busy ? (
                  'Lighting the fireworks…'
                ) : (
                  <>
                    Claim Our Anniversary Surprise <span aria-hidden="true">🎁</span>
                  </>
                )}
              </button>
              <p className="lv-tier-cta-note">
                Fireworks, a cake for two and ten funny challenges are waiting inside.
              </p>
            </div>
          ) : (
            <div className="lv-tier-cta">
              <div className="lv-locked-note">
                <Lock size={15} aria-hidden="true" />
                <span>
                  The anniversary surprise unlocks at 60%. This award is yours forever, though.
                </span>
              </div>
              <div className="lv-tier-cta-row">
                <button
                  type="button"
                  className="lv-btn lv-btn--gold"
                  onClick={() => {
                    audio.play('tap');
                    setMemoryOpen(true);
                  }}
                >
                  <Heart size={16} aria-hidden="true" /> Replay Our Memories
                </button>
                <button type="button" className="lv-btn lv-btn--ghost" disabled={busy} onClick={replayTogether}>
                  <RotateCcw size={16} aria-hidden="true" /> Play Again Together <span aria-hidden="true">🔁</span>
                </button>
              </div>
            </div>
          )}
        </motion.div>
      </div>

      <motion.section
        className="lv-breakdown lv-glass"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, delay: 0.2, ease: [0.22, 0.9, 0.3, 1] }}
        aria-labelledby="lv-breakdown-title"
      >
        <header className="lv-breakdown-head">
          <div>
            <span className="lv-card-kicker">The little details</span>
            <h2 id="lv-breakdown-title">How you two answered</h2>
          </div>
          <div className="lv-breakdown-legend" aria-hidden="true">
            <span className="lv-legend-item">
              <Heart size={14} fill="currentColor" /> matched
            </span>
            <span className="lv-legend-item is-miss">
              <span className="lv-legend-dash" /> different pick
            </span>
          </div>
        </header>

        <ul className="lv-answer-list">
          {QUESTIONS.map((question, i) => {
            const item = result.matches[i];
            if (!item) return null;
            return (
              <li key={question.id} className={cx('lv-answer-row', item.match ? 'is-match' : 'is-miss')}>
                <span className="lv-answer-index">{i + 1}</span>
                <div className="lv-answer-main">
                  <p className="lv-answer-q">
                    <span className="lv-answer-emoji" aria-hidden="true">
                      {question.emoji}
                    </span>
                    {question.question}
                  </p>
                  {item.match ? (
                    <div className="lv-answer-picks">
                      <span className="lv-pick lv-pick--both">
                        <Heart size={13} fill="currentColor" aria-hidden="true" />
                        <b>Both chose:</b> {question.options[item.p1]}
                      </span>
                    </div>
                  ) : (
                    <div className="lv-answer-picks">
                      <span className="lv-pick">
                        <b>{p1Name}:</b> {question.options[item.p1]}
                      </span>
                      <span className="lv-pick">
                        <b>{p2Name}:</b> {question.options[item.p2]}
                      </span>
                    </div>
                  )}
                </div>
                <span
                  className={cx('lv-answer-mark', item.match ? 'is-match' : 'is-miss')}
                  aria-label={item.match ? 'Matched' : 'Different answers'}
                >
                  {item.match ? <Heart size={17} fill="currentColor" aria-hidden="true" /> : <span aria-hidden="true">–</span>}
                </span>
              </li>
            );
          })}
        </ul>

        <p className="lv-breakdown-foot">
          <Sparkles size={14} aria-hidden="true" />
          {p1Name} &amp; {p2Name} · {tier.title} · {result.matchedCount} of 10 answers matched
        </p>
      </motion.section>

      <MemoryLane open={memoryOpen} onClose={() => setMemoryOpen(false)} room={room} />
    </section>
  );
}
