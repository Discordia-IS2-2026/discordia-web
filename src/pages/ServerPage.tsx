import { useParams } from 'react-router-dom';

export function ServerPage() {
  const { serverId } = useParams();

  return (
    <div className="channel-view">
      <div className="channel-welcome">
        <div className="channel-welcome-icon" aria-hidden="true">
          #
        </div>
        <h1>Welcome to #general!</h1>
        <p>This is the beginning of the general channel.</p>
      </div>

      <div className="starter-cards" aria-label="Server setup suggestions">
        <article>
          <span className="starter-icon" aria-hidden="true">
            ✦
          </span>
          <div>
            <h2>Make this space yours</h2>
            <p>Choose channels that help your community stay organized.</p>
          </div>
          <span aria-hidden="true">›</span>
        </article>
        <article>
          <span className="starter-icon" aria-hidden="true">
            #
          </span>
          <div>
            <h2>Start a conversation</h2>
            <p>Select a channel from the sidebar to get everyone talking.</p>
          </div>
          <span aria-hidden="true">›</span>
        </article>
      </div>

      <div className="channel-spacer" />

      <div className="message-composer">
        <button aria-label="Add attachment" type="button">
          +
        </button>
        <span>Message #general</span>
        <div>
          <button aria-label="Send a gift" type="button">
            ◫
          </button>
          <button aria-label="Choose emoji" type="button">
            ☺
          </button>
        </div>
      </div>
      <span className="server-id-hint">Server {serverId}</span>
    </div>
  );
}
