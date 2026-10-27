import { useEffect, useRef } from 'react';

import { useVoice } from '../../voice/useVoice';
import type { CameraShare } from '../../voice/VoiceContext';

/**
 * Camaras encendidas en el canal de voz activo (CA1), en un panel aparte de la pantalla
 * compartida (ScreenShareStage) para que no se tapen. Cada camara es un cuadro chico: la mia
 * se ve espejada, como en un espejo. Desaparece cuando nadie tiene la camara encendida (CA2).
 */
export function CameraStage() {
  const { cameraShares } = useVoice();
  if (cameraShares.length === 0) return null;

  return (
    <section aria-label="Cámaras" className="camera-stage">
      {cameraShares.map((camera) => (
        <CameraTile camera={camera} key={camera.identity} />
      ))}
    </section>
  );
}

/** <video> de una camara. LiveKit le enchufa la pista y la saca al desmontar o cambiar. */
function CameraTile({ camera }: { camera: CameraShare }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;
    camera.track.attach(element);
    return () => {
      camera.track.detach(element);
    };
  }, [camera.track]);

  const label = camera.isLocal ? 'Tu cámara' : camera.name;
  return (
    <figure className="camera-tile">
      <video
        aria-label={camera.isLocal ? 'Tu cámara' : `Cámara de ${camera.name}`}
        autoPlay
        className={`camera-video${camera.isLocal ? ' mirrored' : ''}`}
        muted
        playsInline
        ref={videoRef}
      />
      <figcaption>{label}</figcaption>
    </figure>
  );
}
