"use client";

import { FormEvent, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ScrollText, Search } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { fmtNum } from "@/lib/format";
import { PanelHead } from "@/components/PanelHead";
import { failure } from "./feedback";

type Outcome = "success" | "failure" | "blocked";

interface AuditEvent {
  id: number;
  created_at: string;
  event_type: string;
  outcome: Outcome;
  actor_name: string | null;
  actor_email: string | null;
  actor_label: string | null;
  ip_address: string | null;
  resource_type: string | null;
  resource_id: string | null;
  resource_label: string | null;
  details: Record<string, string | number | boolean> | null;
}

interface AuditPage {
  items: AuditEvent[];
  total: number;
  page_size: number;
  retention_days: number;
}

const EVENTS: Record<string, string> = {
  "auth.login": "Login",
  "auth.logout": "Saída",
  "auth.register": "Cadastro público",
  "auth.2fa_challenge": "Código 2FA pedido",
  "auth.2fa_verify": "Código 2FA conferido",
  "auth.2fa_enabled": "2FA ativado",
  "auth.2fa_disabled": "2FA desativado",
  "auth.password_reset_requested": "Redefinição de senha pedida",
  "auth.password_reset_completed": "Senha redefinida por link",
  "auth.session_invalid": "Sessão inválida",
  "auth.csrf_blocked": "Pedido sem proteção CSRF",
  "auth.csrf_origin_blocked": "Origem não autorizada",
  "rate_limit.blocked": "Limite de tentativas atingido",
  "admin.access_denied": "Acesso de administrador negado",
  "admin.initial_created": "Administrador inicial criado",
  "admin.user_created": "Usuário criado",
  "admin.user_deleted": "Usuário excluído",
  "admin.user_status_changed": "Conta ativada ou desativada",
  "admin.user_password_changed": "Senha definida pelo administrador",
  "admin.user_reset_link_generated": "Link de redefinição gerado",
  "admin.user_2fa_reset": "2FA removido pelo administrador",
  "admin.users_list": "Lista de usuários consultada",
  "admin.stats_view": "Estatísticas consultadas",
  "admin.settings_updated": "Configurações alteradas",
  "admin.legal_updated": "Privacidade e termos alterados",
  "admin.smtp_test": "Teste de e-mail",
  "profile.update": "Nome alterado",
  "profile.password_change": "Senha alterada",
  "profile.rt_update": "Responsável técnico alterado",
  "profile.logo_upload": "Logo enviada",
  "profile.logo_delete": "Logo removida",
  "project.create_from_template": "Obra criada de um modelo",
  "project.delete": "Obra excluída",
  "project.pdf_export": "Memorial exportado",
};

const OUTCOMES: Record<Outcome, { label: string; badge: string }> = {
  success: { label: "Sucesso", badge: "badge badge-green" },
  failure: { label: "Falha", badge: "badge badge-red" },
  blocked: { label: "Bloqueado", badge: "badge badge-red" },
};

const RESOURCES: Record<string, string> = { user: "Usuário", project: "Obra" };

const INITIAL = { page: 1, days: 7, event_type: "", outcome: "", q: "" };

const DATE = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "medium" });

function describe({ details }: AuditEvent): string {
  if (!details) return "";
  const { suppressed, suppressed_scope: scope, ...rest } = details;
  const parts = Object.entries(rest).map(([key, value]) => `${key}: ${typeof value === "boolean" ? (value ? "sim" : "não") : value}`);
  if (suppressed !== undefined) {
    parts.unshift(`Resumo: mais de ${suppressed} evento(s) acima do limite, ${scope === "all" ? "de todas as origens" : "desta origem"}`);
  }
  return parts.join(" · ");
}

export function AuditSection() {
  const [filters, setFilters] = useState(INITIAL);
  const [query, setQuery] = useState("");
  const [data, setData] = useState<AuditPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let active = true;
    apiFetch<AuditPage>("/v1/admin/audit-events/search", { method: "POST", body: JSON.stringify(filters) })
      .then(
        (loaded) => {
          if (!active) return;
          setData(loaded);
          setErro("");
        },
        (error) => active && setErro(failure(error).text)
      )
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [filters]);

  function change(values: Partial<typeof INITIAL>) {
    setLoading(true);
    setFilters((prev) => ({ ...prev, page: 1, q: query.trim(), ...values }));
  }

  function handleSearch(event: FormEvent) {
    event.preventDefault();
    change({});
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <section className="panel">
      <PanelHead icone={ScrollText} titulo="Auditoria" descricao="Acessos e alterações, do mais recente ao mais antigo." />
      <form onSubmit={handleSearch} className="grid gap-4 border-b border-line p-5 sm:grid-cols-2 lg:grid-cols-4">
        <label className="field">
          Buscar
          <span className="flex items-end gap-2">
            <input type="search" maxLength={120} placeholder="Usuário, IP ou obra" value={query} onChange={(e) => setQuery(e.target.value)} className="control" />
            <button type="submit" aria-label="Buscar na auditoria" className="btn">
              <Search size={16} aria-hidden="true" />
            </button>
          </span>
        </label>
        <label className="field">
          Evento
          <select value={filters.event_type} onChange={(e) => change({ event_type: e.target.value })} className="control">
            <option value="">Todos</option>
            {Object.entries(EVENTS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Resultado
          <select value={filters.outcome} onChange={(e) => change({ outcome: e.target.value })} className="control">
            <option value="">Todos</option>
            {Object.entries(OUTCOMES).map(([value, { label }]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Período
          <select value={filters.days} onChange={(e) => change({ days: Number(e.target.value) })} className="control">
            <option value={1}>Últimas 24 horas</option>
            <option value={7}>Últimos 7 dias</option>
            <option value={30}>Últimos 30 dias</option>
            <option value={90}>Últimos 90 dias</option>
          </select>
        </label>
      </form>

      {erro && (
        <p role="alert" className="notice notice-error m-4">
          {erro}
        </p>
      )}

      {data === null ? (
        !erro && <p className="p-4 text-sm text-ink-3">Carregando...</p>
      ) : data.items.length === 0 ? (
        <p className="p-4 text-sm text-ink-3">Nenhum evento encontrado.</p>
      ) : (
        <div className={"overflow-x-auto " + (loading ? "opacity-60" : "")} aria-busy={loading}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Data</th>
                <th>Evento</th>
                <th>Resultado</th>
                <th>Usuário</th>
                <th>IP</th>
                <th className="w-full">Detalhes</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((event) => (
                <tr key={event.id} className="align-top">
                  <td className="whitespace-nowrap tabular-nums">{DATE.format(new Date(event.created_at))}</td>
                  <td className="min-w-40">{EVENTS[event.event_type] ?? event.event_type}</td>
                  <td>
                    <span className={OUTCOMES[event.outcome]?.badge ?? "badge"}>{OUTCOMES[event.outcome]?.label ?? event.outcome}</span>
                  </td>
                  <td className="min-w-40">
                    {event.actor_name ?? event.actor_label ?? "Não identificado"}
                    {event.actor_email && <span className="block text-xs text-ink-3">{event.actor_email}</span>}
                  </td>
                  <td className="whitespace-nowrap tabular-nums">{event.ip_address ?? "Servidor"}</td>
                  <td className="min-w-64 wrap-anywhere">
                    {event.resource_type && (
                      <span className="block">
                        {RESOURCES[event.resource_type] ?? event.resource_type}: {event.resource_label ?? event.resource_id}
                      </span>
                    )}
                    <span className="text-xs text-ink-3">{describe(event)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3 text-xs text-ink-3">
          <span>
            {fmtNum(data.total)} {data.total === 1 ? "evento" : "eventos"}. Cada um fica guardado por {data.retention_days} dias.
          </span>
          <div className="flex items-center gap-2">
            <button type="button" disabled={loading} onClick={() => change({})} className="btn btn-sm">
              Atualizar
            </button>
            <button
              type="button"
              aria-label="Página anterior"
              disabled={loading || filters.page <= 1}
              onClick={() => change({ page: filters.page - 1, q: filters.q })}
              className="btn btn-sm"
            >
              <ChevronLeft size={14} aria-hidden="true" />
            </button>
            <span className="tabular-nums">
              {filters.page} de {pages}
            </span>
            <button
              type="button"
              aria-label="Próxima página"
              disabled={loading || filters.page >= pages}
              onClick={() => change({ page: filters.page + 1, q: filters.q })}
              className="btn btn-sm"
            >
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
