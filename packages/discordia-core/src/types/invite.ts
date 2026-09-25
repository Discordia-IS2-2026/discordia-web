export interface InvitePreview {
  serverId: string;
  serverName: string;
  serverIconUrl: string | null;
}

export interface JoinInviteResult {
  serverId: string;
  alreadyMember: boolean;
}

export interface CreatedInvite {
  id: string;
  serverId: string;
  code: string;
  createdBy: string;
  expiresAt: string | null;
  maxUses: number | null;
  uses: number;
  revokedAt: string | null;
  createdAt: string;
}
