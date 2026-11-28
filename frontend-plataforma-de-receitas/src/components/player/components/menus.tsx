import {
  Menu,
  Tooltip,
  useCaptionOptions,
  useMediaState,
  usePlaybackRateOptions,
  type MenuPlacement,
  type TooltipPlacement,
} from '@vidstack/react';
import { SettingsIcon } from '@vidstack/react/icons';
import { Check as CheckIcon } from 'lucide-react';

import { buttonBaseClass, buttonClass, tooltipClass } from './buttons';

export interface SettingsProps {
  placement: MenuPlacement;
  tooltipPlacement: TooltipPlacement;
}

export const menuClass =
  'animate-out fade-out slide-out-to-bottom-2 data-[open]:animate-in data-[open]:fade-in data-[open]:slide-in-from-bottom-4 flex max-h-[min(400px,var(--media-height,400px))] min-w-[180px] flex-col overflow-y-auto overscroll-y-contain rounded-xl border border-white/10 bg-neutral-950/95 p-1.5 font-sans text-sm font-medium text-white shadow-2xl outline-none backdrop-blur-md';

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5];

const formatRate = (rate: number | string) => (Number(rate) === 1 ? 'Normal' : `${Number(rate)}x`);

function MenuHeader({ children }: { children: React.ReactNode }) {
  return <div className="px-2.5 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-white/45">{children}</div>;
}

function Radio({ children, ...props }: Menu.RadioProps) {
  return (
    <Menu.Radio
      className="group relative flex w-full cursor-pointer select-none items-center gap-2 rounded-lg px-2.5 py-2 outline-none data-[hocus]:bg-white/10 data-[checked]:text-purple-300 data-[focus]:ring-2 data-[focus]:ring-purple-400/70"
      {...props}
    >
      <CheckIcon className="h-4 w-4 opacity-0 group-data-[checked]:opacity-100" />
      <span>{children}</span>
    </Menu.Radio>
  );
}

/** Velocidade sempre à vista ("1.5x"): um clique abre as opções */
export function Speed({ placement, tooltipPlacement }: SettingsProps) {
  const options = usePlaybackRateOptions({ rates: RATES });
  const rate = useMediaState('playbackRate');
  if (options.disabled) return null;
  return (
    <Menu.Root className="parent">
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <Menu.Button
            className={`${buttonBaseClass} min-w-9 px-2 text-[13px] font-bold tabular-nums ${Number(rate) !== 1 ? 'text-purple-300' : ''}`}
            aria-label="Velocidade de reprodução"
          >
            {Number(rate) === 1 ? '1x' : `${Number(rate)}x`}
          </Menu.Button>
        </Tooltip.Trigger>
        <Tooltip.Content className={tooltipClass} placement={tooltipPlacement}>
          Velocidade
        </Tooltip.Content>
      </Tooltip.Root>
      <Menu.Content className={menuClass} placement={placement}>
        <MenuHeader>Velocidade</MenuHeader>
        <Menu.RadioGroup className="flex w-full flex-col" value={options.selectedValue}>
          {options.map(({ value, select }) => (
            <Radio
              value={value}
              onSelect={(e) => {
                select(e);
                localStorage.setItem('playbackRate', value);
              }}
              key={value}
            >
              {formatRate(value)}
            </Radio>
          ))}
        </Menu.RadioGroup>
      </Menu.Content>
    </Menu.Root>
  );
}

/** Idioma das legendas (só aparece quando a aula tem legendas) */
export function Settings({ placement, tooltipPlacement }: SettingsProps) {
  const options = useCaptionOptions();
  if (options.disabled || options.length <= 1) return null;
  return (
    <Menu.Root className="parent">
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <Menu.Button className={buttonClass} aria-label="Legendas">
            <SettingsIcon className="h-6 w-6 transform transition-transform duration-200 ease-out group-data-[open]:rotate-90" />
          </Menu.Button>
        </Tooltip.Trigger>
        <Tooltip.Content className={tooltipClass} placement={tooltipPlacement}>
          Legendas
        </Tooltip.Content>
      </Tooltip.Root>
      <Menu.Content className={menuClass} placement={placement}>
        <MenuHeader>Legendas</MenuHeader>
        <Menu.RadioGroup className="flex w-full flex-col" value={options.selectedValue}>
          {options.map(({ label, value, select }) => (
            <Radio value={value} onSelect={select} key={value}>
              {label === 'Off' ? 'Desativadas' : label}
            </Radio>
          ))}
        </Menu.RadioGroup>
      </Menu.Content>
    </Menu.Root>
  );
}
