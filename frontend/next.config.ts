import type { NextConfig } from "next";

// Prefixo opcional, ex.: /eletrica. Vazio serve na raiz. O valor fica gravado no build.
function normalizeBasePath(raw: string | undefined): string {
  const path = (raw ?? "").trim().replace(/^\/+|\/+$/g, "");
  if (!path) return "";
  if (!/^[A-Za-z0-9][\w.-]*(\/[A-Za-z0-9][\w.-]*)*$/.test(path)) {
    throw new Error(`BASE_PATH inválido: "${raw}". Use, por exemplo, /eletrica.`);
  }
  return `/${path}`;
}

const basePath = normalizeBasePath(process.env.BASE_PATH);

const nextConfig: NextConfig = {
  basePath,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
