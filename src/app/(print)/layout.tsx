import type { ReactNode } from "react";
import { requirePageAuth } from "@/lib/auth-guard";

export const dynamic = "force-dynamic";

export default async function PrintLayout({ children }: { children: ReactNode }) {
  await requirePageAuth();

  return (
    <div className="min-h-screen bg-slate-100 py-6 print:bg-white print:py-0">
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 12mm;
          }
          body {
            background: #ffffff !important;
          }
        }
      `}</style>
      {children}
    </div>
  );
}
