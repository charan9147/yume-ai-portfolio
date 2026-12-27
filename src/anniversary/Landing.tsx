import { useRef, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Heart, KeyRound, Lock, Plus, Sparkles } from 'lucide-react';
import { audio } from './audio';
import type { ActionResult, ConnectionStatus, FatalInfo } from './types';
import { Spinner } from './ui';
import {
  STORAGE,
  cx,
  loadJSON,
  isValidCode,
  normalizeCode,
} from './utils';

interface LandingProps {
  status: ConnectionStatus;
  fatal: FatalInfo | null;
  inviteCode: string;
  onCreate: (name: string) => Promise<ActionResult>;
  onJoin: (code: string, name: string) => Promise<ActionResult>;
  onClearFatal: () => void;
}

type Tab = 'create' | 'join';

const STEPS = [
  {
    n: '01',
    title: 'Answer privately',
    text: 'Ten playful questions about your love story. You each answer on your own device — no peeking allowed.',
  },
  {
    n: '02',
    title: 'Reveal together',
    text: 'Both of you press the heart at the same time. Only then does your matching score float into view.',
  },
  {
    n: '03',
    title: 'Celebrate your love',
    text: 'Match 60% or more and your surprise unlocks: fireworks, a cake for two and ten silly challenges.',
  },
];

const fadeUp = {
  hidden: { opacity: 0, y: 22 },
  show: { opacity: 1, y: 0 },
};

export default function Landing({
  status,
  fatal,
  inviteCode,
  onCreate,
  onJoin,
  onClearFatal,
}: LandingProps) {
  const remembered = loadJSON<string>(STORAGE.name);
  const [tab, setTab] = useState<Tab>(inviteCode ? 'join' : 'create');
  const [name, setName] = useState<string>(typeof remembered === 'string' ? remembered.slice(0, 24) : '');
  const [code, setCode] = useState<string>(inviteCode);
  const [busy, setBusy] = useState<Tab | null>(null);
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);

  const connecting = busy !== null;

  function switchTab(next: Tab) {
    if (next === tab || connecting) return;
    setTab(next);
    setError(null);
    onClearFatal();
    audio.play('tap');
  }

  function validate(): string | null {
    if (!name.trim()) {
      nameRef.current?.focus();
      return 'Add your name first so your partner knows who just walked in.';
    }
    if (tab === 'join') {
      const normalized = normalizeCode(code);
      if (!isValidCode(normalized)) {
        codeRef.current?.focus();
        return 'That room code looks a little off. It should be 6 letters or numbers, like HEART2.';
      }
    }
    return null;
  }

  async function run(target: Tab) {
    if (busyRef.current) return;
    setError(null);
    onClearFatal();
    const problem = validate();
    if (problem) {
      setError(problem);
      audio.play('error');
      return;
    }
    busyRef.current = true;
    setBusy(target);
    audio.play('tap');
    const result =
      target === 'create' ? await onCreate(name.trim()) : await onJoin(normalizeCode(code), name.trim());
    busyRef.current = false;
    setBusy(null);
    if (!result.ok && result.code !== 'CANCELLED') {
      setError(result.message ?? 'We could not open the room just now. Please try again.');
      audio.play('error');
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(tab);
  }

  const shownError = error ?? fatal?.message ?? null;

  return (
    <div className="lv-landing-page">
      <motion.section
        className="lv-landing"
        initial="hidden"
        animate="show"
        transition={{ staggerChildren: 0.08, delayChildren: 0.05 }}
      >
        <motion.div className="lv-landing-copy" variants={fadeUp} transition={{ duration: 0.55, ease: [0.22, 0.9, 0.3, 1] }}>
          <span className="lv-eyebrow">
            <span className="lv-eyebrow-dot" aria-hidden="true" />
            Our Love Story · 2nd Anniversary Edition
          </span>
          <p className="lv-script lv-landing-script">Two years of us</p>
          <h1 className="lv-landing-title">
            Ten little questions.
            <br />
            One <em>unforgettable</em> surprise.
          </h1>
          <p className="lv-lead">
            A private anniversary game for just the two of you. Answer ten questions about your love
            story, reveal how well you match, and unlock a sweet surprise waiting at 60%.
          </p>

          <ul className="lv-perks" aria-label="How the game works">
            <li>
              <span className="lv-perk-num">10</span>
              <span className="lv-perk-label">questions to answer</span>
            </li>
            <li>
              <span className="lv-perk-num">10%</span>
              <span className="lv-perk-label">for every match</span>
            </li>
            <li>
              <span className="lv-perk-num">60%</span>
              <span className="lv-perk-label">unlocks the surprise</span>
            </li>
          </ul>

          <p className="lv-landing-aside">
            <Heart size={15} aria-hidden="true" />
            Made for two devices, one shared moment.
          </p>
        </motion.div>

        <motion.div
          className="lv-panel lv-glass"
          variants={fadeUp}
          transition={{ duration: 0.55, ease: [0.22, 0.9, 0.3, 1] }}
        >
          <div className="lv-panel-seal" aria-hidden="true">
            <Heart size={18} />
          </div>
          <header className="lv-panel-head">
            <h2>Begin your anniversary game</h2>
            <p>One private room, two hearts. It takes about five minutes — and you each play from your own phone or laptop.</p>
          </header>

          <div className="lv-tabs" role="tablist" aria-label="Create or join a room">
            <span className={cx('lv-tab-glider', tab === 'join' && 'is-right')} aria-hidden="true" />
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'create'}
              className={cx('lv-tab', tab === 'create' && 'is-active')}
              onClick={() => switchTab('create')}
            >
              <Plus size={16} aria-hidden="true" />
              Create a room
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'join'}
              className={cx('lv-tab', tab === 'join' && 'is-active')}
              onClick={() => switchTab('join')}
            >
              <KeyRound size={15} aria-hidden="true" />
              Join with code
            </button>
          </div>

          {inviteCode ? (
            <div className="lv-invite-banner">
              <Sparkles size={16} aria-hidden="true" />
              <span>
                You were invited to room <b>{inviteCode}</b>. Enter your name to step inside.
              </span>
            </div>
          ) : null}

          <form className="lv-form" onSubmit={handleSubmit} noValidate>
            {tab === 'join' ? (
              <div className="lv-field">
                <label htmlFor="lv-join-code">Room code</label>
                <input
                  ref={codeRef}
                  id="lv-join-code"
                  className="lv-input lv-input--code"
                  type="text"
                  inputMode="text"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={6}
                  placeholder="HEART2"
                  value={code}
                  onChange={(event) => {
                    setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6));
                    if (error) setError(null);
                  }}
                  aria-describedby="lv-code-hint"
                />
                <span id="lv-code-hint" className="lv-hint">
                  The six-character code your partner shared with you.
                </span>
              </div>
            ) : null}

            <div className="lv-field">
              <label htmlFor="lv-name">Your name</label>
              <input
                ref={nameRef}
                id="lv-name"
                className="lv-input"
                type="text"
                autoComplete="given-name"
                maxLength={24}
                placeholder="e.g. Meera"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (error) setError(null);
                }}
                aria-describedby="lv-name-hint"
              />
              <span id="lv-name-hint" className="lv-hint">
                This is how your partner will see you in the room.
              </span>
            </div>

            {shownError ? (
              <div className="lv-alert" role="alert">
                <span className="lv-alert-dot" aria-hidden="true" />
                <span>{shownError}</span>
              </div>
            ) : null}

            <button
              type="submit"
              className="lv-btn lv-btn--primary lv-btn--xl lv-btn--block"
              disabled={connecting || status === 'connecting'}
              aria-busy={connecting}
            >
              {connecting ? (
                <>
                  <Spinner />
                  {tab === 'create' ? 'Opening your private room…' : 'Joining your room…'}
                </>
              ) : tab === 'create' ? (
                <>
                  Create Our Private Room
                  <span aria-hidden="true"> ❤️</span>
                  <ArrowRight size={18} aria-hidden="true" />
                </>
              ) : (
                <>
                  Join Our Room
                  <span aria-hidden="true"> ❤️</span>
                  <ArrowRight size={18} aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          <p className="lv-panel-foot">
            <Lock size={14} aria-hidden="true" />
            No sign-ups, no emails. Just the two of you and a private room code.
          </p>
        </motion.div>
      </motion.section>

      <motion.ol
        className="lv-steps"
        initial="hidden"
        animate="show"
        transition={{ staggerChildren: 0.09, delayChildren: 0.25 }}
        aria-label="How it works"
      >
        {STEPS.map((step) => (
          <motion.li
            key={step.n}
            className="lv-step lv-glass"
            variants={fadeUp}
            transition={{ duration: 0.5, ease: [0.22, 0.9, 0.3, 1] }}
          >
            <span className="lv-step-num">{step.n}</span>
            <div>
              <strong>{step.title}</strong>
              <p>{step.text}</p>
            </div>
          </motion.li>
        ))}
      </motion.ol>
    </div>
  );
}
