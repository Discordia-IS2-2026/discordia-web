/** Límite de caracteres de un mensaje (el mismo que valida messaging). */
export const MESSAGE_MAX_LENGTH = 2000;

/** Hora corta del mensaje en el idioma del navegador ("10:32"). */
export const formatTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

/** Clave del día local del mensaje ("2026-12-04"), o '' si la fecha no sirve. */
export const dayKey = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
};

/** Fecha del separador de días, como Discord: "4 de diciembre de 2026". */
export const formatDayDivider = (iso: string): string =>
  new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' });
