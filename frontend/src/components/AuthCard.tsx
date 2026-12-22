import Link from "next/link";
import { Brand } from "@/components/Brand";

export function AuthCard({ title, children, footer = true }: { title: string; children: React.ReactNode; footer?: boolean }) {
  return (
    <main className="flex min-h-screen flex-col items-center px-4 py-12 sm:py-20">
      <div className="w-full max-w-sm">
        <Link href="/" className="inline-block">
          <Brand />
        </Link>

        <div className="panel mt-6 p-6">
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          {children}
        </div>

        {footer && (
          <p className="mt-4 text-[13px] text-ink-2">
            <Link href="/login" className="link">
              Voltar ao login
            </Link>
          </p>
        )}
      </div>
    </main>
  );
}
