import { useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Heart } from 'lucide-react';
import { audio } from './audio';
import type { ActionResult, LoveAction, PublicState, Role } from './types';
import { Avatar, useUi } from './ui';
import { cx, partnerOf } from './utils';

interface RevealGateProps {
  room: PublicState;
  role: Role;
  act: (action: LoveAction, payload?: Record<string, unknown>) => Promise<ActionResult>;
}

export default function RevealGate({ room, role, act }: RevealGateProps) {
  const { notify } = useUi();
  const partner = partnerOf(role);
  const myName = room.names[role] ?? 'You';
  const partnerName = room.names[partner] ?? 'Your partner';
  const myClicked = room.revealClicks[role];
  const partnerClicked = room.revealClicks[partner];
  const [busy, setBusy] = useState(false);

  async function handleReveal() {
    if (myClicked || busy) return;
    setBusy(true);
    audio.play('revealClick');
    const result = await act('reveal_click');
    setBusy(false);
    if (!result.ok) {
      notify(result.message ?? 'Could not register your press just now. Please try again.', 'error');
      audio.play('error');
    }
  }

  return (
    <motion.section
      className="lv-reveal-page"
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 0.9, 0.3, 1] }}
    >
      <div className="lv-reveal-card lv-glass">
        <span className="lv-eyebrow">
          <span className="lv-eyebrow-dot" aria-hidden="true" />
          Both answer sheets are sealed
        </span>
        <h1 className="lv-page-title lv-reveal-title">
          {myClicked ? (
            <>
              Your heart is in, <span className="lv-script lv-inline-script">{myName}</span>
            </>
          ) : (
            <>Ready to see how well you two match?</>
          )}
        </h1>
        <p className="lv-lead lv-lead--center lv-reveal-lead">
          {myClicked
            ? `Almost there! The score only appears once both hearts have pressed — keep an eye on ${partnerName}.`
            : 'Ten questions are locked away. Press the heart together: the score only appears once you BOTH tap.'}
        </p>

        <div className="lv-reveal-pair" aria-label="Reveal status for each partner">
          <div className={cx('lv-reveal-chip', 'is-me', myClicked && 'is-ready')}>
            <Avatar name={myName} tone="rose" size="md" />
            <div className="lv-reveal-chip-copy">
              <strong>{myName}</strong>
              <span>{myClicked ? 'Heart pressed' : 'You · not yet'}</span>
            </div>
            <span className="lv-reveal-mark" aria-hidden="true">
              {myClicked ? <Check size={15} strokeWidth={3} /> : <Heart size={15} />}
            </span>
          </div>

          <span className="lv-reveal-bridge" aria-hidden="true">
            <Heart size={14} />
          </span>

          <div className={cx('lv-reveal-chip', 'is-partner', partnerClicked && 'is-ready')}>
            <Avatar name={partnerName} tone="gold" size="md" />
            <div className="lv-reveal-chip-copy">
              <strong>{partnerName}</strong>
              <span>{partnerClicked ? 'Heart pressed' : 'Not yet'}</span>
            </div>
            <span className="lv-reveal-mark" aria-hidden="true">
              {partnerClicked ? <Check size={15} strokeWidth={3} /> : <Heart size={15} />}
            </span>
          </div>
        </div>

        {myClicked && !partnerClicked ? (
          <div className="lv-reveal-waiting" role="status">
            <div className="lv-heart-orbit is-waiting" aria-hidden="true">
              <span className="lv-heart-orbit-ring" />
              <span className="lv-heart-orbit-ring lv-heart-orbit-ring--delay" />
              <Heart size={40} strokeWidth={1.6} />
            </div>
            <p className="lv-reveal-wait-text">
              <strong>Waiting for {partnerName} to press the heart…</strong>
            </p>
            <p className="lv-reveal-wait-sub">
              The score will float in the second {partnerName} taps. Keep those fingers crossed!
            </p>
            <span className="lv-pulse-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </div>
        ) : (
          <div className="lv-reveal-action">
            <button
              type="button"
              className={cx('lv-reveal-btn', partnerClicked && 'is-partner-ready')}
              disabled={busy || myClicked}
              onClick={() => void handleReveal()}
            >
              <span className="lv-reveal-heart" aria-hidden="true">
                <span className="lv-reveal-ring lv-reveal-ring--one" />
                <span className="lv-reveal-ring lv-reveal-ring--two" />
                <Heart size={46} strokeWidth={1.5} />
              </span>
              <span className="lv-reveal-btn-label">
                {busy ? 'Opening your hearts…' : 'Reveal Our Love Score ❤️'}
              </span>
              <span className="lv-reveal-btn-sub">
                {partnerClicked
                  ? `${partnerName} already pressed — your tap reveals the score!`
                  : 'Both taps needed · make it count'}
              </span>
            </button>
            {partnerClicked ? (
              <p className="lv-waiting-line is-turn" role="status">
                <Heart size={14} aria-hidden="true" /> {partnerName} is ready and waiting for you!
              </p>
            ) : (
              <p className="lv-reveal-note">No peeking — not even a tiny peek.</p>
            )}
          </div>
        )}
      </div>
    </motion.section>
  );
}
