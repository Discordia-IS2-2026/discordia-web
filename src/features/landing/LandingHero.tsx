import { LOGIN_PATH, REGISTER_PATH } from '../../routes/paths';
import { CtaLink } from '../../ui/CtaLink';
import { AnimatedTitle } from '../auth/AnimatedTitle';
import { Aurora } from '../auth/Aurora';

const TAGLINE = 'Tu comunidad, en un solo lugar.';

/** Portada de la landing: mismo lenguaje de entrada que la pantalla de username. */
export function LandingHero() {
  return (
    <section
      aria-labelledby="landing-title"
      className="relative grid min-h-[85dvh] place-items-center overflow-hidden px-4 py-16"
    >
      <Aurora />

      <div className="relative flex max-w-2xl flex-col items-center text-center">
        <p className="eyebrow animate-fade-in [animation-delay:150ms]">Servidores, chat y voz</p>
        <AnimatedTitle
          className="mt-3 text-[clamp(2.75rem,10vw,4.5rem)] leading-none font-extrabold tracking-tight"
          id="landing-title"
          text="Discordia"
        />
        <p className="mt-4 max-w-md animate-fade-in text-[clamp(1rem,2.5vw,1.15rem)] text-fg-muted [animation-delay:500ms]">
          {TAGLINE}
        </p>

        <div className="mt-8 flex w-full animate-word-in flex-col gap-3 [animation-delay:650ms] sm:w-auto sm:flex-row">
          <CtaLink size="lg" to={REGISTER_PATH} variant="cta">
            Crear cuenta
          </CtaLink>
          <CtaLink size="lg" to={LOGIN_PATH} variant="secondary">
            Iniciar sesión
          </CtaLink>
        </div>
      </div>
    </section>
  );
}
