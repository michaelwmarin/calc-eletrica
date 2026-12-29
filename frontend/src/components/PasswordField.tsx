"use client";

import { type ReactNode, useId, useLayoutEffect, useState } from "react";

export function PasswordField({
  label,
  value,
  onChange,
  isNew = false,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Senha sendo criada: exige o tamanho mínimo e não oferece a senha salva no navegador. */
  isNew?: boolean;
  children?: ReactNode;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);

  // O Next.js oculta a página ao navegar, sem desmontá-la: o campo volta sempre com a senha oculta.
  useLayoutEffect(() => {
    return () => setVisible(false);
  }, []);

  return (
    <div>
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="field">
          {label}
        </label>
        <button type="button" onClick={() => setVisible((prev) => !prev)} className="link text-xs">
          {visible ? "Ocultar" : "Mostrar"}
        </button>
      </div>
      <input
        id={id}
        type={visible ? "text" : "password"}
        required
        minLength={isNew ? 8 : undefined}
        maxLength={128}
        autoComplete={isNew ? "new-password" : "current-password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="control"
      />
      {isNew && <p className="mt-1 text-xs text-ink-3">Mínimo de 8 caracteres.</p>}
      {children}
    </div>
  );
}
