import type { PropsWithChildren } from 'react';

import { AnimatedTitle } from '../features/auth/AnimatedTitle';
import { Aurora } from '../features/auth/Aurora';

interface PageShellProps extends PropsWithChildren {
  title: string;
  description: string;
}

/**
 * Pantallas de cuenta (login, registro, recuperar contraseña): mismo lenguaje
 * que la bienvenida de username, para que registro → username → app se sienta
 * como un solo recorrido.
 */
export function PageShell({ title, description, children }: PageShellProps) {
  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden bg-surface-base px-4 py-6">
      <Aurora />
      <section className="auth-card relative w-full max-w-[30rem] animate-card-in-slow rounded-[1.2rem] border border-white/10 bg-surface/80 p-8 shadow-[0_2rem_5rem_rgb(0_0_0/45%)] backdrop-blur-[14px] max-sm:p-6">
        <p className="eyebrow animate-fade-in [animation-delay:250ms]">Discordia</p>
        <AnimatedTitle
          className="mt-2 mb-2 text-[clamp(1.45rem,4.5vw,1.9rem)] leading-tight font-extrabold"
          text={title}
        />
        <p className="mb-6 animate-fade-in text-sm text-fg-muted [animation-delay:700ms]">
          {description}
        </p>
        <div className="animate-word-in [animation-delay:800ms]">{children}</div>
      </section>
    </main>
  );
}
