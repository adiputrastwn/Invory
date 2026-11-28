"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function DoPrintClient({
  backHref,
  copies,
}: {
  backHref: string;
  copies: ReactNode[];
}) {
  const [paperSize, setPaperSize] = useState<"a4" | "a5">("a4");
  const [copyMode, setCopyMode] = useState<"three" | "single">("three");

  const visibleCopies = copyMode === "single" ? copies.slice(0, 1) : copies;

  return (
    <div data-paper={paperSize}>
      <style>{`
        [data-paper="a5"] article {
          min-height: 126mm !important;
          padding: 1.25rem;
        }
        @media print {
          @page {
            size: ${paperSize === "a5" ? "A5 landscape" : "A4 portrait"};
            margin: ${paperSize === "a5" ? "8mm" : "12mm"};
          }
          [data-paper="a5"] article {
            min-height: 126mm !important;
            padding: 0 !important;
          }
        }
      `}</style>

      <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 px-4 print:hidden">
        <Button asChild variant="outline" size="sm">
          <Link href={backHref}>
            <ArrowLeft className="h-4 w-4" />
            Kembali ke Dokumen
          </Link>
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-border bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setCopyMode("three")}
              className={`rounded px-2.5 py-1 font-medium cursor-pointer ${
                copyMode === "three"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              3 Lembar (Standar)
            </button>
            <button
              type="button"
              onClick={() => setCopyMode("single")}
              className={`rounded px-2.5 py-1 font-medium cursor-pointer ${
                copyMode === "single"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              1 Lembar
            </button>
          </div>

          <div className="inline-flex rounded-md border border-border bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setPaperSize("a4")}
              className={`rounded px-2.5 py-1 font-medium cursor-pointer ${
                paperSize === "a4"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              A4 Portrait
            </button>
            <button
              type="button"
              onClick={() => setPaperSize("a5")}
              className={`rounded px-2.5 py-1 font-medium cursor-pointer ${
                paperSize === "a5"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              A5 Landscape
            </button>
          </div>

          <Button type="button" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Cetak / Simpan PDF
          </Button>
        </div>
      </div>

      <div className={paperSize === "a5" ? "space-y-6 print:space-y-0" : "space-y-8 print:space-y-0"}>
        {visibleCopies}
      </div>
    </div>
  );
}
