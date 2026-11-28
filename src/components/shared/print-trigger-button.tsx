"use client";

import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintTriggerButton({ backHref }: { backHref: string }) {
  return (
    <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between px-4 print:hidden">
      <Button asChild variant="outline" size="sm">
        <Link href={backHref}>
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Dokumen
        </Link>
      </Button>
      <Button type="button" size="sm" onClick={() => window.print()}>
        <Printer className="h-4 w-4" />
        Cetak / Simpan PDF
      </Button>
    </div>
  );
}
