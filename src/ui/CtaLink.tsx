import { Link } from 'react-router-dom';
import type { LinkProps } from 'react-router-dom';

import { buttonClasses } from './buttonClasses';
import type { ButtonSize, ButtonVariant } from './buttonClasses';
import { cx } from './cx';

interface CtaLinkProps extends LinkProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

/** Link de navegación con el aspecto de `Button`. */
export function CtaLink({ variant = 'primary', size = 'md', className, ...props }: CtaLinkProps) {
  return <Link {...props} className={cx(buttonClasses(variant, size), className)} />;
}
