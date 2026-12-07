/**
 * Catálogo de sonidos del cliente: tonos de llamada y sonidos de mensaje.
 *
 * Los archivos están en las dos apps con el mismo nombre:
 *   - web:    public/sounds/<carpeta>/<file>  (se sirven en /sounds/...)
 *   - mobile: assets/sounds/<carpeta>/<file>  (src/sounds/soundAssets.ts los requiere)
 *
 * La elección del usuario se guarda en la cuenta (PUT /users/me/sounds) con el
 * `id`: un id que no esté acá (p. ej. un tono que se sacó) vuelve al predeterminado.
 * `durationSeconds` es la duración real del archivo (ffprobe): define hasta qué
 * segundo se puede mover el inicio del tono de llamada.
 */

export type SoundKind = 'call' | 'message';

export interface SoundOption {
  /** Id estable que se guarda en la cuenta (minúsculas, números y guiones). */
  id: string;
  label: string;
  /** Artista de la canción, o de dónde sale el efecto. */
  artist: string;
  /** Nombre del archivo, igual en web y mobile. */
  file: string;
  durationSeconds: number;
}

/** Cuánto suena una llamada entrante antes de expirar (CALL_RING_TIMEOUT_SECONDS en voice). */
export const CALL_RING_SECONDS = 30;

export const DEFAULT_CALL_RINGTONE = 'thunderstruck';
export const DEFAULT_MESSAGE_SOUND = 'pikmin';

/** Carpeta de cada tipo de sonido, dentro de `sounds/`. */
export const SOUND_FOLDERS: Readonly<Record<SoundKind, string>> = {
  call: 'calls',
  message: 'message',
};

/** Canciones completas: el usuario elige desde qué segundo suena su tono. */
export const CALL_RINGTONES: readonly SoundOption[] = [
  {
    id: 'another-brick-in-the-wall',
    label: 'Another Brick In The Wall',
    artist: 'Pink Floyd',
    file: 'Another Brick In The Wall.mp3',
    durationSeconds: 228.6,
  },
  {
    id: 'back-in-black',
    label: 'Back In Black',
    artist: 'AC/DC',
    file: 'Back In Black.mp3',
    durationSeconds: 257.5,
  },
  {
    id: 'boulevard-of-broken-dreams',
    label: 'Boulevard Of Broken Dreams',
    artist: 'Green Day',
    file: 'Boulevard Of Broken Dreams.mp3',
    durationSeconds: 274.8,
  },
  {
    id: 'buried-alive',
    label: 'Buried Alive',
    artist: 'Avenged Sevenfold',
    file: 'Buried Alive (8-bit).mp3',
    durationSeconds: 399.5,
  },
  {
    id: 'chop-suey',
    label: 'Chop Suey!',
    artist: 'System of a Down',
    file: 'Chop suey.mp3',
    durationSeconds: 267.5,
  },
  {
    id: 'clint-eastwood',
    label: 'Clint Eastwood',
    artist: 'Gorillaz',
    file: 'Clint Eastwood.mp3',
    durationSeconds: 344.8,
  },
  {
    id: 'dont-look-back-in-anger',
    label: "Don't Look Back In Anger",
    artist: 'Oasis',
    file: "Don't Look Back In Anger.mp3",
    durationSeconds: 289.7,
  },
  {
    id: 'edge-of-seventeen',
    label: 'Edge of Seventeen',
    artist: 'Stevie Nicks',
    file: 'Edge of Seventeen.mp3',
    durationSeconds: 338.4,
  },
  {
    id: 'every-breath-you-take',
    label: 'Every Breath You Take',
    artist: 'The Police',
    file: 'Every Breath You Take.mp3',
    durationSeconds: 236.9,
  },
  {
    id: 'highway-to-hell',
    label: 'Highway To Hell',
    artist: 'AC/DC',
    file: 'Highway To Hell.mp3',
    durationSeconds: 208.4,
  },
  {
    id: 'home-sweet-home',
    label: 'Home Sweet Home',
    artist: 'Mötley Crüe',
    file: 'Home Sweet Home.mp3',
    durationSeconds: 229.9,
  },
  {
    id: 'i-want-to-know-what-love-is',
    label: 'I Want To Know What Love Is',
    artist: 'Foreigner',
    file: 'I Want To Know What Love Is.mp3',
    durationSeconds: 359.5,
  },
  {
    id: 'its-my-life',
    label: "It's My Life",
    artist: 'No Doubt',
    file: "It's My Life.mp3",
    durationSeconds: 228.5,
  },
  {
    id: 'killer-queen',
    label: 'Killer Queen',
    artist: 'Queen',
    file: 'Killer Queen.mp3',
    durationSeconds: 186.4,
  },
  {
    id: 'livin-on-a-prayer',
    label: "Livin' On A Prayer",
    artist: 'Bon Jovi',
    file: "Livin' On A Prayer.mp3",
    durationSeconds: 249.6,
  },
  {
    id: 'message-in-a-bottle',
    label: 'Message in a Bottle',
    artist: 'The Police',
    file: 'Message in a Bottle.mp3',
    durationSeconds: 255.1,
  },
  {
    id: 'paint-it-black',
    label: 'Paint It Black',
    artist: 'The Rolling Stones',
    file: 'Paint It Black.mp3',
    durationSeconds: 208.4,
  },
  {
    id: 'ride',
    label: 'Ride',
    artist: 'Twenty One Pilots',
    file: 'Ride.mp3',
    durationSeconds: 210.0,
  },
  {
    id: 'sweet-child-o-mine',
    label: "Sweet Child O' Mine",
    artist: "Guns N' Roses",
    file: "Sweet Child O' Mine.mp3",
    durationSeconds: 353.8,
  },
  {
    id: 'take-me-out',
    label: 'Take Me Out',
    artist: 'Franz Ferdinand',
    file: 'Take me out.mp3',
    durationSeconds: 242.3,
  },
  {
    id: 'the-less-i-know-the-better',
    label: 'The Less I Know The Better',
    artist: 'Tame Impala',
    file: 'The Less I Know The Better.mp3',
    durationSeconds: 220.1,
  },
  {
    id: 'thunderstruck',
    label: 'Thunderstruck',
    artist: 'AC/DC',
    file: 'Thunderstruck.mp3',
    durationSeconds: 292.3,
  },
  {
    id: 'under-pressure',
    label: 'Under Pressure',
    artist: 'Queen & David Bowie',
    file: 'Under Pressure.mp3',
    durationSeconds: 243.6,
  },
  {
    id: 'uptown-girl',
    label: 'Uptown Girl',
    artist: 'Billy Joel',
    file: 'Uptown Girl.mp3',
    durationSeconds: 192.5,
  },
  {
    id: 'we-didnt-start-the-fire',
    label: "We Didn't Start The Fire",
    artist: 'Billy Joel',
    file: "We Didn't Start The Fire.mp3",
    durationSeconds: 284.1,
  },
  {
    id: 'you-shook-me-all-night-long',
    label: 'You Shook Me All Night Long',
    artist: 'AC/DC',
    file: 'You Shook Me All Night Long.mp3',
    durationSeconds: 214.9,
  },
];

/** Efectos cortos: suenan completos una vez. */
export const MESSAGE_SOUNDS: readonly SoundOption[] = [
  {
    id: 'fainted',
    label: 'Desmayo',
    artist: 'Animal Crossing',
    file: 'Fainted.mp3',
    durationSeconds: 5.5,
  },
  {
    id: 'healing',
    label: 'Curación',
    artist: 'Pokémon',
    file: 'Healing.mp3',
    durationSeconds: 4.2,
  },
  {
    id: 'instant-transmission',
    label: 'Teletransportación',
    artist: 'Dragon Ball',
    file: 'Instant-transmission.mp3',
    durationSeconds: 0.9,
  },
  {
    id: 'level-up',
    label: 'Subir de nivel',
    artist: 'Pokémon',
    file: 'Level-up.mp3',
    durationSeconds: 1.8,
  },
  {
    id: 'pikmin',
    label: 'Pikmin',
    artist: 'Pikmin',
    file: 'Pikmin.mp3',
    durationSeconds: 2.0,
  },
  {
    id: 'pop-ding',
    label: 'Pop-ding',
    artist: 'Messenger',
    file: 'Pop-ding.mp3',
    durationSeconds: 5.0,
  },
  {
    id: 'sms',
    label: 'SMS',
    artist: 'WhatsApp',
    file: 'SMS.mp3',
    durationSeconds: 5.2,
  },
  {
    id: 'spin',
    label: 'Giro',
    artist: 'Animal Crossing',
    file: 'Spin.mp3',
    durationSeconds: 3.1,
  },
  {
    id: 'swap',
    label: 'Cambio de ropa',
    artist: 'Animal Crossing',
    file: 'Swap.mp3',
    durationSeconds: 6.3,
  },
];
