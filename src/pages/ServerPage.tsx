import { useParams } from 'react-router-dom';

import { ChannelView } from '../components/messaging/ChannelView';
import { useAppShell } from '../hooks/useAppShell';

export function ServerPage() {
  const { serverId, channelId } = useParams();
  const { channels } = useAppShell();
  const channel = channelId ? channels.find((item) => item.id === channelId) : undefined;

  if (channelId) {
    return (
      <ChannelView channel={channel} channelId={channelId} key={channelId} serverId={serverId} />
    );
  }

  return (
    <div className="channel-view">
      <div className="channel-welcome">
        <div className="channel-welcome-icon" aria-hidden="true">
          #
        </div>
        <h1>Elige un canal</h1>
        <p>Selecciona un canal de la barra lateral para ver y enviar mensajes.</p>
      </div>

      <div className="starter-cards" aria-label="Sugerencias">
        <article>
          <span className="starter-icon" aria-hidden="true">
            ✦
          </span>
          <div>
            <h2>Haz tuyo este espacio</h2>
            <p>Organiza los canales que ayuden a tu comunidad.</p>
          </div>
          <span aria-hidden="true">›</span>
        </article>
        <article>
          <span className="starter-icon" aria-hidden="true">
            #
          </span>
          <div>
            <h2>Inicia una conversación</h2>
            <p>Selecciona un canal para que todos empiecen a hablar.</p>
          </div>
          <span aria-hidden="true">›</span>
        </article>
      </div>

      <div className="channel-spacer" />
      <span className="server-id-hint">Servidor {serverId}</span>
    </div>
  );
}
