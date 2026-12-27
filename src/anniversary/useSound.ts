import { useCallback, useEffect, useState } from 'react';
import { audio } from './audio';

/** Mute state + one-time gesture unlock for the Web Audio context. */
export function useSound() {
  const [muted, setMuted] = useState<boolean>(() => audio.isMuted());

  useEffect(() => {
    const unlock = () => audio.unlock();
    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true });
    window.addEventListener('touchstart', unlock, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock, { capture: true });
      window.removeEventListener('keydown', unlock, { capture: true });
      window.removeEventListener('touchstart', unlock, { capture: true });
    };
  }, []);

  const toggle = useCallback(() => {
    const nextMuted = audio.toggle();
    setMuted(nextMuted);
    if (!nextMuted) audio.play('select');
  }, []);

  return { muted, toggle };
}
