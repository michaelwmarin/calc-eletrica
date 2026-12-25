// O Next só acrescenta o prefixo em <Link> e no router; URLs montadas à mão precisam dele
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export const API_BASE = `${BASE_PATH}/api`;

function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(^| )${name}=([^;]+)`));
  return match ? decodeURIComponent(match[2]) : null;
}

function attachCsrf(headers: Headers, method: string): void {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const csrf = getCookie("csrf_token");
    if (csrf) headers.set("X-CSRF-Token", csrf);
  }
}

// Erros de validação (422) chegam como lista; os demais, como texto.
function errorMessage(data: { detail?: unknown }, status: number): string {
  const { detail } = data;
  if (typeof detail === "string" && detail) return detail;
  if (Array.isArray(detail)) {
    const msg = String(detail[0]?.msg ?? "");
    const prefix = "Value error, ";
    return msg.startsWith(prefix) ? msg.slice(prefix.length) : "Dados inválidos. Confira os campos preenchidos.";
  }
  if (status === 429) return "Muitas requisições em sequência. Aguarde um minuto e tente novamente.";
  return `Falha na comunicação com o servidor (HTTP ${status}).`;
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers || {});

  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  attachCsrf(headers, method);

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    method,
    headers,
    credentials: "include",
  });

  if (res.status === 204) return undefined as T;

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(errorMessage(data, res.status));
  }
  return data as T;
}

export async function apiUpload<T>(path: string, formData: FormData, method = "POST"): Promise<T> {
  const headers = new Headers();
  attachCsrf(headers, method.toUpperCase());

  const res = await fetch(`${API_BASE}${path}`, {
    method: method.toUpperCase(),
    headers,
    body: formData,
    credentials: "include",
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(errorMessage(data, res.status));
  }
  return data as T;
}

export interface DownloadBlobOptions {
  method?: "GET" | "POST";
  body?: unknown;
}

export async function apiDownloadBlob(
  path: string,
  fallbackFilename: string,
  options: DownloadBlobOptions = {}
): Promise<{ blob: Blob; filename: string }> {
  const method = (options.method || "GET").toUpperCase();
  const headers = new Headers();
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  attachCsrf(headers, method);

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    credentials: "include",
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(errorMessage(data, res.status));
  }

  const cd = res.headers.get("Content-Disposition") || "";
  const match = cd.match(/filename="?([^";]+)"?/i);
  const rawFilename = match ? match[1].trim() : fallbackFilename;
  const filename =
    rawFilename.replace(/[\\/\r\n\0<>:"|?*]+/g, "_").replace(/^\.+/, "").slice(0, 120) ||
    fallbackFilename;
  const blob = await res.blob();
  return { blob, filename };
}
