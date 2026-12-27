import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Check, Heart, Lock } from 'lucide-react';
import { QUESTIONS, TOTAL_QUESTIONS } from '../../shared/love-data.js';
import { audio } from './audio';
import type { ActionResult, LoveAction, PublicState, Role } from './types';
import { Spinner } from './ui';
import {
  STORAGE,
  cx,
  loadJSON,
  partnerOf,
  removeKey,
  saveJSON,
} from './utils';

interface QuizProps {
  room: PublicState;
  role: Role;
  act: (action: LoveAction, payload?: Record<string, unknown>) => Promise<ActionResult>;
}

interface Draft {
  answers: Array<number | null>;
  index: number;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

function readDraft(key: string): Draft {
  const raw = loadJSON<Partial<Draft>>(key);
  const answers = Array.from({ length: TOTAL_QUESTIONS }, (_, i) => {
    const value = raw && Array.isArray(raw.answers) ? raw.answers[i] : null;
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 4 ? value : null;
  });
  let index = raw && typeof raw.index === 'number' && Number.isInteger(raw.index) ? raw.index : 0;
  index = Math.max(0, Math.min(TOTAL_QUESTIONS - 1, index));
  return { answers, index };
}

const cardVariants = {
  enter: (direction: number) => ({ opacity: 0, x: direction * 36 }),
  center: { opacity: 1, x: 0 },
  exit: (direction: number) => ({ opacity: 0, x: direction * -36 }),
};

export default function Quiz({ room, role, act }: QuizProps) {
  const partner = partnerOf(role);
  const myName = room.names[role];
  const partnerName = room.names[partner] ?? 'Your partner';
  const draftKey = STORAGE.draft(room.code, role, room.round);

  const [draft, setDraft] = useState<Draft>(() => readDraft(draftKey));
  const [direction, setDirection] = useState(1);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sealedLocally, setSealedLocally] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastSentRef = useRef<number | null>(null);

  const { answers, index } = draft;
  const submitted = room.submitted[role] || sealedLocally;
  const answeredCount = answers.filter((value) => value !== null).length;
  const allAnswered = answeredCount === TOTAL_QUESTIONS;
  const current = QUESTIONS[index];

  // Persist the in-progress draft on this device so a refresh never loses answers.
  useEffect(() => {
    if (submitted) {
      removeKey(draftKey);
      return;
    }
    saveJSON(draftKey, draft);
  }, [draft, draftKey, submitted]);

  // Share only how far along we are — never the answers themselves.
  useEffect(() => {
    if (submitted) return;
    if (lastSentRef.current === index) return;
    lastSentRef.current = index;
    void act('progress', { count: index }).then((result) => {
      if (!result.ok) lastSentRef.current = null;
    });
  }, [index, submitted, act]);

  if (submitted) {
    return <SealedPanel room={room} role={role} />;
  }

  function choose(optionIndex: number) {
    setDraft((previous) => ({
      ...previous,
      answers: previous.answers.map((value, i) => (i === index ? optionIndex : value)),
    }));
    if (error) setError(null);
    audio.play('select');
  }

  function goTo(nextIndex: number) {
    const clamped = Math.max(0, Math.min(TOTAL_QUESTIONS - 1, nextIndex));
    if (clamped === index) return;
    const forward = clamped > index;
    setDirection(forward ? 1 : -1);
    setConfirming(false);
    setDraft((previous) => ({ ...previous, index: clamped }));
    audio.play(forward ? 'next' : 'back');
  }

  async function submitAnswers() {
    if (submitting) return;
    if (!answers.every((value): value is number => value !== null && value >= 0 && value < 4)) {
      setConfirming(false);
      setError('A few questions are still waiting for your answer. Fill them all in, then seal your answers.');
      audio.play('error');
      return;
    }
    setSubmitting(true);
    setError(null);
    const result = await act('submit_answers', { answers });
    setSubmitting(false);
    if (result.ok) {
      removeKey(draftKey);
      setConfirming(false);
      setSealedLocally(true);
      audio.play('message');
    } else if (result.code === 'ALREADY_SUBMITTED') {
      removeKey(draftKey);
      setSealedLocally(true);
      setConfirming(false);
    } else {
      setError(result.message ?? 'We could not seal your answers just now. Please try again.');
      audio.play('error');
    }
  }

  const partnerOnline = room.online[partner];
  const partnerSealed = room.submitted[partner];
  const partnerProgress = room.progress[partner];
  const partnerStatus = partnerSealed
    ? 'answers sealed'
    : !partnerOnline
      ? 'offline'
      : partnerProgress > 0
        ? `on question ${Math.min(TOTAL_QUESTIONS, partnerProgress + 1)} of ${TOTAL_QUESTIONS}`
        : 'just getting started';

  return (
    <motion.section
      className="lv-quiz"
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 0.9, 0.3, 1] }}
    >
      <header className="lv-quiz-top">
        <div className="lv-quiz-meta">
          <span className="lv-eyebrow">
            <span className="lv-eyebrow-dot" aria-hidden="true" />
            Our Love Quiz · Round {room.round}
          </span>
          <h1 className="lv-quiz-heading">
            {myName}, answer from the <em>heart</em>.
          </h1>
        </div>
        <div className="lv-quiz-status" aria-live="polite">
          <span className="lv-chip lv-chip--you">
            <Heart size={13} aria-hidden="true" />
            You · {answeredCount}/{TOTAL_QUESTIONS} answered
          </span>
          <span className={cx('lv-chip', partnerSealed ? 'lv-chip--done' : 'lv-chip--partner')}>
            {partnerSealed ? (
              <Check size={13} strokeWidth={3} aria-hidden="true" />
            ) : (
              <span className={cx('lv-live-dot', !partnerOnline && 'is-offline')} aria-hidden="true" />
            )}
            {partnerName} · {partnerStatus}
          </span>
        </div>
      </header>

      <div
        className="lv-quiz-progress"
        role="progressbar"
        aria-label="Questions answered"
        aria-valuemin={0}
        aria-valuemax={TOTAL_QUESTIONS}
        aria-valuenow={answeredCount}
      >
        {QUESTIONS.map((question, i) => (
          <span
            key={question.id}
            className={cx('lv-qseg', answers[i] !== null && 'is-answered', i === index && 'is-current')}
          />
        ))}
      </div>

      <div className="lv-quiz-stage">
        <AnimatePresence mode="wait" custom={direction} initial={false}>
          <motion.article
            key={index}
            className="lv-question-card lv-glass"
            custom={direction}
            variants={cardVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.28, ease: [0.22, 0.9, 0.3, 1] }}
          >
            <div className="lv-question-head">
              <span className="lv-qnum">
                Question {index + 1} <span>/ {TOTAL_QUESTIONS}</span>
              </span>
              <span className="lv-qemoji" aria-hidden="true">
                {current.emoji}
              </span>
            </div>

            <h2 className="lv-question-text" id={`lv-question-${index}`}>
              {current.question}
            </h2>
            <p className="lv-question-hint">Pick the answer that feels most like the two of you.</p>

            <div className="lv-options" role="group" aria-labelledby={`lv-question-${index}`}>
              {current.options.map((option, optionIndex) => {
                const selected = answers[index] === optionIndex;
                return (
                  <button
                    key={option}
                    type="button"
                    className={cx('lv-option', selected && 'is-selected')}
                    aria-pressed={selected}
                    onClick={() => choose(optionIndex)}
                  >
                    <span className="lv-option-letter" aria-hidden="true">
                      {OPTION_LETTERS[optionIndex]}
                    </span>
                    <span className="lv-option-text">{option}</span>
                    <span className="lv-option-check" aria-hidden="true">
                      {selected ? <Check size={15} strokeWidth={3} /> : null}
                    </span>
                  </button>
                );
              })}
            </div>

            {allAnswered && index < TOTAL_QUESTIONS - 1 ? (
              <button
                type="button"
                className="lv-ready-banner"
                onClick={() => {
                  setDirection(1);
                  setDraft((previous) => ({ ...previous, index: TOTAL_QUESTIONS - 1 }));
                  audio.play('next');
                }}
              >
                <Check size={15} strokeWidth={3} aria-hidden="true" />
                All 10 answers picked — review or seal them
                <span aria-hidden="true">💌</span>
              </button>
            ) : null}

            <AnimatePresence initial={false}>
              {confirming ? (
                <motion.div
                  className="lv-seal-panel"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.25, ease: [0.22, 0.9, 0.3, 1] }}
                >
                  <div className="lv-seal-inner">
                    <div className="lv-seal-copy">
                      <strong>Seal your answers, {myName}?</strong>
                      <p>
                        You will not be able to change them after this, and they stay hidden until{' '}
                        {partnerName} seals theirs too.
                      </p>
                    </div>
                    <div className="lv-seal-actions">
                      <button
                        type="button"
                        className="lv-btn lv-btn--ghost lv-btn--sm"
                        disabled={submitting}
                        onClick={() => {
                          setConfirming(false);
                          audio.play('back');
                        }}
                      >
                        Not yet
                      </button>
                      <button
                        type="button"
                        className="lv-btn lv-btn--primary lv-btn--sm"
                        disabled={submitting}
                        onClick={() => void submitAnswers()}
                      >
                        {submitting ? (
                          <>
                            <Spinner /> Sealing…
                          </>
                        ) : (
                          <>
                            Yes, Seal Them <span aria-hidden="true">💌</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>

            {error ? (
              <div className="lv-alert" role="alert">
                <span className="lv-alert-dot" aria-hidden="true" />
                <span>{error}</span>
              </div>
            ) : null}

            <div className="lv-quiz-nav">
              <button
                type="button"
                className="lv-btn lv-btn--ghost lv-quiz-back"
                disabled={index === 0}
                onClick={() => goTo(index - 1)}
              >
                <ArrowLeft size={16} aria-hidden="true" /> Back
              </button>

              <div className="lv-quiz-dots" role="group" aria-label="Jump to a question">
                {QUESTIONS.map((question, i) => (
                  <button
                    key={question.id}
                    type="button"
                    className={cx(
                      'lv-quiz-dot',
                      i === index && 'is-current',
                      answers[i] !== null && 'is-answered'
                    )}
                    aria-label={`Question ${i + 1}${answers[i] !== null ? ', answered' : ''}`}
                    aria-current={i === index ? 'step' : undefined}
                    onClick={() => goTo(i)}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>

              {index < TOTAL_QUESTIONS - 1 ? (
                <button type="button" className="lv-btn lv-btn--primary lv-quiz-next" onClick={() => goTo(index + 1)}>
                  Next <ArrowRight size={16} aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  className="lv-btn lv-btn--primary lv-quiz-next"
                  disabled={!allAnswered || confirming}
                  onClick={() => {
                    setConfirming(true);
                    audio.play('tap');
                  }}
                >
                  <Lock size={15} aria-hidden="true" /> Seal My Answers <span aria-hidden="true">💌</span>
                </button>
              )}
            </div>
          </motion.article>
        </AnimatePresence>
      </div>

      <p className="lv-quiz-foot">
        <Lock size={13} aria-hidden="true" />
        Your picks are saved on this device as you go, so a refresh will not lose your place. No peeking
        until you both reveal!
      </p>
    </motion.section>
  );
}

function SealedPanel({ room, role }: { room: PublicState; role: Role }) {
  const partner = partnerOf(role);
  const myName = room.names[role];
  const partnerName = room.names[partner] ?? 'Your partner';
  const partnerSealed = room.submitted[partner];
  const partnerOnline = room.online[partner];
  const partnerProgress = room.progress[partner];
  const partnerAt = Math.min(TOTAL_QUESTIONS, partnerProgress + 1);
  const filledDots = partnerProgress > 0 ? Math.min(TOTAL_QUESTIONS, partnerProgress + 1) : 0;

  return (
    <motion.section
      className="lv-sealed"
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 0.9, 0.3, 1] }}
    >
      <div className="lv-sealed-card lv-glass">
        <div className="lv-envelope" aria-hidden="true">
          <div className="lv-envelope-body">
            <Heart size={26} />
          </div>
          <div className="lv-envelope-flap" />
          <span className="lv-envelope-seal">
            <Heart size={15} />
          </span>
        </div>

        <span className="lv-eyebrow">
          <span className="lv-eyebrow-dot" aria-hidden="true" />
          Answers sealed
        </span>
        <h1 className="lv-page-title lv-sealed-title">Your answers are sealed, {myName}!</h1>
        <p className="lv-lead lv-lead--center">
          They stay secret until {partnerName} seals theirs too — then you will both reveal your score
          together.
        </p>

        <div className="lv-sealed-status">
          <div className="lv-sealed-row is-done">
            <span className="lv-sealed-check" aria-hidden="true">
              <Check size={16} strokeWidth={3} />
            </span>
            <div className="lv-sealed-row-copy">
              <strong>You</strong>
              <span>Sealed and safely tucked away</span>
            </div>
          </div>

          <div className={cx('lv-sealed-row', partnerSealed ? 'is-done' : 'is-waiting')}>
            {partnerSealed ? (
              <span className="lv-sealed-check" aria-hidden="true">
                <Check size={16} strokeWidth={3} />
              </span>
            ) : (
              <span className="lv-sealed-wait" aria-hidden="true">
                <span className="lv-pulse-dot" />
              </span>
            )}
            <div className="lv-sealed-row-copy">
              <strong>{partnerName}</strong>
              <span>
                {partnerSealed
                  ? 'Sealed! Get ready to reveal…'
                  : partnerOnline
                    ? `Answering question ${partnerAt} of ${TOTAL_QUESTIONS}…`
                    : 'Offline right now — waiting for them to come back'}
              </span>
              {!partnerSealed ? (
                <span className="lv-sealed-dots" aria-hidden="true">
                  {QUESTIONS.map((question, i) => (
                    <i key={question.id} className={cx(i < filledDots && 'is-filled')} />
                  ))}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <p className="lv-waiting-line" role="status">
          <span className="lv-pulse-dot" aria-hidden="true" />
          {partnerSealed ? 'Both sealed! Opening the reveal…' : `Waiting for ${partnerName} to finish…`}
        </p>
      </div>
    </motion.section>
  );
}
