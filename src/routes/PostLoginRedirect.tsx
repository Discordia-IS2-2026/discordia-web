import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';

import { HOME_PATH } from './paths';
import { forgetInviteAfterLogin, pendingInviteAfterLogin } from './returnAfterLogin';

/**
 * Después del login: vuelve a la invitación que lo empezó (una sola vez) o va al
 * inicio. La lectura va en useState porque StrictMode puede llamar dos veces al
 * inicializador; el borrado, en un efecto.
 */
export function PostLoginRedirect() {
  const [pendingInvite] = useState(pendingInviteAfterLogin);
  useEffect(forgetInviteAfterLogin, []);
  return <Navigate replace to={pendingInvite ?? HOME_PATH} />;
}
