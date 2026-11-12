export type PlatformStatus = "operational" | "degraded" | "maintenance";

export interface PlatformIncident {
  id: string;
  title: string;
  description: string;
  affectedServices: string[];
  status: Exclude<PlatformStatus, "operational">;
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
}

export interface PlatformStatusResponse {
  status: PlatformStatus;
  incidents: PlatformIncident[];
}
