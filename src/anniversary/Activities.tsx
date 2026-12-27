import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, CheckCircle2, Clock3, Heart, Sparkles, Timer, Trophy } from 'lucide-react';
import { ACTIVITIES, activityById } from '../../shared/love-data.js';
import { audio } from './audio';
import type { ActionResult, LoveAction, PublicState, Role } from './types';
import { Spinner, useUi } from './ui';
import { cx, partnerOf, useCountdown } from './utils';

interface ActivitiesProps {
  room: PublicState;
  role: Role;
  act: (action: LoveAction, payload?: Record<string, unknown>) => Promise<ActionResult>;
  clockOffset: number;
}

const RING_RADIUS = 52;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function playSoundForError() {
  audio.play('error');
}

export default function Activities({ room, role, act, clockOffset }: ActivitiesProps) {
  const { notify } = useUi();
  const partner = partnerOf(role);
  const partnerName = room.names[partner] ?? 'Your partner';
  const [busy, setBusy] = useState<string | null>(null);

  const activity = room.activity ? activityById(room.activity.id) : undefined;
  const completedCount = room.completedActivities.length;
  const currentCompleted = room.activity
    ? room.completedActivities.some((entry) => entry.nonce === room.activity?.nonce)
    : false;
  const myDone = room.activityDone[role];
  const partnerDone = room.activityDone[partner];

  const remainingMs = useCountdown(room.timerEndsAt, clockOffset);
  const timerTotalMs = (room.timerSeconds ?? activity?.seconds ?? 10) * 1000;
  const timerProgress = room.timerEndsAt != null ? Math.max(0, Math.min(1, remainingMs / timerTotalMs)) : 0;
  const remainingSecs = Math.ceil(remainingMs / 1000);
  const timerExpired = room.timerEndsAt != null && remainingMs <= 0;
  const timerKey = room.timerStartedAt ?? room.timerEndsAt ?? null;

  const lastTickRef = useRef<number | null>(null);
  const timeUpRef = useRef<number | null>(
    room.timerEndsAt != null && room.timerEndsAt - (Date.now() + clockOffset) <= 0 ? timerKey : null
  );

  // Gentle ticks in the final three seconds and a little fanfare at zero.
  useEffect(() => {
    if (room.timerEndsAt == null) {
      lastTickRef.current = null;
      return;
    }
    if (remainingMs > 0) {
      if (remainingSecs <= 3 && remainingSecs !== lastTickRef.current) {
        lastTickRef.current = remainingSecs;
        audio.play('timerTick');
      }
      return;
    }
    if (timerKey != null && timeUpRef.current !== timerKey) {
      timeUpRef.current = timerKey;
      audio.play('timeUp');
    }
  }, [remainingMs, remainingSecs, room.timerEndsAt, timerKey]);

  async function run(action: LoveAction, payload?: Record<string, unknown>): Promise<ActionResult | null> {
    if (busy) return null;
    setBusy(action);
    const result = await act(action, payload);
    setBusy(null);
    if (!result.ok) {
      notify(result.message ?? 'That did not go through — please try again.', 'error');
      playSoundForError();
      return null;
    }
    return result;
  }

  const completedIcons = room.completedActivities
    .map((entry) => ({ nonce: entry.nonce, emoji: activityById(entry.id)?.emoji ?? '🎲' }))
    .slice(-10);

  return (
    <section className="lv-activities" aria-labelledby="lv-activities-title">
      <header className="lv-section-head">
        <span className="lv-eyebrow">
          <span className="lv-eyebrow-dot" aria-hidden="true" />
          Now for the fun part
        </span>
        <h2 id="lv-activities-title" className="lv-section-title">
          Funny Couple Challenges <span aria-hidden="true">🎲</span>
        </h2>
        <p className="lv-section-sub">
          Ten silly little dares for two. Do them together, tap together — no skipping the giggles.
        </p>

        <div className="lv-challenge-meter">
          <div className="lv-challenge-count">
            <Trophy size={15} aria-hidden="true" />
            <span>
              {completedCount > 10 ? `${completedCount} challenges completed` : `${completedCount} of 10 challenges completed`}
            </span>
          </div>
          <div className="lv-challenge-segs" role="img" aria-label={`${Math.min(completedCount, 10)} of 10 challenges completed`}>
            {Array.from({ length: 10 }, (_, i) => (
              <span key={i} className={cx('lv-challenge-seg', i < Math.min(completedCount, 10) && 'is-done')} />
            ))}
          </div>
          {completedIcons.length > 0 ? (
            <div className="lv-completed-emojis" aria-hidden="true">
              {completedIcons.map((entry) => (
                <span key={entry.nonce} className="lv-completed-emoji">
                  {entry.emoji}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </header>

      <AnimatePresence mode="wait" initial={false}>
        {!activity || !room.activity ? (
          <motion.div
            key="empty"
            className="lv-activity-empty lv-glass"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.35, ease: [0.22, 0.9, 0.3, 1] }}
          >
            <div className="lv-activity-empty-icon" aria-hidden="true">
              🎁
            </div>
            <h3>Your first challenge is hiding in the box</h3>
            <p>
              Ten funny challenges are shuffled just for you two — no repeats until you have tried them
              all. Draw the first one and let the silliness begin.
            </p>
            <button
              type="button"
              className="lv-btn lv-btn--primary lv-btn--lg"
              disabled={busy !== null}
              onClick={() => void run('next_activity')}
            >
              {busy === 'next_activity' ? <Spinner /> : <Sparkles size={17} aria-hidden="true" />}
              {busy === 'next_activity' ? 'Drawing a challenge…' : 'Start Our First Challenge 🎲'}
            </button>
          </motion.div>
        ) : (
          <motion.article
            key={room.activity.nonce}
            className="lv-activity-card lv-glass"
            initial={{ opacity: 0, y: 18, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.985 }}
            transition={{ duration: 0.35, ease: [0.22, 0.9, 0.3, 1] }}
          >
            <div className="lv-activity-top">
              <span className="lv-activity-chip">Challenge #{room.activityNumber}</span>
              <span className="lv-activity-count">
                <Sparkles size={13} aria-hidden="true" /> {completedCount} completed together
              </span>
            </div>

            <div className="lv-activity-body">
              <div className="lv-activity-emoji" aria-hidden="true">
                {activity.emoji}
              </div>
              <div className="lv-activity-copy">
                <h3 className="lv-activity-title">{activity.title}</h3>
                <p className="lv-activity-text">{activity.text}</p>
              </div>
            </div>

            {activity.seconds ? (
              <div className="lv-timer-row">
                {room.timerEndsAt == null ? (
                  <button
                    type="button"
                    className="lv-btn lv-btn--gold lv-btn--lg"
                    disabled={busy !== null}
                    onClick={() => void run('start_timer')}
                  >
                    {busy === 'start_timer' ? <Spinner /> : <Timer size={17} aria-hidden="true" />}
                    {busy === 'start_timer' ? 'Lighting the fuse…' : `Start the ${activity.seconds}-Second Timer ⏱️`}
                  </button>
                ) : (
                  <div
                    className={cx(
                      'lv-timer',
                      timerExpired && 'is-over',
                      !timerExpired && remainingSecs <= 3 && 'is-urgent'
                    )}
                    role="timer"
                    aria-label={
                      timerExpired ? 'The timer has finished' : `${remainingSecs} seconds remaining`
                    }
                  >
                    <div className="lv-timer-ring">
                      <svg viewBox="0 0 120 120" aria-hidden="true">
                        <circle
                          className="lv-timer-ring-track"
                          cx="60"
                          cy="60"
                          r={RING_RADIUS}
                          fill="none"
                          strokeWidth="9"
                        />
                        <circle
                          className="lv-timer-ring-value"
                          cx="60"
                          cy="60"
                          r={RING_RADIUS}
                          fill="none"
                          strokeWidth="9"
                          strokeLinecap="round"
                          strokeDasharray={RING_CIRCUMFERENCE}
                          strokeDashoffset={RING_CIRCUMFERENCE * (1 - timerProgress)}
                          transform="rotate(-90 60 60)"
                        />
                      </svg>
                      <div className="lv-timer-ring-label">
                        <span className="lv-timer-num">{timerExpired ? 0 : remainingSecs}</span>
                        <span className="lv-timer-unit">sec</span>
                      </div>
                    </div>
                    <div className="lv-timer-copy">
                      <strong>{timerExpired ? 'Time’s up — glorious! 🙌' : 'Dance like nobody is watching!'}</strong>
                      <span>
                        {timerExpired
                          ? `Hope you both caught your breath. That was a ${room.timerSeconds ?? activity.seconds} second masterpiece.`
                          : 'The countdown is synced for both of you. Go, go, go!'}
                      </span>
                      {timerExpired ? (
                        <button
                          type="button"
                          className="lv-btn lv-btn--ghost lv-btn--sm"
                          disabled={busy !== null}
                          onClick={() => void run('start_timer')}
                        >
                          <Clock3 size={14} aria-hidden="true" /> Run it again
                        </button>
                      ) : null}
                    </div>
                  </div>
                )}
              </div>
            ) : null}

            <div className="lv-activity-actions">
              {!currentCompleted ? (
                <>
                  <button
                    type="button"
                    className="lv-btn lv-btn--primary lv-btn--lg"
                    disabled={myDone || busy !== null}
                    onClick={() => void run('mark_activity_done')}
                  >
                    {busy === 'mark_activity_done' ? (
                      <Spinner />
                    ) : myDone ? (
                      <Check size={17} strokeWidth={3} aria-hidden="true" />
                    ) : (
                      <Heart size={17} aria-hidden="true" />
                    )}
                    {busy === 'mark_activity_done'
                      ? 'Saving your tap…'
                      : myDone
                        ? 'You Did It! ✓'
                        : 'We Did It! ❤️'}
                  </button>
                  <button
                    type="button"
                    className="lv-btn lv-btn--ghost lv-btn--lg"
                    disabled={busy !== null}
                    onClick={() => void run('next_activity')}
                  >
                    Next Funny Challenge 🎲
                  </button>
                </>
              ) : (
                <>
                  <div className="lv-done-stamp" role="status">
                    <CheckCircle2 size={20} aria-hidden="true" /> Challenge complete! 🥳
                  </div>
                  <button
                    type="button"
                    className="lv-btn lv-btn--primary lv-btn--lg"
                    disabled={busy !== null}
                    onClick={() => void run('next_activity')}
                  >
                    {busy === 'next_activity' ? <Spinner /> : null}
                    Next Funny Challenge 🎲
                  </button>
                </>
              )}
            </div>

            {!currentCompleted && myDone && !partnerDone ? (
              <p className="lv-waiting-line" role="status">
                <span className="lv-pulse-dot" aria-hidden="true" />
                Waiting for {partnerName} to tap “We Did It! ❤️” too…
              </p>
            ) : null}
            {!currentCompleted && !myDone && partnerDone ? (
              <p className="lv-waiting-line is-turn" role="status">
                <Heart size={14} aria-hidden="true" />
                {partnerName} did it! Your tap makes it official.
              </p>
            ) : null}
            {currentCompleted ? (
              <p className="lv-waiting-line is-done" role="status">
                <CheckCircle2 size={14} aria-hidden="true" />
                Saved to your memory lane — {completedCount} challenge{completedCount === 1 ? '' : 's'} completed
                together.
              </p>
            ) : null}
          </motion.article>
        )}
      </AnimatePresence>

      <div className="lv-finale-cta lv-glass">
        <div className="lv-finale-cta-copy">
          <h3>
            Ready for the grand finale? <Sparkles size={18} aria-hidden="true" />
          </h3>
          <p>
            {completedCount > 0
              ? 'You have laughed your way through at least one challenge — take a bow, lovebirds. Let’s wrap your anniversary story with one last flourish.'
              : 'Complete at least one funny challenge together to unlock your anniversary finale.'}
          </p>
        </div>
        <button
          type="button"
          className="lv-btn lv-btn--gold lv-btn--lg"
          disabled={completedCount === 0 || busy !== null}
          onClick={() => void run('go_finale')}
        >
          {busy === 'go_finale' ? <Spinner /> : <Sparkles size={17} aria-hidden="true" />}
          {busy === 'go_finale' ? 'Setting the stage…' : 'Unlock Our Finale ✨'}
        </button>
      </div>

      <p className="lv-activities-foot">
        {ACTIVITIES.length} challenges in the shuffle bag · {completedCount} completed ·{' '}
        {Math.max(0, ACTIVITIES.length - Math.min(completedCount, ACTIVITIES.length))} fresh ones still to come
      </p>
    </section>
  );
}
