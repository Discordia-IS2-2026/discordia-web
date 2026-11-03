import { useId, useState } from 'react';

import { Modal } from '../../ui/Modal';
import { ProfileEditForm } from './ProfileEditForm';
import { ProfileView } from './ProfileView';
import { useMyProfile } from './useMyProfile';

interface ProfileModalProps {
  onClose: () => void;
  /** Cantidad de servidores del usuario (dato real para las estadísticas). */
  serverCount?: number;
}

/** Perfil propio en una hoja grande; "Editar perfil" cambia a la edición en el lugar. */
export function ProfileModal({ onClose, serverCount = 0 }: ProfileModalProps) {
  const { user, profile, save } = useMyProfile();
  const [isEditing, setIsEditing] = useState(false);
  const titleId = useId();
  if (!user) return null;

  return (
    <Modal labelledBy={titleId} onClose={onClose} variant="sheet">
      <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto" key={isEditing ? 'edit' : 'view'}>
        <div className="animate-enter">
          {isEditing ? (
            <ProfileEditForm
              onDone={() => setIsEditing(false)}
              onSave={save}
              profile={profile}
              titleId={titleId}
              user={user}
            />
          ) : (
            <ProfileView
              onClose={onClose}
              onEdit={() => setIsEditing(true)}
              profile={profile}
              serverCount={serverCount}
              titleId={titleId}
              user={user}
            />
          )}
        </div>
      </div>
    </Modal>
  );
}
