import type { ReactNode, SVGProps } from 'react';

import type { EmojiGroupKey } from './emojiData';

/** Pestañas virtuales: usados recientemente y emojis personalizados de servidores. */
export type EmojiTabKey = 'recent' | 'custom' | EmojiGroupKey;

const base = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  focusable: false,
};

const PATHS: Record<EmojiTabKey, ReactNode> = {
  recent: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  custom: <path d="m12 21-9-9 4-7h10l4 7-9 9ZM3 12h18M7 5l5 7 5-7M12 12v9" />,
  smileys: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 14.5s1.3 1.6 3.5 1.6 3.5-1.6 3.5-1.6" />
      <path d="M9 9.5h.01M15 9.5h.01" />
    </>
  ),
  people: (
    <>
      <path d="M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20" />
      <circle cx="9.5" cy="7.5" r="3.5" />
      <path d="M21 20v-1.5a4 4 0 0 0-3-3.87M16.5 4.13A4 4 0 0 1 16.5 11" />
    </>
  ),
  nature: (
    <>
      <path d="M11 20.5C7 20.5 4.5 17.7 4.5 13.8 4.5 8.3 8 4 15.5 3.5c.6 2.4 1 4.6 1 7 0 6-2.5 10-5.5 10Z" />
      <path d="M4.5 21c1.8-4.3 4.6-7.4 9-9.5" />
    </>
  ),
  food: (
    <>
      <path d="M4 3v6a2.5 2.5 0 0 0 5 0V3M6.5 11v10" />
      <path d="M17 3c-1.7 1.6-2.5 3.4-2.5 5.5S15.3 12 17 12V3ZM17 12v9" />
    </>
  ),
  activities: (
    <>
      <path d="M7 4h10v6a5 5 0 0 1-10 0Z" />
      <path d="M7 5H4.5a2.5 2.5 0 0 0 0 5H7M17 5h2.5a2.5 2.5 0 0 1 0 5H17" />
      <path d="M12 15v3M9 21h6M10 18h4" />
    </>
  ),
  travel: (
    <>
      <path d="M10.5 3.5 12 3l8 18-8-3.5L4 21Z" />
      <path d="M12 3v18" />
    </>
  ),
  objects: (
    <>
      <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5a6 6 0 0 0-12 0c0 1.3.5 2.6 1.5 3.5.8.8 1.3 1.5 1.5 2.5" />
      <path d="M9 18h6M10 22h4" />
    </>
  ),
  symbols: (
    <path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z" />
  ),
  flags: (
    <>
      <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1Z" />
      <path d="M4 22v-7" />
    </>
  ),
};

export function EmojiCategoryIcon({
  tab,
  ...props
}: { tab: EmojiTabKey } & SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} {...props}>
      {PATHS[tab]}
    </svg>
  );
}
