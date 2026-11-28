import Link from "next/link";
import { desc, inArray } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { getReceivablePoLinesAction } from "@/actions/gr";
import { db } from "@/db";
import { purchaseOrders } from "@/db/schema";
import { checkPagePermission } from "@/lib/auth-guard";
import { getJakartaDateParts } from "@/lib/format";
import { AccessDenied } from "@/components/shared/access-denied";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { GrForm } from "../gr-form";

export const dynamic = "force-dynamic";

export default async function NewGrPage({
  searchParams,
}: {
  searchParams: Promise<{ poId?: string }>;
}) {
  const { allowed } = await checkPagePermission("stock.write");
  if (!allowed) {
    return <AccessDenied />;
  }

  const sp = await searchParams;

  const receivablePos = await db.query.purchaseOrders.findMany({
    where: inArray(purchaseOrders.status, ["open", "partial"]),
    with: {
      supplier: { columns: { name: true } },
      warehouse: { columns: { name: true } },
    },
    orderBy: [desc(purchaseOrders.date), desc(purchaseOrders.createdAt)],
  });

  const targetPoId =
    sp.poId && receivablePos.some((p) => p.id === sp.poId)
      ? sp.poId
      : receivablePos[0]?.id ?? "";

  const initialPoRes = targetPoId
    ? await getReceivablePoLinesAction(targetPoId)
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Terima Barang dari PO"
        description="Catat barang yang datang dari pemasok berdasarkan Purchase Order."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/pembelian/penerimaan">
              <ArrowLeft className="h-4 w-4" />
              Kembali
            </Link>
          </Button>
        }
      />
      <GrForm
        doc={null}
        receivablePos={receivablePos.map((p) => ({
          id: p.id,
          number: p.number,
          supplierName: p.supplier.name,
          warehouseName: p.warehouse.name,
          status: p.status,
        }))}
        initialPoDetails={
          initialPoRes && initialPoRes.ok ? initialPoRes.data : null
        }
        defaultDate={getJakartaDateParts().isoDate}
        canWrite={true}
      />
    </div>
  );
}
