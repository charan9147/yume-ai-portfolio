import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Heart, X } from 'lucide-react';
import { activityById, tierForScore } from '../../shared/love-data.js';
import { audio } from './audio';
import type { PublicState } from './types';
import { Modal } from './ui';
import { cx, formatDate, formatTime } from './utils';

interface Slide {
  key: string;
  kicker: string;
  title: string;
  emoji: string;
  body: string;
  big?: string;
  hearts?: boolean[];
  list?: Array<{ emoji: string; title: string }>;
}

const slideVariants = {
  enter: (direction: number) => ({ opacity: 0, x: direction * 44 }),
  center: { opacity: 1, x: 0 },
  exit: (direction: number) => ({ opacity: 0, x: direction * -44 }),
};

export default function MemoryLane({
  open,
  onClose,
  room,
}: {
  open: boolean;
  onClose: () => void;
  room: PublicState;
}) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);

  const slides = useMemo<Slide[]>(() => {
    const p1 = room.names.p1;
    const p2 = room.names.p2 ?? 'Your partner';
    const score = room.result?.score ?? 0;
    const tier = tierForScore(score);
    const matched = room.result?.matchedCount ?? 0;
    const hearts = room.result?.matches.map((item) => item.match) ?? [];
    const completed = room.completedActivities
      .map((entry) => {
        const def = activityById(entry.id);
        return { emoji: def?.emoji ?? '🎲', title: def?.title ?? 'A funny challenge' };
      })
      .slice(0, 5);
    const extraCompleted =
      room.completedActivities.length > completed.length
        ? [{ emoji: '✨', title: `…and ${room.completedActivities.length - completed.length} more silly moments` }]
        : [];

    return [
      {
        key: 'begin',
        kicker: 'Chapter One',
        emoji: '💌',
        title: 'Where it all began',
        body: `On ${formatDate(room.createdAt)}, ${p1} opened a little private room called ${room.code}. Before long, ${p2} stepped in — and the two of you had a story to tell.`,
      },
      {
        key: 'answers',
        kicker: 'Chapter Two',
        emoji: '💞',
        title: 'Ten little questions',
        big: `${score}%`,
        hearts,
        body: `You matched on ${matched} of 10 answers — ${tier.title}. ${
          score >= 60
            ? 'Sixty percent or more meant the anniversary surprise was officially unlocked.'
            : 'Not every answer needs to match when the laughter is this good.'
        }`,
      },
      {
        key: 'reveal',
        kicker: 'Chapter Three',
        emoji: '❤️',
        title: 'The joint reveal',
        body: `Neither of you could peek. ${
          room.revealedAt ? `On ${formatDate(room.revealedAt)} at ${formatTime(room.revealedAt)}, ` : ''
        }you both pressed the heart — and your score floated in at the very same moment.`,
      },
      {
        key: 'cake',
        kicker: 'Chapter Four',
        emoji: '🎂',
        title: 'A cake for two',
        body: room.cakeCutAt
          ? `Two hands on one knife, one sweet slice of forever. On ${formatDate(room.cakeCutAt)} at ${formatTime(room.cakeCutAt)}, the candles went out and the confetti flew.`
          : 'The candles are still waiting for two hands on one knife — but the cake is ready whenever you are.',
      },
      {
        key: 'challenges',
        kicker: 'Chapter Five',
        emoji: '🎲',
        title: 'Silly, happy, ours',
        list: completed.length ? [...completed, ...extraCompleted] : undefined,
        body: completed.length
          ? `You laughed your way through ${room.completedActivities.length} funny challenge${room.completedActivities.length === 1 ? '' : 's'} together:`
          : 'The challenge box is still waiting to be opened — more giggles ahead!',
      },
      {
        key: 'forever',
        kicker: 'Chapter Six',
        emoji: '✨',
        title: 'Forever looks good on us',
        big: '2 Years',
        body: `Two years down, a lifetime of chapters still to write. Happy 2nd Anniversary, ${p1} & ${p2}. Here is to more laughter, adventures, silly fights and endless happiness together. ❤️`,
      },
    ];
  }, [room]);

  useEffect(() => {
    if (!open) return;
    setIndex(0);
    setDirection(1);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        setDirection(1);
        setIndex((current) => Math.min(slides.length - 1, current + 1));
        audio.play('next');
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setDirection(-1);
        setIndex((current) => Math.max(0, current - 1));
        audio.play('back');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, slides.length]);

  function jump(nextIndex: number) {
    if (nextIndex === index) return;
    setDirection(nextIndex > index ? 1 : -1);
    setIndex(nextIndex);
    audio.play(nextIndex > index ? 'next' : 'back');
  }

  function stepNext() {
    if (index >= slides.length - 1) {
      audio.play('tap');
      onClose();
      return;
    }
    setDirection(1);
    setIndex(index + 1);
    audio.play('next');
  }

  function stepPrev() {
    if (index <= 0) return;
    setDirection(-1);
    setIndex(index - 1);
    audio.play('back');
  }

  const slide = slides[Math.min(index, slides.length - 1)];
  const p1 = room.names.p1;
  const p2 = room.names.p2 ?? 'your love';

  return (
    <Modal
      open={open}
      onClose={onClose}
      label="Our Memory Lane"
      className="lv-memory-modal"
      scrimClassName="lv-memory-scrim"
    >
      <div className="lv-memory">
        <header className="lv-memory-head">
          <div>
            <span className="lv-memory-eyebrow">Our Memory Lane</span>
            <p className="lv-memory-sub">
              {p1} &amp; {p2} · {formatDate(room.createdAt)}
            </p>
          </div>
          <button type="button" className="lv-icon-btn lv-memory-close" onClick={onClose} aria-label="Close Memory Lane">
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="lv-memory-stage">
          <AnimatePresence mode="wait" custom={direction} initial={false}>
            <motion.div
              key={slide.key}
              className="lv-memory-slide"
              custom={direction}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.32, ease: [0.22, 0.9, 0.3, 1] }}
            >
              <div className="lv-memory-emoji" aria-hidden="true">
                {slide.emoji}
              </div>
              <span className="lv-memory-kicker">{slide.kicker}</span>
              <h2 className="lv-memory-title">{slide.title}</h2>
              {slide.big ? <div className="lv-memory-big">{slide.big}</div> : null}
              {slide.hearts && slide.hearts.length > 0 ? (
                <div
                  className="lv-memory-hearts"
                  aria-label={`${room.result?.matchedCount ?? 0} of 10 answers matched`}
                >
                  {slide.hearts.map((isMatch, i) => (
                    <Heart
                      key={i}
                      size={21}
                      className={cx('lv-memory-heart', isMatch && 'is-match')}
                      fill={isMatch ? 'currentColor' : 'none'}
                      aria-hidden="true"
                    />
                  ))}
                </div>
              ) : null}
              {slide.list && slide.list.length > 0 ? (
                <ul className="lv-memory-list">
                  {slide.list.map((item, i) => (
                    <li key={`${item.title}-${i}`}>
                      <span aria-hidden="true">{item.emoji}</span>
                      {item.title}
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="lv-memory-body">{slide.body}</p>
            </motion.div>
          </AnimatePresence>
        </div>

        <footer className="lv-memory-foot">
          <button
            type="button"
            className="lv-btn lv-btn--ghost lv-btn--sm"
            disabled={index === 0}
            onClick={stepPrev}
          >
            <ArrowLeft size={15} aria-hidden="true" /> Back
          </button>

          <div className="lv-memory-dots" role="tablist" aria-label="Memory chapters">
            {slides.map((item, i) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={i === index}
                aria-label={`Chapter ${i + 1}: ${item.title}`}
                className={cx('lv-memory-dot', i === index && 'is-active')}
                onClick={() => jump(i)}
              />
            ))}
          </div>

          {index < slides.length - 1 ? (
            <button type="button" className="lv-btn lv-btn--primary lv-btn--sm" onClick={stepNext}>
              Next <ArrowRight size={15} aria-hidden="true" />
            </button>
          ) : (
            <button type="button" className="lv-btn lv-btn--primary lv-btn--sm" onClick={stepNext}>
              Keep Smiling <span aria-hidden="true">❤️</span>
            </button>
          )}
        </footer>
      </div>
    </Modal>
  );
}
