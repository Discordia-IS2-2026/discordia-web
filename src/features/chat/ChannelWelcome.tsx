import type { Channel } from '@discordia/core';

import { Icon } from '../../ui/Icon';

/** Comienzo del canal: se ve al llegar al principio del historial. */
export function ChannelWelcome({ channel }: { channel: Channel }) {
  return (
    <div className="mb-9">
      <div className="mb-4 grid h-16 w-16 animate-pop place-items-center rounded-avatar-xl bg-primary-500 shadow-lg shadow-primary-500/20">
        <Icon name="hash" size={30} />
      </div>
      <h2 className="text-2xl font-extrabold">Bienvenido a #{channel.name}</h2>
      <p className="mt-1 text-sm leading-relaxed text-fg-subtle">
        {channel.topic ??
          'Este es el comienzo del canal. Compartí ideas, avances y todo lo que estás creando.'}
      </p>
      <div className="mt-6 flex items-center gap-3 text-[11px] font-semibold tracking-wider text-fg-faint uppercase">
        <span className="h-px flex-1 bg-white/5" /> Mensajes{' '}
        <span className="h-px flex-1 bg-white/5" />
      </div>
    </div>
  );
}
