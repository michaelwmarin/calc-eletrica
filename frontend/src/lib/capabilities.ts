import { apiFetch } from "@/lib/api";

export interface Capabilities {
  smtp_configured: boolean;
  twofa_enabled: boolean;
}

export type TwoFactorMethod = "totp" | "email" | "webhook_api";

export function fetchCapabilities(): Promise<Capabilities> {
  return apiFetch<Capabilities>("/v1/auth/capabilities");
}
