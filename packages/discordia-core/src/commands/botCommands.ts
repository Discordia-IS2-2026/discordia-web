import type { PublicUser } from '../types/user';

/**
 * Comandos in-chat del bot de música (discordia-music).
 *
 * El bot lee los mensajes del canal y solo atiende los que **empiezan** con el
 * prefijo (`src/commands/parser.ts` en discordia-music). Este catálogo es una
 * copia del de `HANDLERS` + `COMMAND_ALIASES` allá: si se agrega un comando al
 * bot, hay que sumarlo acá para que el composer lo sugiera.
 */
export const BOT_COMMAND_PREFIX = '!';

export interface BotCommand {
  /** Nombre canónico, sin prefijo (`play`). */
  name: string;
  /** Alias cortos que el bot también acepta (`p`). */
  aliases: readonly string[];
  /** Argumentos, para mostrar en la sugerencia (`<url o búsqueda>`). */
  usage?: string;
  description: string;
}

export const MUSIC_BOT_COMMANDS: readonly BotCommand[] = [
  {
    name: 'play',
    aliases: ['p'],
    usage: '<url o búsqueda>',
    description: 'Reproduce o encola una canción (hay que estar en un canal de voz)',
  },
  { name: 'skip', aliases: ['s'], description: 'Salta a la siguiente canción' },
  { name: 'pause', aliases: [], description: 'Pausa la reproducción' },
  { name: 'resume', aliases: [], description: 'Reanuda la reproducción' },
  { name: 'queue', aliases: ['q'], description: 'Muestra la cola' },
  { name: 'nowplaying', aliases: ['np'], description: 'Muestra qué está sonando' },
  { name: 'join', aliases: [], description: 'Entra al canal de voz en el que estás' },
  { name: 'leave', aliases: [], description: 'Sale del canal de voz' },
  { name: 'stop', aliases: [], description: 'Corta la música y vacía la cola' },
  {
    name: 'remove',
    aliases: [],
    usage: '<n>',
    description: 'Saca de la cola la canción en la posición n',
  },
  { name: 'clear', aliases: [], description: 'Vacía la cola' },
  { name: 'help', aliases: [], description: 'Lista los comandos del bot' },
];

/**
 * Lo escrito después del prefijo si el borrador es un comando a medio escribir:
 * `!` → `''`, `  !pl` → `'pl'`. Devuelve `null` si no empieza con el prefijo
 * (como el parser del bot, se ignoran los espacios iniciales) o si ya tiene un
 * espacio o salto de línea: a partir de ahí se están escribiendo argumentos.
 */
export function readCommandQuery(
  draft: string,
  prefix: string = BOT_COMMAND_PREFIX,
): string | null {
  const trimmed = draft.trimStart();
  if (!prefix || !trimmed.startsWith(prefix)) return null;
  const query = trimmed.slice(prefix.length);
  return /\s/.test(query) ? null : query.toLowerCase();
}

/**
 * Comandos que coinciden con `query` por nombre o alias (prefijo, sin importar
 * mayúsculas). Primero los que coinciden exacto, después el resto en el orden
 * del catálogo, que deja los más usados arriba. `query` vacío devuelve todos.
 */
export function filterBotCommands(commands: readonly BotCommand[], query: string): BotCommand[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...commands];
  const names = (command: BotCommand) => [command.name, ...command.aliases];
  const exact = commands.filter((command) => names(command).includes(q));
  const partial = commands.filter(
    (command) => !exact.includes(command) && names(command).some((name) => name.startsWith(q)),
  );
  return [...exact, ...partial];
}

/**
 * El bot de música entre los miembros del servidor, o `null` si no está. Se
 * decide con `is_bot` del perfil público (discordia-users); un perfil que todavía
 * no llegó cuenta como no-bot.
 */
export function findBotMember(
  memberIds: readonly string[],
  profiles: Readonly<Record<string, PublicUser | undefined>>,
): PublicUser | null {
  for (const id of memberIds) {
    const profile = profiles[id];
    if (profile?.is_bot) return profile;
  }
  return null;
}
