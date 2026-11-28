import {
  CaptionButton,
  FullscreenButton,
  isTrackCaptionKind,
  MuteButton,
  PIPButton,
  PlayButton,
  SeekButton,
  Tooltip,
  useMediaState,
  type TooltipPlacement,
} from '@vidstack/react';
import {
  ClosedCaptionsIcon,
  ClosedCaptionsOnIcon,
  FullscreenExitIcon,
  FullscreenIcon,
  MuteIcon,
  PauseIcon,
  PictureInPictureExitIcon,
  PictureInPictureIcon,
  PlayIcon,
  SeekBackward10Icon,
  SeekForward10Icon,
  VolumeHighIcon,
  VolumeLowIcon,
} from '@vidstack/react/icons';

export interface MediaButtonProps {
  tooltipPlacement: TooltipPlacement;
}

/** Base dos botões da barra (sem largura — o botão de velocidade é mais largo) */
export const buttonBaseClass =
  'group relative inline-flex h-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-white/90 outline-none transition-colors hover:bg-white/15 hover:text-white data-[focus]:ring-2 data-[focus]:ring-purple-400/70 aria-hidden:hidden';

export const buttonClass = `${buttonBaseClass} w-9`;

export const tooltipClass =
  'animate-out fade-out slide-out-to-bottom-2 data-[visible]:animate-in data-[visible]:fade-in data-[visible]:slide-in-from-bottom-4 z-10 rounded-md bg-black/85 px-2 py-1 text-xs font-medium text-white shadow-lg parent-data-[open]:hidden';

function Hint({ label, shortcut }: { label: string; shortcut?: string }) {
  return (
    <>
      {label}
      {shortcut && <kbd className="ml-1.5 rounded bg-white/15 px-1 font-sans text-[10px] text-white/80">{shortcut}</kbd>}
    </>
  );
}

export function Play({ tooltipPlacement }: MediaButtonProps) {
  const isPaused = useMediaState('paused');
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <PlayButton className={`${buttonBaseClass} w-10 h-10`}>
          {isPaused ? <PlayIcon className="h-7 w-7" /> : <PauseIcon className="h-7 w-7" />}
        </PlayButton>
      </Tooltip.Trigger>
      <Tooltip.Content className={tooltipClass} placement={tooltipPlacement}>
        <Hint label={isPaused ? 'Reproduzir' : 'Pausar'} shortcut="espaço" />
      </Tooltip.Content>
    </Tooltip.Root>
  );
}

export function SeekBackward({ tooltipPlacement }: MediaButtonProps) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <SeekButton className={buttonClass} seconds={-10}>
          <SeekBackward10Icon className="h-6 w-6" />
        </SeekButton>
      </Tooltip.Trigger>
      <Tooltip.Content className={tooltipClass} placement={tooltipPlacement}>
        Voltar 10s
      </Tooltip.Content>
    </Tooltip.Root>
  );
}

export function SeekForward({ tooltipPlacement }: MediaButtonProps) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <SeekButton className={buttonClass} seconds={10}>
          <SeekForward10Icon className="h-6 w-6" />
        </SeekButton>
      </Tooltip.Trigger>
      <Tooltip.Content className={tooltipClass} placement={tooltipPlacement}>
        Avançar 10s
      </Tooltip.Content>
    </Tooltip.Root>
  );
}

export function Mute({ tooltipPlacement }: MediaButtonProps) {
  const volume = useMediaState('volume'),
    isMuted = useMediaState('muted');
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <MuteButton className={buttonClass}>
          {isMuted || volume == 0 ? (
            <MuteIcon className="h-6 w-6" />
          ) : volume < 0.5 ? (
            <VolumeLowIcon className="h-6 w-6" />
          ) : (
            <VolumeHighIcon className="h-6 w-6" />
          )}
        </MuteButton>
      </Tooltip.Trigger>
      <Tooltip.Content className={tooltipClass} placement={tooltipPlacement}>
        <Hint label={isMuted ? 'Ativar som' : 'Silenciar'} shortcut="M" />
      </Tooltip.Content>
    </Tooltip.Root>
  );
}

export function Caption({ tooltipPlacement }: MediaButtonProps) {
  const track = useMediaState('textTrack'),
    isOn = track && isTrackCaptionKind(track);
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <CaptionButton className={buttonClass}>
          {isOn ? (
            <ClosedCaptionsOnIcon className="h-6 w-6 text-purple-300" />
          ) : (
            <ClosedCaptionsIcon className="h-6 w-6" />
          )}
        </CaptionButton>
      </Tooltip.Trigger>
      <Tooltip.Content className={tooltipClass} placement={tooltipPlacement}>
        <Hint label={isOn ? 'Desativar legendas' : 'Ativar legendas'} shortcut="C" />
      </Tooltip.Content>
    </Tooltip.Root>
  );
}

export function PIP({ tooltipPlacement }: MediaButtonProps) {
  const isActive = useMediaState('pictureInPicture');
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <PIPButton className={buttonClass}>
          {isActive ? (
            <PictureInPictureExitIcon className="h-6 w-6" />
          ) : (
            <PictureInPictureIcon className="h-6 w-6" />
          )}
        </PIPButton>
      </Tooltip.Trigger>
      <Tooltip.Content className={tooltipClass} placement={tooltipPlacement}>
        <Hint label={isActive ? 'Sair do picture-in-picture' : 'Picture-in-picture'} shortcut="I" />
      </Tooltip.Content>
    </Tooltip.Root>
  );
}

export function Fullscreen({ tooltipPlacement }: MediaButtonProps) {
  const isActive = useMediaState('fullscreen');
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <FullscreenButton className={buttonClass}>
          {isActive ? (
            <FullscreenExitIcon className="h-6 w-6" />
          ) : (
            <FullscreenIcon className="h-6 w-6" />
          )}
        </FullscreenButton>
      </Tooltip.Trigger>
      <Tooltip.Content className={tooltipClass} placement={tooltipPlacement}>
        <Hint label={isActive ? 'Sair da tela cheia' : 'Tela cheia'} shortcut="F" />
      </Tooltip.Content>
    </Tooltip.Root>
  );
}
