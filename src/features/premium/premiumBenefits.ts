import type { IconName } from '../../ui/Icon';
import {
  formatMegabytes,
  PREMIUM_ATTACHMENT_MAX_BYTES,
  STANDARD_ATTACHMENT_MAX_BYTES,
} from './attachmentLimits';

export interface PremiumBenefit {
  title: string;
  description: string;
  icon: IconName;
}

export const PREMIUM_BENEFITS: PremiumBenefit[] = [
  {
    title: `Adjuntos de hasta ${formatMegabytes(PREMIUM_ATTACHMENT_MAX_BYTES)}`,
    description: `Subí archivos de hasta ${formatMegabytes(PREMIUM_ATTACHMENT_MAX_BYTES)} (el límite estándar es ${formatMegabytes(STANDARD_ATTACHMENT_MAX_BYTES)}).`,
    icon: 'fileUp',
  },
  {
    title: 'Emojis animados',
    description: 'Usá emojis GIF en tus mensajes y reacciones.',
    icon: 'sparkles',
  },
  {
    title: 'Tus emojis en todos lados',
    description:
      'Usá los emojis personalizados de cualquier servidor del que seas miembro, en cualquier servidor.',
    icon: 'smile',
  },
  {
    title: 'Insignia Premium',
    description: 'Mostrá la insignia Premium en tu perfil.',
    icon: 'diamond',
  },
];
