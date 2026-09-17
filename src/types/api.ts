export interface ApiErrorBody {
  detail?: string;
  message?: string;
  [key: string]: unknown;
}
