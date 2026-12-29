"use client";

import { FormEvent, ReactNode, useEffect, useRef, useState } from "react";
import { Check, Copy, Search, UserPlus } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { fmtNum } from "@/lib/format";
import { PasswordField } from "@/components/PasswordField";

interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: string;
  is_active: boolean;
  twofa_enabled: boolean;
  projects_count: number;
}

interface ResetLink {
  reset_link: string;
  expires_in_minutes: number;
}

const PAGE_SIZE = 50;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Não foi possível concluir.";
}

function fetchUsers(query: string, offset: number): Promise<AdminUser[]> {
  return apiFetch<AdminUser[]>("/v1/admin/users/search", {
    method: "POST",
    body: JSON.stringify({ q: query, limit: PAGE_SIZE, offset }),
  });
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-graphite/40 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-modal-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        className="panel w-full max-w-md shadow-xl"
      >
        <div className="panel-head">
          <h2 id="user-modal-title" className="panel-title">
            {title}
          </h2>
        </div>
        {children}
      </div>
    </div>
  );
}

function LinkModal({ user, link, onClose }: { user: AdminUser; link: ResetLink; onClose: () => void }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link.reset_link);
      setCopied(true);
    } catch {
      inputRef.current?.select();
    }
  }

  return (
    <Modal title="Link de redefinição" onClose={onClose}>
      <div className="space-y-3 p-4">
        <p className="text-[13px] text-ink-2">
          Envie este link para {user.name}. Ele vale por {link.expires_in_minutes} minutos, funciona uma única vez e
          substitui os anteriores.
        </p>
        <div className="flex items-end gap-2">
          <label className="field min-w-0 flex-1">
            Link
            <input ref={inputRef} readOnly value={link.reset_link} onFocus={(e) => e.target.select()} className="control" />
          </label>
          <button type="button" autoFocus onClick={copy} className="btn">
            {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
            {copied ? "Copiado" : "Copiar"}
          </button>
        </div>
      </div>
      <div className="flex justify-end border-t border-line px-4 py-3">
        <button type="button" onClick={onClose} className="btn">
          Fechar
        </button>
      </div>
    </Modal>
  );
}

function PasswordModal({ user, onClose, onSaved }: { user: AdminUser; onClose: () => void; onSaved: () => void }) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (password !== confirmation) {
      setErro("As senhas não conferem.");
      return;
    }
    setErro("");
    setBusy(true);
    try {
      await apiFetch(`/v1/admin/users/${user.id}/set-password`, {
        method: "POST",
        body: JSON.stringify({ new_password: password }),
      });
      onSaved();
    } catch (error) {
      setErro(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Definir senha de ${user.name}`} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className="space-y-3 p-4">
          <p className="text-[13px] text-ink-2">As sessões abertas dessa conta serão encerradas.</p>
          <div>
            <div className="flex items-baseline justify-between">
              <label htmlFor="admin-nova-senha" className="field">
                Nova senha
              </label>
              <button type="button" onClick={() => setShowPassword((prev) => !prev)} className="link text-xs">
                {showPassword ? "Ocultar" : "Mostrar"}
              </button>
            </div>
            <input
              id="admin-nova-senha"
              autoFocus
              required
              type={showPassword ? "text" : "password"}
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="control"
            />
            <p className="mt-1 text-xs text-ink-3">Mínimo de 8 caracteres.</p>
          </div>
          <label className="field">
            Confirmar nova senha
            <input
              required
              type={showPassword ? "text" : "password"}
              maxLength={128}
              autoComplete="new-password"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              className="control"
            />
          </label>
          {erro && (
            <p role="alert" className="notice notice-error">
              {erro}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-line px-4 py-3">
          <button type="button" onClick={onClose} className="btn">
            Cancelar
          </button>
          <button type="submit" disabled={busy} className="btn btn-primary">
            Definir senha
          </button>
        </div>
      </form>
    </Modal>
  );
}

function CreateModal({ onClose, onCreated }: { onClose: () => void; onCreated: (user: AdminUser) => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("user");
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErro("");
    setBusy(true);
    try {
      onCreated(
        await apiFetch<AdminUser>("/v1/admin/users", {
          method: "POST",
          body: JSON.stringify({ name: name.trim(), email: email.trim(), password, role }),
        })
      );
    } catch (error) {
      setErro(errorText(error));
      setBusy(false);
    }
  }

  return (
    <Modal title="Novo usuário" onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className="space-y-3 p-4">
          <label className="field">
            Nome completo
            <input autoFocus required minLength={2} maxLength={120} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} className="control" />
          </label>
          <label className="field">
            E-mail
            <input required type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} className="control" />
          </label>
          <PasswordField label="Senha inicial" value={password} onChange={setPassword} isNew />
          <label className="field">
            Perfil
            <select value={role} onChange={(e) => setRole(e.target.value)} className="control">
              <option value="user">Usuário</option>
              <option value="admin">Administrador</option>
            </select>
          </label>
          {erro && (
            <p role="alert" className="notice notice-error">
              {erro}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-line px-4 py-3">
          <button type="button" onClick={onClose} className="btn">
            Cancelar
          </button>
          <button type="submit" disabled={busy} className="btn btn-primary">
            Criar usuário
          </button>
        </div>
      </form>
    </Modal>
  );
}

function DeleteModal({ user, onClose, onDeleted }: { user: AdminUser; onClose: () => void; onDeleted: () => void }) {
  const [typed, setTyped] = useState("");
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);
  const obras = user.projects_count === 1 ? "1 obra" : `${fmtNum(user.projects_count)} obras`;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErro("");
    setBusy(true);
    try {
      await apiFetch(`/v1/admin/users/${user.id}`, { method: "DELETE" });
      onDeleted();
    } catch (error) {
      setErro(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Excluir ${user.name}`} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className="space-y-3 p-4">
          <p className="notice notice-error">
            A conta será apagada com {obras} e a logo. Esta ação não pode ser desfeita.
          </p>
          {user.is_active && (
            <p className="text-[13px] text-ink-2">Para apenas impedir o acesso e manter as obras, use Desativar.</p>
          )}
          <label className="field">
            <span>
              Digite <span className="text-ink select-all">{user.email}</span> para confirmar
            </span>
            <input autoFocus required type="text" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} className="control" />
          </label>
          {erro && (
            <p role="alert" className="notice notice-error">
              {erro}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-line px-4 py-3">
          <button type="button" onClick={onClose} className="btn">
            Cancelar
          </button>
          <button type="submit" disabled={busy || typed.trim().toLowerCase() !== user.email.toLowerCase()} className="btn btn-danger">
            {busy ? "Excluindo..." : "Excluir usuário"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

type Confirmation = { userId: string; action: "deactivate" | "reset-2fa" };

export function UsersSection({ currentUserId }: { currentUserId: string }) {
  const [query, setQuery] = useState("");
  const latestQuery = useRef("");
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [confirming, setConfirming] = useState<Confirmation | null>(null);
  const [link, setLink] = useState<{ user: AdminUser; link: ResetLink } | null>(null);
  const [passwordUser, setPasswordUser] = useState<AdminUser | null>(null);
  const [creating, setCreating] = useState(false);
  const [deletingUser, setDeletingUser] = useState<AdminUser | null>(null);

  useEffect(() => {
    latestQuery.current = query;
    let active = true;
    const timer = setTimeout(
      async () => {
        try {
          const list = await fetchUsers(query, 0);
          if (!active) return;
          setUsers(list);
          setHasMore(list.length === PAGE_SIZE);
          setErro("");
        } catch (error) {
          if (active) setErro(errorText(error));
        }
      },
      query ? 300 : 0
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  async function run(action: () => Promise<void>) {
    setErro("");
    setAviso("");
    setBusy(true);
    try {
      await action();
    } catch (error) {
      setErro(errorText(error));
    } finally {
      setBusy(false);
      setConfirming(null);
    }
  }

  function update(id: string, fields: Partial<AdminUser>) {
    setUsers((prev) => prev && prev.map((item) => (item.id === id ? { ...item, ...fields } : item)));
  }

  const loadMore = () =>
    run(async () => {
      const list = await fetchUsers(query, users?.length ?? 0);
      if (latestQuery.current !== query) return;
      setUsers((prev) => [...(prev ?? []), ...list]);
      setHasMore(list.length === PAGE_SIZE);
    });

  const generateLink = (user: AdminUser) =>
    run(async () => {
      setLink({ user, link: await apiFetch<ResetLink>(`/v1/admin/users/${user.id}/reset-password-link`, { method: "POST" }) });
    });

  const setStatus = (user: AdminUser, isActive: boolean) =>
    run(async () => {
      await apiFetch(`/v1/admin/users/${user.id}/status`, { method: "PATCH", body: JSON.stringify({ is_active: isActive }) });
      update(user.id, { is_active: isActive });
      setAviso(`Conta de ${user.name} ${isActive ? "ativada" : "desativada"}.`);
    });

  const resetTwoFactor = (user: AdminUser) =>
    run(async () => {
      await apiFetch(`/v1/admin/users/${user.id}/reset-2fa`, { method: "POST" });
      update(user.id, { twofa_enabled: false });
      setAviso(`2FA de ${user.name} desativado.`);
    });

  function actions(user: AdminUser) {
    if (user.id === currentUserId) {
      return (
        <>
          <span className="text-xs text-ink-3">Sua conta</span>
          <button type="button" disabled title="Você não pode desativar a própria conta" className="btn btn-sm">
            Desativar
          </button>
        </>
      );
    }
    if (confirming?.userId === user.id) {
      const deactivate = confirming.action === "deactivate";
      return (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => (deactivate ? setStatus(user, false) : resetTwoFactor(user))}
            className="btn btn-sm btn-danger"
          >
            {deactivate ? "Desativar conta" : "Remover 2FA"}
          </button>
          <button type="button" disabled={busy} onClick={() => setConfirming(null)} className="btn btn-sm">
            Cancelar
          </button>
        </>
      );
    }
    return (
      <>
        {user.is_active && (
          <button type="button" disabled={busy} onClick={() => generateLink(user)} className="btn btn-sm">
            Gerar link de redefinição
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => setPasswordUser(user)} className="btn btn-sm">
          Definir senha
        </button>
        {user.twofa_enabled && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirming({ userId: user.id, action: "reset-2fa" })}
            className="btn btn-sm"
          >
            Resetar 2FA
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => (user.is_active ? setConfirming({ userId: user.id, action: "deactivate" }) : setStatus(user, true))}
          className="btn btn-sm"
        >
          {user.is_active ? "Desativar" : "Ativar"}
        </button>
        <button type="button" disabled={busy} onClick={() => setDeletingUser(user)} className="btn btn-sm text-danger">
          Excluir
        </button>
      </>
    );
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <h2 className="panel-title">Usuários</h2>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="relative w-full sm:w-72">
            <Search size={15} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3" />
            <input
              type="search"
              aria-label="Buscar por nome ou e-mail"
              placeholder="Buscar por nome ou e-mail"
              maxLength={120}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="control mt-0 pl-9"
            />
          </div>
          <button type="button" onClick={() => setCreating(true)} className="btn btn-primary">
            <UserPlus size={16} aria-hidden="true" />
            Novo usuário
          </button>
        </div>
      </div>

      {erro && (
        <p role="alert" className="notice notice-error m-4">
          {erro}
        </p>
      )}
      <p role="status" className={aviso ? "notice m-4" : "sr-only"}>
        {aviso}
      </p>

      {users === null ? (
        !erro && <p className="p-4 text-sm text-ink-3">Carregando...</p>
      ) : users.length === 0 ? (
        <p className="p-4 text-sm text-ink-3">Nenhum usuário encontrado.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>E-mail</th>
                <th className="num">Obras</th>
                <th>Status</th>
                <th>2FA</th>
                <th className="num">Ações</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td className="min-w-40">
                    {user.name} {user.role === "admin" && <span className="badge badge-blue ml-1">Admin</span>}
                  </td>
                  <td>{user.email}</td>
                  <td className="num">{fmtNum(user.projects_count)}</td>
                  <td>
                    <span className={user.is_active ? "badge badge-green" : "badge"}>{user.is_active ? "Ativo" : "Inativo"}</span>
                  </td>
                  <td>
                    <span className={user.twofa_enabled ? "badge badge-green" : "badge"}>
                      {user.twofa_enabled ? "Ativo" : "Inativo"}
                    </span>
                  </td>
                  <td className="num">
                    <span className="inline-flex items-center gap-2">{actions(user)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {hasMore && (
        <div className="border-t border-line p-3 text-center">
          <button type="button" disabled={busy} onClick={loadMore} className="btn btn-sm">
            Carregar mais
          </button>
        </div>
      )}

      {link && <LinkModal user={link.user} link={link.link} onClose={() => setLink(null)} />}
      {creating && (
        <CreateModal
          onClose={() => setCreating(false)}
          onCreated={(user) => {
            setUsers((prev) => [user, ...(prev ?? [])]);
            setAviso(`Conta de ${user.name} criada.`);
            setCreating(false);
          }}
        />
      )}
      {deletingUser && (
        <DeleteModal
          user={deletingUser}
          onClose={() => setDeletingUser(null)}
          onDeleted={() => {
            setUsers((prev) => prev && prev.filter((item) => item.id !== deletingUser.id));
            setAviso(`Conta de ${deletingUser.name} excluída.`);
            setDeletingUser(null);
          }}
        />
      )}
      {passwordUser && (
        <PasswordModal
          user={passwordUser}
          onClose={() => setPasswordUser(null)}
          onSaved={() => {
            setAviso(`Senha de ${passwordUser.name} definida. As sessões abertas foram encerradas.`);
            setPasswordUser(null);
          }}
        />
      )}
    </section>
  );
}
