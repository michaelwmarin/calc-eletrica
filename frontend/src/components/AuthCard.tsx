import Link from "next/link";
import { Brand } from "@/components/Brand";

const BACK_TO_LOGIN = (
  <Link href="/login" className="link">
    Voltar ao login
  </Link>
);

export function AuthCard({
  title,
  children,
  footer = BACK_TO_LOGIN,
}: {
  title: string;
  children: React.ReactNode;
  /** Linha abaixo do quadro. Sem valor, leva de volta ao login. */
  footer?: React.ReactNode;
}) {
  return (
    <main className="flex flex-1 flex-col items-center px-4 py-12 sm:py-20">
      <div className="w-full max-w-sm">
        <Link href="/" className="inline-block">
          <Brand />
        </Link>

        <div className="panel mt-6 p-6">
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          {children}
        </div>

        {footer && <p className="mt-4 text-[13px] text-ink-2">{footer}</p>}
      </div>
    </main>
  );
}
