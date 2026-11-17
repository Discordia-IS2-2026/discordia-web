/** Respuesta de `POST /music/join` (discordia-music vía gateway). */
export interface MusicJoinResult {
  serverId: string;
  /** El bot ya era miembro del servidor: la invitación no se consumió. */
  alreadyMember: boolean;
}
