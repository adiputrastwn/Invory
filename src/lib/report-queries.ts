import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "@/db";
import {
  auditLogs,
  deliveryOrders,
  invoiceLines,
  invoices,
  payments,
  purchaseOrders,
  users,
} from "@/db/schema";
import { getJakartaDateParts } from "./format";
import {
  aggregateArAgingByCustomer,
  diffCalendarDays,
  getArAgingBucket,
  getMonthDateRange,
  type ArAgingInvoiceRow,
} from "./report-calc";
import { calculateLineAmount } from "./tax";
import { fromScaledInt, toScaledInt } from "./units";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function defaultMonthBounds() {
  const parts = getJakartaDateParts();
  return {
    todayIso: parts.isoDate,
    monthStartIso: `${parts.year}-${String(parts.month).padStart(2, "0")}-01`,
  };
}

// ─── R-3: Laporan Penjualan ──────────────────────────────────────────────────

export type SalesReportInvoiceRow = {
  id: string;
  number: string | null;
  date: string;
  dueDate: string;
  customerId: string;
  customerCode: string;
  customerName: string;
  status: string;
  subtotal: number;
  discount: number;
  dpp: number;
  tax: number;
  total: number;
  paidAmount: number;
};

export type SalesReportLineRow = {
  id: string;
  invoiceId: string;
  invoiceNumber: string | null;
  date: string;
  customerName: string;
  itemId: string | null;
  sku: string;
  description: string;
  qty: string;
  unit: string;
  price: number;
  discountPct: string;
  amount: number;
  taxable: boolean;
};

export async function querySalesReport(filters: {
  from?: string;
  to?: string;
  customerId?: string;
  itemId?: string;
}) {
  const { monthStartIso, todayIso } = defaultMonthBounds();
  const from =
    filters.from && ISO_DATE_RE.test(filters.from.trim())
      ? filters.from.trim()
      : monthStartIso;
  const to =
    filters.to && ISO_DATE_RE.test(filters.to.trim())
      ? filters.to.trim()
      : todayIso;
  const customerId = filters.customerId?.trim() || "";
  const itemId = filters.itemId?.trim() || "";

  const conditions: SQL[] = [
    inArray(invoices.status, ["unpaid", "partial", "paid"]),
    gte(invoices.date, from),
    lte(invoices.date, to),
  ];
  if (customerId) {
    conditions.push(eq(invoices.customerId, customerId));
  }

  const rawInvoices = await db.query.invoices.findMany({
    where: and(...conditions),
    with: {
      customer: { columns: { code: true, name: true } },
      lines: {
        with: {
          item: { columns: { sku: true, name: true } },
        },
      },
    },
    orderBy: [desc(invoices.date), desc(invoices.createdAt)],
  });

  const filteredInvoices = itemId
    ? rawInvoices.filter((inv) => inv.lines.some((l) => l.itemId === itemId))
    : rawInvoices;

  const invoiceRows: SalesReportInvoiceRow[] = filteredInvoices.map((inv) => ({
    id: inv.id,
    number: inv.number,
    date: inv.date,
    dueDate: inv.dueDate,
    customerId: inv.customerId,
    customerCode: inv.customer.code,
    customerName: inv.customer.name,
    status: inv.status,
    subtotal: inv.subtotal,
    discount: inv.discount,
    dpp: inv.dpp,
    tax: inv.tax,
    total: inv.total,
    paidAmount: inv.paidAmount,
  }));

  const lineRows: SalesReportLineRow[] = [];
  let lineAmountSum = 0;
  let lineQtyScaled = 0n;

  for (const inv of filteredInvoices) {
    for (const line of inv.lines) {
      if (itemId && line.itemId !== itemId) continue;
      lineRows.push({
        id: line.id,
        invoiceId: inv.id,
        invoiceNumber: inv.number,
        date: inv.date,
        customerName: inv.customer.name,
        itemId: line.itemId,
        sku: line.item?.sku ?? "-",
        description: line.description,
        qty: fromScaledInt(toScaledInt(line.qty)),
        unit: line.unit,
        price: line.price,
        discountPct: line.discountPct,
        amount: line.amount,
        taxable: line.taxable,
      });
      lineAmountSum += line.amount;
      lineQtyScaled += toScaledInt(line.qty);
    }
  }

  const totals = invoiceRows.reduce(
    (acc, r) => {
      acc.invoiceCount += 1;
      acc.subtotal += r.subtotal;
      acc.discount += r.discount;
      acc.dpp += r.dpp;
      acc.tax += r.tax;
      acc.total += r.total;
      return acc;
    },
    {
      invoiceCount: 0,
      subtotal: 0,
      discount: 0,
      dpp: 0,
      tax: 0,
      total: 0,
    }
  );

  return {
    from,
    to,
    invoiceRows,
    lineRows,
    totals,
    lineTotals: {
      lineCount: lineRows.length,
      totalQtySum: fromScaledInt(lineQtyScaled),
      totalLineAmount: lineAmountSum,
    },
  };
}

// ─── R-4: Piutang & Umur Piutang ─────────────────────────────────────────────

export async function queryArAgingReport(filters: {
  customerId?: string;
  asOf?: string;
}) {
  const { todayIso } = defaultMonthBounds();
  const asOf =
    filters.asOf && ISO_DATE_RE.test(filters.asOf.trim())
      ? filters.asOf.trim()
      : todayIso;
  const customerId = filters.customerId?.trim() || "";

  const conditions: SQL[] = [
    inArray(invoices.status, ["unpaid", "partial", "paid"]),
    lte(invoices.date, asOf),
  ];
  if (customerId) {
    conditions.push(eq(invoices.customerId, customerId));
  }

  const invRows = await db.query.invoices.findMany({
    where: and(...conditions),
    with: {
      customer: { columns: { code: true, name: true } },
    },
    orderBy: [asc(invoices.dueDate), asc(invoices.date)],
  });

  const paidMap = new Map<string, number>();
  const invIds = invRows.map((i) => i.id);
  if (invIds.length > 0) {
    const paySums = await db
      .select({
        invoiceId: payments.invoiceId,
        totalPaid: sql<string>`COALESCE(SUM(${payments.amount}), 0)::text`,
      })
      .from(payments)
      .where(and(inArray(payments.invoiceId, invIds), lte(payments.date, asOf)))
      .groupBy(payments.invoiceId);

    for (const r of paySums) {
      paidMap.set(r.invoiceId, Number(r.totalPaid));
    }
  }

  const invoiceRows: ArAgingInvoiceRow[] = [];
  for (const inv of invRows) {
    const paidAsOf = Math.min(inv.total, paidMap.get(inv.id) ?? 0);
    const remaining = inv.total - paidAsOf;
    if (remaining <= 0) continue;

    const aging = getArAgingBucket(inv.dueDate, asOf);
    invoiceRows.push({
      id: inv.id,
      number: inv.number,
      date: inv.date,
      dueDate: inv.dueDate,
      customerId: inv.customerId,
      customerCode: inv.customer.code,
      customerName: inv.customer.name,
      status: inv.status,
      total: inv.total,
      paidAmount: paidAsOf,
      remaining,
      daysOverdue: aging.daysOverdue,
      bucket: aging.bucket,
      bucketLabel: aging.label,
    });
  }

  invoiceRows.sort((a, b) => {
    if (b.daysOverdue !== a.daysOverdue) return b.daysOverdue - a.daysOverdue;
    return a.dueDate.localeCompare(b.dueDate);
  });

  const { customerRows, totals } = aggregateArAgingByCustomer(invoiceRows);

  return {
    asOf,
    invoiceRows,
    customerRows,
    totals,
  };
}

// ─── R-5: Surat Jalan Belum Ditagih ──────────────────────────────────────────

export type UnbilledDoReportRow = {
  id: string;
  number: string | null;
  date: string;
  ageDays: number;
  customerId: string;
  customerCode: string;
  customerName: string;
  warehouseName: string;
  status: string;
  driver: string;
  vehicle: string;
  unbilledLineCount: number;
  estimatedAmount: number;
};

export async function queryUnbilledDoReport(filters: {
  customerId?: string;
  from?: string;
  to?: string;
}) {
  const { todayIso } = defaultMonthBounds();
  const customerId = filters.customerId?.trim() || "";
  const from =
    filters.from && ISO_DATE_RE.test(filters.from.trim())
      ? filters.from.trim()
      : "";
  const to =
    filters.to && ISO_DATE_RE.test(filters.to.trim()) ? filters.to.trim() : "";

  const conditions: SQL[] = [
    inArray(deliveryOrders.status, ["posted", "delivered"]),
  ];
  if (customerId) conditions.push(eq(deliveryOrders.customerId, customerId));
  if (from) conditions.push(gte(deliveryOrders.date, from));
  if (to) conditions.push(lte(deliveryOrders.date, to));

  const doRows = await db.query.deliveryOrders.findMany({
    where: and(...conditions),
    with: {
      customer: { columns: { code: true, name: true } },
      warehouse: { columns: { name: true } },
      lines: true,
    },
    orderBy: [asc(deliveryOrders.date), asc(deliveryOrders.createdAt)],
  });

  const allDoLineIds = doRows.flatMap((d) => d.lines.map((l) => l.id));
  const billedSet = new Set<string>();

  if (allDoLineIds.length > 0) {
    const billedRows = await db
      .select({ doLineId: invoiceLines.doLineId })
      .from(invoiceLines)
      .where(
        and(
          inArray(invoiceLines.doLineId, allDoLineIds),
          eq(invoiceLines.isActive, true)
        )
      );
    for (const r of billedRows) {
      if (r.doLineId) billedSet.add(r.doLineId);
    }
  }

  const rows: UnbilledDoReportRow[] = [];
  let totalLines = 0;
  let totalEstimatedAmount = 0;

  for (const d of doRows) {
    const unbilledLines = d.lines.filter((l) => !billedSet.has(l.id));
    if (unbilledLines.length === 0) continue;

    let estimatedAmount = 0;
    for (const l of unbilledLines) {
      estimatedAmount += calculateLineAmount(l.qty, l.price, 0);
    }

    const ageDays = Math.max(0, diffCalendarDays(d.date, todayIso));
    rows.push({
      id: d.id,
      number: d.number,
      date: d.date,
      ageDays,
      customerId: d.customerId,
      customerCode: d.customer.code,
      customerName: d.customer.name,
      warehouseName: d.warehouse.name,
      status: d.status,
      driver: d.driver,
      vehicle: d.vehicle,
      unbilledLineCount: unbilledLines.length,
      estimatedAmount,
    });

    totalLines += unbilledLines.length;
    totalEstimatedAmount += estimatedAmount;
  }

  return {
    todayIso,
    rows,
    totals: {
      count: rows.length,
      totalLines,
      totalEstimatedAmount,
    },
  };
}

// ─── R-6: Pembelian & PO Outstanding ─────────────────────────────────────────

export type PurchasingReportPoRow = {
  id: string;
  number: string | null;
  date: string;
  expectedDate: string | null;
  supplierId: string;
  supplierCode: string;
  supplierName: string;
  warehouseName: string;
  status: string;
  orderedBaseQty: string;
  receivedBaseQty: string;
  remainingBaseQty: string;
  total: number;
  isLate: boolean;
};

export type PurchasingOutstandingLineRow = {
  id: string;
  poId: string;
  poNumber: string | null;
  poDate: string;
  expectedDate: string | null;
  supplierName: string;
  warehouseName: string;
  sku: string;
  itemName: string;
  unit: string;
  baseUnit: string;
  orderedBaseQty: string;
  receivedBaseQty: string;
  remainingBaseQty: string;
  price: number;
  isLate: boolean;
};

export async function queryPurchasingReport(filters: {
  supplierId?: string;
  from?: string;
  to?: string;
  status?: string;
}) {
  const { monthStartIso, todayIso } = defaultMonthBounds();
  const status = filters.status?.trim() || "outstanding";
  const supplierId = filters.supplierId?.trim() || "";
  const isOutstandingFilter = status === "outstanding";

  const hasValidFrom = Boolean(
    filters.from && ISO_DATE_RE.test(filters.from.trim())
  );
  const hasValidTo = Boolean(filters.to && ISO_DATE_RE.test(filters.to.trim()));

  const from = hasValidFrom
    ? filters.from!.trim()
    : isOutstandingFilter
      ? ""
      : monthStartIso;
  const to = hasValidTo
    ? filters.to!.trim()
    : isOutstandingFilter
      ? ""
      : todayIso;

  const conditions: SQL[] = [];
  if (isOutstandingFilter) {
    conditions.push(inArray(purchaseOrders.status, ["open", "partial"]));
  } else if (
    [
      "draft",
      "pending_approval",
      "open",
      "partial",
      "received",
      "closed",
      "cancelled",
    ].includes(status)
  ) {
    conditions.push(eq(purchaseOrders.status, status));
  }

  if (supplierId) conditions.push(eq(purchaseOrders.supplierId, supplierId));
  if (from) conditions.push(gte(purchaseOrders.date, from));
  if (to) conditions.push(lte(purchaseOrders.date, to));

  const poList = await db.query.purchaseOrders.findMany({
    where: conditions.length > 0 ? and(...conditions) : undefined,
    with: {
      supplier: { columns: { code: true, name: true } },
      warehouse: { columns: { name: true } },
      lines: {
        with: {
          item: { columns: { sku: true, name: true, baseUnit: true } },
        },
      },
    },
    orderBy: [desc(purchaseOrders.date), desc(purchaseOrders.createdAt)],
  });

  const poRows: PurchasingReportPoRow[] = [];
  const outstandingLineRows: PurchasingOutstandingLineRow[] = [];
  let outstandingCount = 0;
  let lateCount = 0;
  let totalValue = 0;

  for (const po of poList) {
    let orderedScaled = 0n;
    let receivedScaled = 0n;
    const isOpenOrPartial = po.status === "open" || po.status === "partial";
    const isLate = Boolean(
      isOpenOrPartial && po.expectedDate && po.expectedDate < todayIso
    );

    for (const line of po.lines) {
      const ord = toScaledInt(line.baseQty);
      const rec = toScaledInt(line.receivedBaseQty);
      orderedScaled += ord;
      receivedScaled += rec;

      const rem = ord - rec;
      if (isOpenOrPartial && rem > 0n) {
        outstandingLineRows.push({
          id: line.id,
          poId: po.id,
          poNumber: po.number,
          poDate: po.date,
          expectedDate: po.expectedDate,
          supplierName: po.supplier.name,
          warehouseName: po.warehouse.name,
          sku: line.item.sku,
          itemName: line.item.name,
          unit: line.unit,
          baseUnit: line.item.baseUnit,
          orderedBaseQty: fromScaledInt(ord),
          receivedBaseQty: fromScaledInt(rec),
          remainingBaseQty: fromScaledInt(rem),
          price: line.price,
          isLate,
        });
      }
    }

    const remScaled = orderedScaled > receivedScaled ? orderedScaled - receivedScaled : 0n;
    if (isOpenOrPartial) outstandingCount += 1;
    if (isLate) lateCount += 1;
    if (po.status !== "cancelled") totalValue += po.total;

    poRows.push({
      id: po.id,
      number: po.number,
      date: po.date,
      expectedDate: po.expectedDate,
      supplierId: po.supplierId,
      supplierCode: po.supplier.code,
      supplierName: po.supplier.name,
      warehouseName: po.warehouse.name,
      status: po.status,
      orderedBaseQty: fromScaledInt(orderedScaled),
      receivedBaseQty: fromScaledInt(receivedScaled),
      remainingBaseQty: fromScaledInt(remScaled),
      total: po.total,
      isLate,
    });
  }

  return {
    from,
    to,
    status,
    poRows,
    outstandingLineRows,
    totals: {
      poCount: poRows.length,
      outstandingCount,
      lateCount,
      totalValue,
    },
  };
}

// ─── R-7: Rekap PPN Keluaran per Bulan ───────────────────────────────────────

export type TaxRecapRow = {
  id: string;
  number: string | null;
  date: string;
  customerCode: string;
  customerName: string;
  customerNpwp: string | null;
  status: string;
  taxEnabled: boolean;
  taxRate: string;
  dppNum: number;
  dppDen: number;
  priceIncludesTax: boolean;
  subtotal: number;
  discount: number;
  dpp: number;
  tax: number;
  total: number;
};

export async function queryTaxRecapReport(filters: {
  month?: string;
  onlyPpn?: boolean;
}) {
  const { month, from, to } = getMonthDateRange(filters.month);
  const onlyPpn = filters.onlyPpn ?? true;

  const invRows = await db.query.invoices.findMany({
    where: and(
      inArray(invoices.status, ["unpaid", "partial", "paid"]),
      gte(invoices.date, from),
      lte(invoices.date, to)
    ),
    with: {
      customer: { columns: { code: true, name: true, npwp: true } },
    },
    orderBy: [asc(invoices.date), asc(invoices.number)],
  });

  let ppnInvoiceCount = 0;
  let ppnSubtotal = 0;
  let ppnDiscount = 0;
  let totalDpp = 0;
  let totalTax = 0;
  let ppnGrandTotal = 0;
  let nonPpnInvoiceCount = 0;
  let nonPpnTotal = 0;

  const allRows: TaxRecapRow[] = invRows.map((inv) => {
    if (inv.taxEnabled) {
      ppnInvoiceCount += 1;
      ppnSubtotal += inv.subtotal;
      ppnDiscount += inv.discount;
      totalDpp += inv.dpp;
      totalTax += inv.tax;
      ppnGrandTotal += inv.total;
    } else {
      nonPpnInvoiceCount += 1;
      nonPpnTotal += inv.total;
    }

    return {
      id: inv.id,
      number: inv.number,
      date: inv.date,
      customerCode: inv.customer.code,
      customerName: inv.customer.name,
      customerNpwp: inv.customer.npwp,
      status: inv.status,
      taxEnabled: inv.taxEnabled,
      taxRate: inv.taxRate,
      dppNum: inv.dppNum,
      dppDen: inv.dppDen,
      priceIncludesTax: inv.priceIncludesTax,
      subtotal: inv.subtotal,
      discount: inv.discount,
      dpp: inv.dpp,
      tax: inv.tax,
      total: inv.total,
    };
  });

  const rows = onlyPpn ? allRows.filter((r) => r.taxEnabled) : allRows;

  return {
    month,
    from,
    to,
    onlyPpn,
    rows,
    summary: {
      ppnInvoiceCount,
      ppnSubtotal,
      ppnDiscount,
      totalDpp,
      totalTax,
      ppnGrandTotal,
      nonPpnInvoiceCount,
      nonPpnTotal,
    },
  };
}

// ─── SYS-4: Shared Audit Log Query ───────────────────────────────────────────

export async function queryAuditLogs(filters: {
  q?: string;
  entity?: string;
  action?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}) {
  const q = filters.q?.trim() ?? "";
  const entity = filters.entity?.trim() ?? "";
  const action = filters.action?.trim() ?? "";
  const from = filters.from?.trim() ?? "";
  const to = filters.to?.trim() ?? "";
  const limit = filters.limit ?? 25;
  const offset = filters.offset ?? 0;

  const conditions: SQL[] = [];
  if (entity) conditions.push(eq(auditLogs.entity, entity));
  if (action) conditions.push(ilike(auditLogs.action, `%${action}%`));
  if (from && ISO_DATE_RE.test(from)) {
    conditions.push(gte(auditLogs.createdAt, new Date(`${from}T00:00:00+07:00`)));
  }
  if (to && ISO_DATE_RE.test(to)) {
    conditions.push(
      lte(auditLogs.createdAt, new Date(`${to}T23:59:59.999+07:00`))
    );
  }
  if (q) {
    conditions.push(
      or(
        ilike(auditLogs.action, `%${q}%`),
        ilike(auditLogs.entity, `%${q}%`),
        ilike(auditLogs.entityId, `%${q}%`)
      )!
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [[totalRow], rows] = await Promise.all([
    db.select({ total: count() }).from(auditLogs).where(whereClause),
    db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entity: auditLogs.entity,
        entityId: auditLogs.entityId,
        data: auditLogs.data,
        createdAt: auditLogs.createdAt,
        userName: users.name,
        userEmail: users.email,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.userId, users.id))
      .where(whereClause)
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit)
      .offset(offset),
  ]);

  return {
    total: Number(totalRow?.total ?? 0),
    rows,
  };
}
