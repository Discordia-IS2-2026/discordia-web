/** Límite de caracteres de un mensaje (el mismo que valida messaging). */
export const MESSAGE_MAX_LENGTH = 2000;

/** Hora corta del mensaje en el idioma del navegador ("10:32"). */
export const formatTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};
