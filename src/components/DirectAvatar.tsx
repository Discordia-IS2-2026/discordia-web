import type { PublicUser } from '@discordia/core';
import { directPeerName } from '../hooks/useDirectPeers';

interface DirectAvatarProps {
  profile: PublicUser | undefined;
  className?: string;
}

/** Avatar del otro participante de un DM: su foto o la inicial del nombre. */
export function DirectAvatar({ profile, className }: DirectAvatarProps) {
  return (
    <span className={`direct-avatar${className ? ` ${className}` : ''}`} aria-hidden="true">
      {profile?.avatar_url ? (
        <img src={profile.avatar_url} alt="" />
      ) : (
        directPeerName(profile).slice(0, 1).toUpperCase()
      )}
    </span>
  );
}
