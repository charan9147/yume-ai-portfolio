import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Copy, Heart, Link2, Lock, Send } from 'lucide-react';
import { audio } from './audio';
import type { ActionResult, LoveAction, PublicState, Role } from './types';
import { Avatar, Spinner, useUi } from './ui';
import { buildInviteUrl, copyText, cx, partnerOf } from './utils';

interface LobbyProps {
  room: PublicState;
  role: Role;
  act: (action: LoveAction, payload?: Record<string, unknown>) => Promise<ActionResult>;
  onLeave: () => void;
}

export default function Lobby({ room, role, act, onLeave }: LobbyProps) {
  const { notify } = useUi();
  const partner = partnerOf(role);
  const partnerName = room.names[partner];
  const hasPartner = room.names.p2 !== null;
  const iAmHost = role === 'p1';
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const copyTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (copyTimer.current != null) window.clearTimeout(copyTimer.current);
    },
    []
  );

  const inviteUrl = buildInviteUrl(room.code);
  const shareText = `I have a little anniversary surprise for you 💌 Join my private room ${room.code} on our quiz: ${inviteUrl}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  async function handleCopy(kind: 'code' | 'link') {
    const ok = await copyText(kind === 'code' ? room.code : inviteUrl);
    if (!ok) {
      notify('Could not copy automatically — select the code or link and copy it by hand.', 'error');
      return;
    }
    audio.play('tap');
    setCopied(kind);
    if (copyTimer.current != null) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(null), 1800);
    notify(kind === 'code' ? 'Room code copied 💌' : 'Invite link copied 💌', 'success');
  }

  async function startQuiz() {
    if (busy) return;
    setBusy(true);
    const result = await act('start_quiz');
    setBusy(false);
    if (!result.ok) {
      notify(result.message ?? 'Could not start the quiz just now. Please try again.', 'error');
      audio.play('error');
    }
  }

  return (
    <motion.section
      className="lv-lobby"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 0.9, 0.3, 1] }}
    >
      <header className="lv-page-head">
        <span className="lv-eyebrow">
          <span className="lv-eyebrow-dot" aria-hidden="true" />
          {hasPartner ? 'Two of two hearts are here' : 'Your private lounge'}
        </span>
        <p className="lv-script lv-page-script">{hasPartner ? 'You both made it' : `Welcome, ${room.names[role]}`}</p>
        <h1 className="lv-page-title">
          {hasPartner ? 'Your room is complete. Shall we begin?' : 'Your room is ready. Now invite your partner.'}
        </h1>
        <p className="lv-lead lv-lead--center">
          {hasPartner
            ? 'Take a breath, share a wink, and get ready to find out how well you two really know each other.'
            : 'Send this private code to your favourite person. The quiz unlocks the moment they join you here.'}
        </p>
      </header>

      <div className="lv-lobby-grid">
        <div className="lv-room-card lv-glass">
          <span className="lv-card-kicker">Your private room code</span>
          <div className="lv-code-tiles" role="group" aria-label={`Room code ${room.code}`}>
            {room.code.split('').map((character, index) => (
              <span key={`${character}-${index}`} className="lv-code-tile" aria-hidden="true">
                {character}
              </span>
            ))}
          </div>

          <div className="lv-share-actions">
            <button type="button" className="lv-btn lv-btn--ghost lv-btn--sm" onClick={() => void handleCopy('code')}>
              {copied === 'code' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
              {copied === 'code' ? 'Copied!' : 'Copy code'}
            </button>
            <button type="button" className="lv-btn lv-btn--ghost lv-btn--sm" onClick={() => void handleCopy('link')}>
              {copied === 'link' ? <Check size={15} aria-hidden="true" /> : <Link2 size={15} aria-hidden="true" />}
              {copied === 'link' ? 'Copied!' : 'Copy invite link'}
            </button>
            <a
              className="lv-btn lv-btn--gold lv-btn--sm"
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => audio.play('tap')}
            >
              <Send size={15} aria-hidden="true" />
              Share on WhatsApp
            </a>
          </div>

          <div className="lv-invite-link">
            <span className="lv-invite-link-label">Invite link</span>
            <code className="lv-invite-link-url">{inviteUrl}</code>
          </div>

          <p className="lv-room-note">
            <Lock size={13} aria-hidden="true" />
            Only the two of you can enter with this code. Keep it between us.
          </p>
        </div>

        <div className="lv-partners-card lv-glass">
          <span className="lv-card-kicker">At the table</span>

          <div className="lv-partner-slots">
            <div className="lv-slot lv-slot--me">
              <Avatar name={room.names[role] ?? 'You'} tone="rose" size="lg" online />
              <div className="lv-slot-copy">
                <strong>{room.names[role]}</strong>
                <span>
                  You · {role === 'p1' ? 'Host' : 'Partner 2'}
                </span>
                <span className="lv-slot-status is-online">Online</span>
              </div>
            </div>

            <span className="lv-slot-bridge" aria-hidden="true">
              <Heart size={15} />
            </span>

            {hasPartner && partnerName ? (
              <div className="lv-slot lv-slot--partner">
                <Avatar name={partnerName} tone="gold" size="lg" online={room.online[partner]} />
                <div className="lv-slot-copy">
                  <strong>{partnerName}</strong>
                  <span>{partner === 'p1' ? 'Host' : 'Partner 2'}</span>
                  <span className={cx('lv-slot-status', room.online[partner] ? 'is-online' : 'is-offline')}>
                    {room.online[partner] ? 'Online' : 'Reconnecting…'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="lv-slot lv-slot--empty">
                <span className="lv-empty-avatar" aria-hidden="true">
                  <span className="lv-empty-avatar-pulse" />
                  <Heart size={20} />
                </span>
                <div className="lv-slot-copy">
                  <strong>Your partner</strong>
                  <span>Waiting to join…</span>
                </div>
              </div>
            )}
          </div>

          <div className="lv-lobby-action">
            {iAmHost && hasPartner ? (
              <>
                <button
                  type="button"
                  className="lv-btn lv-btn--primary lv-btn--xl lv-btn--block"
                  disabled={busy}
                  aria-busy={busy}
                  onClick={() => void startQuiz()}
                >
                  {busy ? <Spinner /> : null}
                  {busy ? (
                    'Starting your quiz…'
                  ) : (
                    <>
                      Start Our Quiz <span aria-hidden="true">❤️</span>
                    </>
                  )}
                </button>
                <p className="lv-action-note">
                  You are Partner 1, so the first move is yours. {partnerName} will see the quiz appear instantly.
                </p>
              </>
            ) : null}

            {iAmHost && !hasPartner ? (
              <>
                <button type="button" className="lv-btn lv-btn--primary lv-btn--xl lv-btn--block" disabled>
                  Start Our Quiz <span aria-hidden="true">❤️</span>
                </button>
                <p className="lv-action-note lv-waiting-note" role="status">
                  <span className="lv-pulse-dot" aria-hidden="true" />
                  Waiting for your partner to join with the code. The quiz unlocks the moment they walk in.
                </p>
              </>
            ) : null}

            {!iAmHost ? (
              <>
                <div className="lv-guest-wait" role="status">
                  <div className="lv-beating-heart" aria-hidden="true">
                    <Heart size={22} />
                  </div>
                  <div>
                    <strong>{room.names.p1} is about to start the quiz…</strong>
                    <p>It will appear here the instant they press start. Get your game face on!</p>
                  </div>
                </div>
                <p className="lv-action-note">
                  You are Partner 2. Your partner is the host and holds the big start button.
                </p>
              </>
            ) : null}
          </div>
        </div>
      </div>

      <div className="lv-lobby-foot">
        <button type="button" className="lv-btn lv-btn--quiet lv-btn--sm" onClick={onLeave}>
          Leave room
        </button>
      </div>
    </motion.section>
  );
}
