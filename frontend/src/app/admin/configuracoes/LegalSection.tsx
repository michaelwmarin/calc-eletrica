"use client";

import { FormEvent, useEffect, useState } from "react";
import { ExternalLink, FileText, Save, Scale } from "lucide-react";
import { apiFetch, BASE_PATH } from "@/lib/api";
import { type LegalMetadata, refreshCapabilities } from "@/lib/capabilities";
import { PanelHead } from "@/components/PanelHead";
import { type Feedback, FeedbackLine, failure } from "./feedback";

type Field = keyof LegalMetadata | "terms_body" | "privacy_body";
type Form = Record<Field, string>;

interface LegalSettings {
  saved: Record<Field, string | null>;
  /** Valores das variáveis LEGAL_* */
  defaults: LegalMetadata;
  updated_at: string | null;
  open_source_preset: Pick<Form, "operator_name" | "document" | "terms_body" | "privacy_body">;
}

const URL_PATH = "/v1/admin/settings/legal";

const INPUTS: { name: keyof LegalMetadata; label: string; type: string; max: number; hint?: string }[] = [
  { name: "operator_name", label: "Nome do responsável", type: "text", max: 160 },
  { name: "document", label: "Documento (CPF ou CNPJ, opcional)", type: "text", max: 40 },
  { name: "contact_email", label: "E-mail de contato", type: "email", max: 254 },
  { name: "contact_url", label: "Link de contato", type: "url", max: 500 },
  { name: "version", label: "Versão dos termos", type: "text", max: 32, hint: "Fica registrada em cada cadastro." },
];

const TEXTS = [
  { name: "terms_body", label: "Termos de Uso" },
  { name: "privacy_body", label: "Política de Privacidade" },
] as const;

const EMPTY: Form = {
  operator_name: "",
  document: "",
  contact_email: "",
  contact_url: "",
  version: "",
  terms_body: "",
  privacy_body: "",
};
const FIELDS = Object.keys(EMPTY) as Field[];

function toForm(saved: LegalSettings["saved"]): Form {
  return Object.fromEntries(FIELDS.map((name) => [name, saved[name] ?? ""])) as Form;
}

export function LegalSection() {
  const [settings, setSettings] = useState<LegalSettings | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<LegalSettings>(URL_PATH).then(
      (loaded) => {
        if (!active) return;
        setSettings(loaded);
        setForm(toForm(loaded.saved));
      },
      (error) => active && setFeedback(failure(error))
    );
    return () => {
      active = false;
    };
  }, []);

  if (!settings) {
    return (
      <section className="panel p-5">
        {feedback ? <FeedbackLine feedback={feedback} /> : <p className="text-sm text-ink-3">Carregando...</p>}
      </section>
    );
  }

  const saved = toForm(settings.saved);
  const changed = FIELDS.filter((name) => form[name].trim() !== saved[name]);
  const textChangedAlone = !changed.includes("version") && TEXTS.some(({ name }) => changed.includes(name));

  async function submit(values: Form, message: string) {
    setFeedback(null);
    setBusy(true);
    try {
      const updated = await apiFetch<LegalSettings>(URL_PATH, { method: "PUT", body: JSON.stringify(values) });
      setSettings(updated);
      setForm(toForm(updated.saved));
      setFeedback({ text: message });
      refreshCapabilities();
    } catch (error) {
      setFeedback(failure(error));
    } finally {
      setBusy(false);
      setConfirmingClear(false);
    }
  }

  function handleSave(event: FormEvent) {
    event.preventDefault();
    submit(form, "Dados legais salvos. As páginas públicas já foram atualizadas.");
  }

  function loadPreset(preset: LegalSettings["open_source_preset"]) {
    setForm((prev) => ({ ...prev, ...preset }));
    setFeedback({ text: "Modelo carregado. Revise os textos e salve para publicar." });
  }

  return (
    <section className="panel">
      <PanelHead icone={Scale} titulo="Privacidade e termos" descricao="Rodapé, /privacidade e /termos." />
      <form onSubmit={handleSave} className="grid gap-4 p-5 sm:grid-cols-2">
        <p className="notice notice-warn col-span-full">
          Estes campos são públicos e aparecem para qualquer visitante, sem login. Vazios, valem o arquivo .env e os textos
          padrão do sistema.
        </p>
        {INPUTS.map(({ name, label, type, max, hint }) => (
          <label key={name} className="field">
            {label}
            <input
              type={type}
              maxLength={max}
              value={form[name]}
              placeholder={settings.defaults[name]}
              onChange={(e) => setForm({ ...form, [name]: e.target.value })}
              className="control"
            />
            {hint && <span className="mt-1 block text-xs font-normal text-ink-3">{hint}</span>}
          </label>
        ))}
        {TEXTS.map(({ name, label }) => (
          <label key={name} className="field col-span-full">
            {label}
            <textarea
              rows={10}
              maxLength={20000}
              value={form[name]}
              placeholder="Vazio: usa o texto padrão do sistema"
              onChange={(e) => setForm({ ...form, [name]: e.target.value })}
              className="control"
            />
          </label>
        ))}
        <p className="col-span-full text-xs text-ink-3">
          Uma linha em branco separa parágrafos, ## no início da linha cria um subtítulo e - cria um item de lista. HTML
          aparece como texto. A lista de cookies e de dados no navegador continua sempre abaixo do seu texto.
        </p>
        {textChangedAlone && (
          <p className="notice notice-warn col-span-full">
            O texto mudou e a versão não. Atualize a versão para diferenciar os próximos aceites.
          </p>
        )}
        <div className="col-span-full flex flex-wrap items-center gap-3">
          {["/privacidade", "/termos"].map((path) => (
            <a key={path} href={BASE_PATH + path} target="_blank" rel="noopener" className="link inline-flex items-center gap-1 text-xs">
              Abrir {path}
              <ExternalLink size={12} aria-hidden="true" />
            </a>
          ))}
        </div>
        <div className="col-span-full flex flex-wrap items-center justify-end gap-3">
          <FeedbackLine feedback={feedback} />
          {confirmingClear ? (
            <>
              <button type="button" disabled={busy} onClick={() => submit(EMPTY, "Personalização removida.")} className="btn btn-danger">
                Apagar textos e dados salvos
              </button>
              <button type="button" disabled={busy} onClick={() => setConfirmingClear(false)} className="btn">
                Cancelar
              </button>
            </>
          ) : (
            <>
              {settings.updated_at && (
                <button type="button" disabled={busy} onClick={() => setConfirmingClear(true)} className="btn">
                  Limpar personalização
                </button>
              )}
              <button
                type="button"
                disabled={busy || changed.length > 0}
                title={changed.length > 0 ? "Salve ou desfaça as alterações antes" : "Preenche os campos sem publicar"}
                onClick={() => loadPreset(settings.open_source_preset)}
                className="btn"
              >
                <FileText size={16} aria-hidden="true" />
                Carregar modelo open source
              </button>
              <button type="submit" disabled={busy} className="btn btn-primary">
                <Save size={16} aria-hidden="true" />
                Salvar
              </button>
            </>
          )}
        </div>
      </form>
    </section>
  );
}
