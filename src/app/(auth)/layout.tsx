import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-8">
      <div className="mb-6 flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.svg" alt="Invory" className="h-10 w-10 rounded-lg" />
        <div>
          <div className="text-xl font-bold tracking-tight text-foreground">Invory</div>
          <div className="text-xs text-muted-foreground">Mini-ERP Distribusi & Stok</div>
        </div>
      </div>
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}
