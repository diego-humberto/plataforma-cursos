import { Time } from '@vidstack/react';

export function TimeGroup() {
  return (
    <div className="ml-1.5 flex shrink-0 items-center gap-1 text-[13px] font-medium tabular-nums">
      <Time className="time text-white" type="current" />
      <span className="text-white/40">/</span>
      <Time className="time text-white/60" type="duration" />
    </div>
  );
}
