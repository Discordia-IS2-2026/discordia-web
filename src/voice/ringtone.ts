/**
 * Tono de llamada entrante, generado con Web Audio (sin archivos de audio). Dos pitidos cada
 * 2 segundos hasta que se llama a la funcion devuelta. Si el navegador bloquea el audio (sin
 * gesto previo del usuario) o no hay Web Audio, no hace nada: el aviso visual alcanza.
 */
export function startRingtone(): () => void {
  const Ctor: typeof AudioContext | undefined =
    typeof window === 'undefined'
      ? undefined
      : (window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  if (!Ctor) return () => undefined;

  let context: AudioContext;
  try {
    context = new Ctor();
  } catch {
    return () => undefined;
  }

  const beep = (offsetSeconds: number) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime + offsetSeconds;
    oscillator.type = 'sine';
    oscillator.frequency.value = 440;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.15, start + 0.02);
    gain.gain.linearRampToValueAtTime(0, start + 0.4);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.45);
  };
  const ring = () => {
    if (context.state === 'suspended') void context.resume().catch(() => undefined);
    beep(0);
    beep(0.55);
  };

  ring();
  const timer = setInterval(ring, 2000);
  return () => {
    clearInterval(timer);
    void context.close().catch(() => undefined);
  };
}
