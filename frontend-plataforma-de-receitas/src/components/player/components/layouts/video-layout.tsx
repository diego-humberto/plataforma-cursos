import captionStyles from './captions.module.css';
import styles from './video-layout.module.css';

import { Captions, Controls, Gesture } from '@vidstack/react';

import * as Buttons from '../buttons';
import { PlaybackFeedback } from '../feedback';
import * as Menus from '../menus';
import * as Sliders from '../sliders';
import { TimeGroup } from '../time-group';

export interface VideoLayoutProps {
  thumbnails?: string;
  title?: string;
}

export function VideoLayout({ thumbnails, title }: VideoLayoutProps) {
  return (
    <>
      <Gestures />
      <Captions
        className={`${captionStyles.captions} media-preview:opacity-0 media-controls:bottom-[92px] media-captions:opacity-100 absolute inset-0 bottom-2 z-10 select-none break-words opacity-0 transition-[opacity,bottom] duration-300`}
      />
      <PlaybackFeedback />
      {/* Visíveis com o mouse em movimento e sempre que pausado */}
      <Controls.Root
        className={`${styles.controls} absolute inset-0 z-10 flex h-full w-full flex-col opacity-0 transition-opacity duration-300 data-[visible]:opacity-100 media-paused:opacity-100`}
        hideOnMouseLeave
        hideDelay={2000}
      >
        {/* Em tela cheia o título da aula aparece no topo */}
        <Controls.Group className="hidden w-full items-center bg-gradient-to-b from-black/70 to-transparent px-5 pb-10 pt-4 media-fullscreen:flex">
          <span className="truncate text-base font-semibold text-white">{title}</span>
        </Controls.Group>

        <div className="flex-1" />

        <Controls.Group className="w-full bg-gradient-to-t from-black/85 via-black/50 to-transparent px-3 pb-2 pt-12">
          <Sliders.Time thumbnails={thumbnails} />
          <div className="mt-0.5 flex w-full items-center gap-0.5">
            <Buttons.Play tooltipPlacement="top start" />
            <Buttons.SeekBackward tooltipPlacement="top" />
            <Buttons.SeekForward tooltipPlacement="top" />
            {/* Barra de volume aparece ao passar o mouse no alto-falante */}
            <div className="group/volume flex items-center">
              <Buttons.Mute tooltipPlacement="top" />
              <div className="w-0 opacity-0 transition-all duration-200 group-focus-within/volume:w-20 group-focus-within/volume:opacity-100 group-hover/volume:w-20 group-hover/volume:opacity-100">
                <Sliders.Volume />
              </div>
            </div>
            <TimeGroup />
            <div className="flex-1" />
            <Menus.Speed placement="top end" tooltipPlacement="top" />
            <Buttons.Caption tooltipPlacement="top" />
            <Menus.Settings placement="top end" tooltipPlacement="top" />
            <Buttons.PIP tooltipPlacement="top" />
            <Buttons.Fullscreen tooltipPlacement="top end" />
          </div>
        </Controls.Group>
      </Controls.Root>
    </>
  );
}

function Gestures() {
  return (
    <>
      <Gesture
        className="absolute inset-0 z-0 block h-full w-full"
        event="pointerup"
        action="toggle:paused"
      />
      <Gesture
        className="absolute inset-0 z-0 block h-full w-full"
        event="dblpointerup"
        action="toggle:fullscreen"
      />
      <Gesture
        className="absolute left-0 top-0 z-10 block h-full w-1/5"
        event="dblpointerup"
        action="seek:-10"
      />
      <Gesture
        className="absolute right-0 top-0 z-10 block h-full w-1/5"
        event="dblpointerup"
        action="seek:10"
      />
    </>
  );
}
