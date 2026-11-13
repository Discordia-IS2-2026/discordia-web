import { Link } from 'react-router-dom';

import { LOGIN_PATH, REGISTER_PATH } from '../../routes/paths';

export function LandingFooter() {
  return (
    <footer className="border-t border-white/5 px-4 py-6">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 text-sm text-fg-subtle sm:flex-row">
        <p>
          <span className="font-bold text-fg-soft">Discordia</span> · Proyecto de Ingeniería de
          Software II
        </p>
        <nav aria-label="Cuenta" className="flex gap-5">
          <Link className="transition-colors hover:text-fg" to={LOGIN_PATH}>
            Iniciar sesión
          </Link>
          <Link className="transition-colors hover:text-fg" to={REGISTER_PATH}>
            Crear cuenta
          </Link>
        </nav>
      </div>
    </footer>
  );
}
