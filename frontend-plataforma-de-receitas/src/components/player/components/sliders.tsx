import { TimeSlider, VolumeSlider } from '@vidstack/react';

export function Volume() {
  return (
    <VolumeSlider.Root className="volume-slider group relative mx-1 inline-flex h-9 w-full cursor-pointer touch-none select-none items-center outline-none aria-hidden:hidden">
      <VolumeSlider.Track className="relative z-0 h-1 w-full rounded-full bg-white/25 group-data-[focus]:ring-2 group-data-[focus]:ring-purple-400/70">
        <VolumeSlider.TrackFill className="absolute h-full w-[var(--slider-fill)] rounded-full bg-white will-change-[width]" />
      </VolumeSlider.Track>

      <VolumeSlider.Preview
        className="pointer-events-none flex flex-col items-center opacity-0 transition-opacity duration-200 data-[visible]:opacity-100"
        noClamp
      >
        <VolumeSlider.Value className="rounded-md bg-black/85 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white" />
      </VolumeSlider.Preview>
      <VolumeSlider.Thumb className="absolute left-[var(--slider-fill)] top-1/2 z-20 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow will-change-[left]" />
    </VolumeSlider.Root>
  );
}

export interface TimeSliderProps {
  thumbnails?: string;
}

export function Time({ thumbnails }: TimeSliderProps) {
  return (
    <TimeSlider.Root className="time-slider group relative inline-flex h-5 w-full cursor-pointer touch-none select-none items-center outline-none">
      <TimeSlider.Chapters className="relative flex h-full w-full items-center rounded-[1px]">
        {(cues, forwardRef) =>
          cues.map((cue) => (
            <div
              className="last-child:mr-0 relative mr-0.5 flex h-full w-full items-center rounded-[1px]"
              style={{ contain: 'layout style' }}
              key={cue.startTime}
              ref={forwardRef}
            >
              <TimeSlider.Track className="relative z-0 h-1 w-full rounded-full bg-white/25 transition-[height] duration-150 group-hover:h-1.5 group-data-[dragging]:h-1.5 group-data-[focus]:ring-2 group-data-[focus]:ring-purple-400/70">
                <TimeSlider.Progress className="absolute z-[1] h-full w-[var(--chapter-progress)] rounded-full bg-white/35 will-change-[width]" />
                <TimeSlider.TrackFill className="absolute z-[2] h-full w-[var(--chapter-fill)] rounded-full bg-purple-500 will-change-[width]" />
              </TimeSlider.Track>
            </div>
          ))
        }
      </TimeSlider.Chapters>

      <TimeSlider.Thumb className="absolute left-[var(--slider-fill)] top-1/2 z-20 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 scale-0 rounded-full bg-white shadow ring-purple-500/40 transition-transform duration-150 group-hover:scale-100 group-data-[active]:scale-100 group-data-[dragging]:ring-4 will-change-[left]" />

      <TimeSlider.Preview className="pointer-events-none flex flex-col items-center opacity-0 transition-opacity duration-200 data-[visible]:opacity-100">
        {thumbnails ? (
          <TimeSlider.Thumbnail.Root
            src={thumbnails}
            className="block h-[var(--thumbnail-height)] max-h-[160px] min-h-[80px] w-[var(--thumbnail-width)] min-w-[120px] max-w-[180px] overflow-hidden rounded-md border border-white/80 bg-black"
          >
            <TimeSlider.Thumbnail.Img />
          </TimeSlider.Thumbnail.Root>
        ) : null}

        <TimeSlider.ChapterTitle className="mt-2 text-sm" />

        <TimeSlider.Value className="rounded-md bg-black/85 px-2 py-1 text-xs font-semibold tabular-nums text-white shadow-lg" />
      </TimeSlider.Preview>
    </TimeSlider.Root>
  );
}
