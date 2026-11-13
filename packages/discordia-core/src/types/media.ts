export type MediaPurpose = 'avatar' | 'server_icon' | 'server_banner' | 'emoji' | 'attachment';

export interface PresignRequest {
  purpose: MediaPurpose;
  content_type: string;
  size_bytes: number;
}

export interface PresignResponse {
  upload_url: string;
  public_url: string;
  object_key: string;
  expires_in_seconds: number;
}
