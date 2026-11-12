/** Rolling window selected by the user; the backend uses UTC [from, to). */
export type ServerActivityPeriod = '7d' | '30d' | '90d';

export interface ServerActivityMetrics {
  serverId: string;
  period: ServerActivityPeriod;
  from: string;
  to: string;
  activeMembers: number;
  messagesSent: number;
  newMembers: number;
  hasActivity: boolean;
  daily?: { date: string; messagesSent: number; newMembers: number; activeMembers?: number }[];
}
