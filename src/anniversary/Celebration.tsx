import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Heart, Sparkles } from 'lucide-react';
import { tierForScore } from '../../shared/love-data.js';
import Activities from './Activities';
import { audio } from './audio';
import Cake3D from './Cake3D';
import type { ActionResult, LoveAction, PublicState, Role } from './types';
import { Avatar, GoldCrown, Ornament, Spinner, useUi } from './ui';
import { cx, formatDate, partnerOf, useRoomEvent } from './utils';

interface CelebrationProps {
  room: PublicState;
  role: Role;
  act: (action: LoveAction, payload?: Record<string, unknown>) => Promise<ActionResult>;
  clockOffset: number;
}

const ROLES: Role[] = ['p1', 'p2'];

export default function Celebration({ room, role, act, clockOffset }: CelebrationProps) {
  const { notify } = useUi();
  const partner = partnerOf(role);
  const myName = room.names[role];
  const partnerName = room.names[partner] ?? 'Your partner';
  const score = room.result?.score ?? 0;
  const tier = tierForScore(score);
  const isSoulmate = room.result?.tier === 'soulmate' || score === 100;

  const [cutAnim, setCutAnim] = useState(false);
  const [busyCut, setBusyCut] = useState(false);
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => clearTimers, []);

  // Reset the one-shot cut animation when the room prepares for another
  // celebration (the cake grows back whole again).
  useEffect(() => {
    if (!room.cakeCut) setCutAnim(false);
  }, [room.cakeCut]);

  useRoomEvent(room.lastEvent, (kind) => {
    if (kind !== 'cake_cut') return;
    // The cake has just been cut by the second partner: knife, candles, confetti!
    setCutAnim(true);
    clearTimers();
    timersRef.current.push(window.setTimeout(() => audio.play('knife'), 60));
    timersRef.current.push(window.setTimeout(() => audio.play('blow'), 660));
    timersRef.current.push(window.setTimeout(() => audio.play('confetti'), 1040));
    timersRef.current.push(window.setTimeout(() => audio.play('celebrate'), 1160));
    timersRef.current.push(window.setTimeout(() => setCutAnim(false), 2700));
  });

  const myCut = room.cakeCuts[role];
  const partnerCut = room.cakeCuts[partner];

  async function cutCake() {
    if (busyCut || myCut || room.phase !== 'celebration') return;
    setBusyCut(true);
    audio.play('cakeReady');
    const result = await act('cut_cake');
    setBusyCut(false);
    if (!result.ok) {
      notify(result.message ?? 'Could not register your cut just now. Please try again.', 'error');
      audio.play('error');
    }
  }

  return (
    <section className="lv-celebration">
      <motion.header
        className="lv-celebrate-head"
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, ease: [0.22, 0.9, 0.3, 1] }}
      >
        <span className="lv-eyebrow">
          <span className="lv-eyebrow-dot" aria-hidden="true" />
          Anniversary surprise unlocked
        </span>
        <h1 className="lv-celebrate-title">
          OMG! You Two Are Made for Each Other!{' '}
          <span className="lv-celebrate-emoji" aria-hidden="true">
            🎉
          </span>
        </h1>
        <p className="lv-lead lv-lead--center lv-celebrate-lead">
          {myName} &amp; {partnerName} matched <strong>{score}%</strong> — the fireworks are lit, the cake
          is on its pedestal, and tonight is yours.
        </p>
      </motion.header>

      <motion.div
        className="lv-cake-card lv-glass"
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.6, delay: 0.08, ease: [0.22, 0.9, 0.3, 1] }}
      >
        <div className="lv-cake-card-top">
          <span className="lv-card-kicker">A cake for two hearts</span>
          {isSoulmate ? (
            <span className="lv-crown-ribbon">
              <GoldCrown size={24} /> Soulmate edition
            </span>
          ) : (
            <span className="lv-tier-pill">
              {tier.emoji} {tier.badge}
            </span>
          )}
        </div>

        <Cake3D cut={room.cakeCut} animate={cutAnim} crown={isSoulmate} />

        {!room.cakeCut ? (
          <div className="lv-cut-zone">
            <p className="lv-cut-hint">
              <Sparkles size={15} aria-hidden="true" />
              One cake, two knife hands — it only cuts when <b>both</b> of you press your button.
            </p>

            <div className="lv-cut-partners">
              {ROLES.map((slot) => {
                const isMe = slot === role;
                const name = room.names[slot] ?? (slot === 'p1' ? 'Partner 1' : 'Partner 2');
                const done = room.cakeCuts[slot];
                const online = room.online[slot];
                return (
                  <div
                    key={slot}
                    className={cx('lv-cut-card', isMe && 'is-me', done && 'is-done')}
                    data-role={slot}
                  >
                    <div className="lv-cut-who">
                      <Avatar name={name} tone={isMe ? 'rose' : 'gold'} size="md" online={online} />
                      <div className="lv-cut-name">
                        <strong>
                          {name} {isMe ? <em>· You</em> : null}
                        </strong>
                        <span>
                          {done
                            ? 'Knife in — half cut!'
                            : isMe
                              ? 'Your turn with the knife'
                              : online
                                ? 'Waiting for their cut…'
                                : 'Offline — waiting for them'}
                        </span>
                      </div>
                    </div>

                    {isMe ? (
                      <button
                        type="button"
                        className="lv-btn lv-btn--primary lv-btn--lg lv-cut-btn"
                        disabled={done || busyCut}
                        aria-busy={busyCut}
                        onClick={() => void cutCake()}
                      >
                        {busyCut ? (
                          <Spinner />
                        ) : done ? (
                          <Check size={17} strokeWidth={3} aria-hidden="true" />
                        ) : null}
                        {busyCut ? 'Handing you the knife…' : done ? 'Cake Cut ✓' : 'Cut the Cake 🎂'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="lv-btn lv-btn--ghost lv-btn--lg lv-cut-btn"
                        disabled
                        aria-label={`${name}'s cake button — only ${name} can press it`}
                      >
                        {done ? 'Cut ✓' : 'Cut the Cake 🎂'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {myCut && !partnerCut ? (
              <p className="lv-waiting-line" role="status">
                <span className="lv-pulse-dot" aria-hidden="true" />
                Waiting for your partner to join the celebration...
              </p>
            ) : null}
            {partnerCut && !myCut ? (
              <p className="lv-waiting-line is-turn" role="status">
                <Heart size={14} aria-hidden="true" />
                {partnerName} has cut their half — now it is your turn!
              </p>
            ) : null}
          </div>
        ) : (
          <motion.div
            className="lv-cut-done"
            role="status"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.15 }}
          >
            <Ornament />
            <p className="lv-cut-message">Two hearts, one beautiful journey! Happy 2nd Anniversary! ❤️</p>
            <p className="lv-cut-sub">
              {myName} &amp; {partnerName} cut the cake together
              {room.cakeCutAt ? ` · ${formatDate(room.cakeCutAt)}` : ''}
            </p>
          </motion.div>
        )}
      </motion.div>

      {room.phase === 'celebrated' ? (
        <Activities room={room} role={role} act={act} clockOffset={clockOffset} />
      ) : (
        <p className="lv-celebrate-foot">
          <Sparkles size={14} aria-hidden="true" />
          Cut the cake together to unlock ten funny couple challenges and your grand finale.
        </p>
      )}
    </section>
  );
}
