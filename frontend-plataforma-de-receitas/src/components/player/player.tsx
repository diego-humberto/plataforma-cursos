import "@vidstack/react/player/styles/base.css";

import { useEffect, useRef, useState } from "react";

import {
  isHLSProvider,
  MediaPlayer,
  MediaProvider,
  Poster,
  Track,
  type MediaPlayerInstance,
  type MediaProviderAdapter,
} from "@vidstack/react";

import { VideoLayout } from "./components/layouts/video-layout";
import { completeLesson } from "@/services/videoPlayer";
import useApiUrl from "@/hooks/useApiUrl";

interface SubtitleTrack {
  src: string;
  label: string;
  language: string;
  default: boolean;
}

interface PlayerProps {
  src: string;
  title: string;
  lessonId: number;
  onTimeUpdate?: (currentTime: number) => void;
  onPlay?: () => void;
  onComplete?: () => void;
  onLessonCompleted?: () => void;
  timeElapsed: number;
  playerTimeRef?: React.RefObject<number>;
  onPlayerReady?: (player: MediaPlayerInstance) => void;
  subtitles?: SubtitleTrack[];
  onPipChange?: (isPip: boolean) => void;
  /** Lido pelo Vidstack quando o vídeo fica pronto (can-play) */
  autoPlay?: boolean;
}

export function Player({
  src,
  title,
  lessonId,
  onTimeUpdate,
  onPlay,
  onComplete,
  onLessonCompleted,
  timeElapsed,
  playerTimeRef,
  onPlayerReady,
  subtitles = [],
  onPipChange,
  autoPlay = true,
}: PlayerProps) {
  const lastElapsedTimeSavedRef = useRef(timeElapsed);
  const [isEndingTriggered, setIsEndingTriggered] = useState(false);

  const player = useRef<MediaPlayerInstance>(null);

  const { apiUrl } = useApiUrl();

  // Restaura a velocidade salva sempre que o src muda (troca de vídeo)
  // Usa eventos nativos do <video> que disparam de forma confiável em src changes
  useEffect(() => {
    const savedRate = parseFloat(localStorage.getItem("playbackRate") || "1");
    if (savedRate === 1) return;

    let cancelled = false;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const applyRate = () => {
      if (cancelled) return;
      if (player.current) {
        player.current.playbackRate = savedRate;
      }
    };

    // Escuta canplay nativo via ref do player (evita querySelector frágil)
    // Debounce para aplicar após o último canplay (vidstack dispara múltiplos)
    const handleCanPlay = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(applyRate, 200);
    };

    const playerEl = player.current;
    if (playerEl) {
      playerEl.addEventListener('can-play', handleCanPlay);
    }

    // Fallback caso eventos não disparem
    const fallback = setTimeout(applyRate, 1000);

    return () => {
      cancelled = true;
      if (debounceTimer) clearTimeout(debounceTimer);
      if (playerEl) playerEl.removeEventListener('can-play', handleCanPlay);
      clearTimeout(fallback);
    };
  }, [src]);

  const handlePlay = () => {
    if (onPlay) {
      onPlay();
    }
  };

  useEffect(() => {
    if (player.current) {
      return player.current.subscribe(({ currentTime }) => {
        if (playerTimeRef) {
          (playerTimeRef as React.MutableRefObject<number>).current = currentTime;
        }
        const currentSecondsElapsed = Math.floor(currentTime);
        const lastSavedSeconds = Math.floor(lastElapsedTimeSavedRef.current);
        if (
          onTimeUpdate &&
          currentSecondsElapsed % 5 === 0 &&
          currentTime > 5 &&
          currentSecondsElapsed !== lastSavedSeconds
        ) {
          onTimeUpdate(Math.floor(currentTime));
          lastElapsedTimeSavedRef.current = Math.floor(currentTime);
        }
      });
    }
  }, []);

  // Salvar tempo ao fechar aba/browser e ao trocar de aula
  useEffect(() => {
    const saveCurrentTime = () => {
      const currentTime = playerTimeRef
        ? (playerTimeRef as React.MutableRefObject<number>).current
        : 0;
      if (currentTime > 5 && Math.floor(currentTime) !== Math.floor(lastElapsedTimeSavedRef.current)) {
        const payload = JSON.stringify({ time_elapsed: Math.floor(currentTime), lessonId });
        navigator.sendBeacon(
          `${apiUrl}/api/update-lesson-progress`,
          new Blob([payload], { type: "application/json" })
        );
      }
    };
    window.addEventListener("beforeunload", saveCurrentTime);
    return () => {
      window.removeEventListener("beforeunload", saveCurrentTime);
      // Também salva ao trocar de aula (cleanup do effect)
      saveCurrentTime();
    };
  }, [lessonId, apiUrl]);

  useEffect(() => {
    if (player.current) {
      return player.current.subscribe(({ currentTime, duration }) => {
        let timeSub = duration - currentTime;
        if (timeSub <= 10 && !isEndingTriggered && currentTime > 10) {
          setIsEndingTriggered(true);
          completeLesson(apiUrl, lessonId).then(() => onLessonCompleted?.());
        } else if (timeSub > 10) {
          setIsEndingTriggered(false);
        }
      });
    }
  }, [isEndingTriggered, lessonId, apiUrl]);

  // Detectar PiP
  const onPipChangeRef = useRef(onPipChange);
  onPipChangeRef.current = onPipChange;
  useEffect(() => {
    if (!player.current) return;
    return player.current.subscribe(({ pictureInPicture }) => {
      onPipChangeRef.current?.(pictureInPicture);
    });
  }, []);

  function onProviderChange(
    provider: MediaProviderAdapter | null
    // nativeEvent: MediaProviderChangeEvent,
  ) {
    // We can configure provider's here.
    if (isHLSProvider(provider)) {
      provider.config = {};
    }
  }

  function onCanPlay() {
    if (player.current) {
      onPlayerReady?.(player.current);
    }
  }

  return (
    <>
      <MediaPlayer
        // Cursor some junto com os controles enquanto o vídeo toca
        className="w-full aspect-video text-white font-sans overflow-hidden rounded-md bg-slate-900 data-[focus]:ring-2 data-[focus]:ring-purple-500/50 [&[data-playing]:not([data-controls])]:cursor-none"
        title={title}
        src={src}
        crossorigin
        playsinline
        onProviderChange={onProviderChange}
        onCanPlay={onCanPlay}
        onEnded={() => onComplete?.()}
        ref={player}
        onPlay={handlePlay}
        currentTime={timeElapsed}
        autoPlay={autoPlay}
      >
        <MediaProvider>
          {subtitles.map((sub, i) => (
            <Track
              key={`${sub.language}-${i}`}
              src={sub.src}
              kind="subtitles"
              label={sub.label}
              language={sub.language}
              default={sub.default}
            />
          ))}
          <Poster
            className="absolute inset-0 block h-full w-full rounded-md opacity-0 transition-opacity data-[visible]:opacity-100 object-cover"
            src=""
            alt=""
          />
        </MediaProvider>

        <VideoLayout thumbnails="" title={title} />
      </MediaPlayer>
      <SpaceKeyFallback playerRef={player} />
    </>
  );
}

// Elementos que já têm comportamento próprio para o espaço (digitar, clicar,
// marcar...) — nesses o espaço continua sendo deles.
const SPACE_OWNERS =
  'input, textarea, select, button, a[href], summary, [contenteditable]:not([contenteditable="false"]), ' +
  '[role="button"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"], [role="option"], ' +
  '[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="combobox"], ' +
  '[role="textbox"], [role="slider"], [role="spinbutton"], [role="treeitem"]';

// O Vidstack só escuta o teclado com o foco DENTRO do player. Com o foco fora
// (ex.: depois de clicar numa área vazia da página) o espaço caía no navegador,
// que rolava a página para baixo. Aqui o espaço pausa/retoma sem rolar.
function SpaceKeyFallback({ playerRef }: { playerRef: React.RefObject<MediaPlayerInstance> }) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== " " || e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const instance = playerRef.current;
      if (!instance) return;
      const target = e.target instanceof Element ? e.target : null;
      // Foco dentro do player: o próprio Vidstack trata
      if (target && instance.el?.contains(target)) return;
      if (target?.closest(SPACE_OWNERS)) return;
      e.preventDefault();
      if (e.repeat) return; // segurar o espaço não fica alternando
      if (instance.paused) instance.play(e).catch(() => {});
      else instance.pause(e).catch(() => {});
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [playerRef]);

  return null;
}
