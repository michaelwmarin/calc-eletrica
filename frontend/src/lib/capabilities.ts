import { useEffect, useSyncExternalStore } from "react";
import { apiFetch } from "@/lib/api";

export interface LegalMetadata {
  operator_name: string;
  contact_email: string;
  contact_url: string;
  document: string;
  version: string;
}

export interface Capabilities {
  smtp_configured: boolean;
  twofa_enabled: boolean;
  public_registration_enabled: boolean;
  legal: LegalMetadata;
}

export type TwoFactorMethod = "totp" | "email" | "webhook_api";

export function fetchCapabilities(): Promise<Capabilities> {
  return apiFetch<Capabilities>("/v1/auth/capabilities");
}

// Compartilhado pelo rodapé e pelas telas: uma consulta serve a todos os componentes da página
let current: Capabilities | null | undefined;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function refreshCapabilities(): Promise<void> {
  pending ??= fetchCapabilities()
    .catch(() => null)
    .then((loaded) => {
      current = loaded;
      pending = null;
      listeners.forEach((listener) => listener());
    });
  return pending;
}

/** undefined enquanto carrega; null se a consulta falhar, e então nenhum recurso opcional é oferecido. */
export function useCapabilities(): Capabilities | null | undefined {
  const value = useSyncExternalStore(
    subscribe,
    () => current,
    () => undefined
  );
  useEffect(() => {
    refreshCapabilities();
  }, []);
  return value;
}

/** O servidor já valida o endereço; a tela não depende disso para criar o link. */
export function safeHttpUrl(value: string | undefined): string | null {
  return value && /^https?:\/\//i.test(value) ? value : null;
}
