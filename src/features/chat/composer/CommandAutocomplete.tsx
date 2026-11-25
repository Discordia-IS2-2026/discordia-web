import type { BotCommand, PublicUser } from '@discordia/core';

import { Avatar } from '../../../ui/Avatar';
import { cx } from '../../../ui/cx';

interface CommandAutocompleteProps {
  /** El bot de música del servidor: su avatar y nombre acompañan cada comando. */
  bot: PublicUser;
  prefix: string;
  commands: BotCommand[];
  highlighted: number;
  onPick: (command: BotCommand) => void;
}

/**
 * Comandos del bot sobre el composer al escribir el prefijo (`!`). Se elige con
 * flechas y Tab/Enter o con el mouse, como el autocompletado de menciones.
 */
export function CommandAutocomplete({
  bot,
  prefix,
  commands,
  highlighted,
  onPick,
}: CommandAutocompleteProps) {
  return (
    <div
      className="absolute right-3 bottom-full left-3 z-20 mb-2 animate-card-in overflow-hidden rounded-2xl border border-white/10 bg-surface-raised shadow-2xl md:right-6 md:left-6"
      data-testid="command-autocomplete"
    >
      <div className="flex items-center gap-2 border-b border-white/5 px-3 py-2 text-xs font-semibold text-fg-muted">
        <Avatar id={bot.id} name={bot.name} size="xs" src={bot.avatar_url} />
        <span>Comandos de {bot.name}</span>
      </div>
      <ul
        aria-label={`Comandos de ${bot.name}`}
        className="max-h-72 overflow-y-auto p-1"
        role="listbox"
      >
        {commands.map((command, index) => {
          const active = index === highlighted;
          return (
            <li key={command.name}>
              <button
                aria-selected={active}
                className={cx(
                  'flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left',
                  active ? 'bg-primary-500/15' : 'hover:bg-white/5',
                )}
                onMouseDown={(event) => {
                  // Sin perder el foco del editor, igual que las menciones.
                  event.preventDefault();
                  onPick(command);
                }}
                role="option"
                type="button"
              >
                <Avatar id={bot.id} name={bot.name} size="sm" src={bot.avatar_url} />
                <span className="min-w-0 flex-1">
                  <span
                    className={cx(
                      'block truncate text-sm font-semibold',
                      active ? 'text-primary-200' : 'text-fg',
                    )}
                  >
                    {prefix}
                    {command.name}
                    {command.usage && (
                      <span className="ml-1.5 font-normal text-fg-faint">{command.usage}</span>
                    )}
                    {command.aliases.length > 0 && (
                      <span className="ml-2 text-[11px] font-normal text-fg-faint">
                        alias {command.aliases.map((alias) => `${prefix}${alias}`).join(', ')}
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-xs text-fg-muted">
                    {command.description}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className="hidden shrink-0 text-[11px] text-fg-faint sm:block"
                >
                  {bot.name}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
