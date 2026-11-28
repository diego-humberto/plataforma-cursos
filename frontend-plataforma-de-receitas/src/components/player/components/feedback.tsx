import { useMediaState } from '@vidstack/react';
import { PauseIcon, PlayIcon } from '@vidstack/react/icons';
import { useEffect, useRef, useState } from 'react';

/**
 * Centro do vídeo: ícone rápido de play/pause ao alternar (como no YouTube)
 * e indicador de carregamento enquanto o vídeo espera dados.
 */
export function PlaybackFeedback() {
  const paused = useMediaState('paused');
  const started = useMediaState('started');
  const waiting = useMediaState('waiting');
  const [flash, setFlash] = useState<{ key: number; paused: boolean } | null>(null);
  const prevPaused = useRef(paused);
  const prevStarted = useRef(started);

  useEffect(() => {
    const wasStarted = prevStarted.current;
    prevStarted.current = started;
    if (prevPaused.current === paused) return;
    prevPaused.current = paused;
    // Primeiro play da aula (autoplay / "Continuar") não pisca
    if (wasStarted) setFlash({ key: Date.now(), paused });
  }, [paused, started]);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 650);
    return () => clearTimeout(t);
  }, [flash]);

  return (
    <div className="pointer-events-none absolute inset-0 z-[5] flex items-center justify-center">
      {flash ? (
        <div
          key={flash.key}
          className="flex h-16 w-16 items-center justify-center rounded-full bg-black/55 text-white animate-out fade-out zoom-out-150 duration-700 fill-mode-forwards"
        >
          {flash.paused ? <PauseIcon className="h-8 w-8" /> : <PlayIcon className="h-8 w-8 translate-x-0.5" />}
        </div>
      ) : waiting && !paused ? (
        <div className="h-12 w-12 animate-spin rounded-full border-[3px] border-white/25 border-t-white" />
      ) : null}
    </div>
  );
}
