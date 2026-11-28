import { getJakartaDateParts } from "./format";

export const AR_AGING_BUCKETS = [
  "current",
  "d1_30",
  "d31_60",
  "d61_90",
  "d90_plus",
] as const;

export type ArAgingBucket = (typeof AR_AGING_BUCKETS)[number];

export const AR_AGING_BUCKET_LABELS: Record<ArAgingBucket, string> = {
  current: "Belum Jatuh Tempo",
  d1_30: "1–30 Hari",
  d31_60: "31–60 Hari",
  d61_90: "61–90 Hari",
  d90_plus: "> 90 Hari",
};

function parseIsoUtcMs(iso: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) {
    throw new Error(`Format tanggal tidak valid: ${iso}`);
  }
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  return Date.UTC(y, m - 1, d);
}

/**
 * Exact calendar day difference: (toIso - fromIso) in whole days.
 */
export function diffCalendarDays(fromIso: string, toIso: string): number {
  const fromMs = parseIsoUtcMs(fromIso);
  const toMs = parseIsoUtcMs(toIso);
  return Math.round((toMs - fromMs) / 86_400_000);
}

export function getArAgingBucket(
  dueDateIso: string,
  asOfIso: string
): { daysOverdue: number; bucket: ArAgingBucket; label: string } {
  const daysOverdue = diffCalendarDays(dueDateIso, asOfIso);
  let bucket: ArAgingBucket;
  if (daysOverdue <= 0) {
    bucket = "current";
  } else if (daysOverdue <= 30) {
    bucket = "d1_30";
  } else if (daysOverdue <= 60) {
    bucket = "d31_60";
  } else if (daysOverdue <= 90) {
    bucket = "d61_90";
  } else {
    bucket = "d90_plus";
  }
  return {
    daysOverdue,
    bucket,
    label: AR_AGING_BUCKET_LABELS[bucket],
  };
}

export function getMonthDateRange(monthYm?: string): {
  month: string;
  from: string;
  to: string;
} {
  let monthStr = (monthYm ?? "").trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthStr)) {
    const now = getJakartaDateParts();
    monthStr = `${now.year}-${String(now.month).padStart(2, "0")}`;
  }
  const [yStr, mStr] = monthStr.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    month: monthStr,
    from: `${monthStr}-01`,
    to: `${monthStr}-${String(lastDay).padStart(2, "0")}`,
  };
}

export type ArAgingInvoiceRow = {
  id: string;
  number: string | null;
  date: string;
  dueDate: string;
  customerId: string;
  customerCode: string;
  customerName: string;
  status: string;
  total: number;
  paidAmount: number;
  remaining: number;
  daysOverdue: number;
  bucket: ArAgingBucket;
  bucketLabel: string;
};

export type ArAgingCustomerSummary = {
  customerId: string;
  customerCode: string;
  customerName: string;
  invoiceCount: number;
  current: number;
  d1_30: number;
  d31_60: number;
  d61_90: number;
  d90_plus: number;
  totalReceivable: number;
};

export type ArAgingTotals = {
  invoiceCount: number;
  current: number;
  d1_30: number;
  d31_60: number;
  d61_90: number;
  d90_plus: number;
  totalReceivable: number;
};

export function aggregateArAgingByCustomer(
  rows: readonly Pick<
    ArAgingInvoiceRow,
    "customerId" | "customerCode" | "customerName" | "bucket" | "remaining"
  >[]
): {
  customerRows: ArAgingCustomerSummary[];
  totals: ArAgingTotals;
} {
  const map = new Map<string, ArAgingCustomerSummary>();
  const totals: ArAgingTotals = {
    invoiceCount: 0,
    current: 0,
    d1_30: 0,
    d31_60: 0,
    d61_90: 0,
    d90_plus: 0,
    totalReceivable: 0,
  };

  for (const row of rows) {
    let summary = map.get(row.customerId);
    if (!summary) {
      summary = {
        customerId: row.customerId,
        customerCode: row.customerCode,
        customerName: row.customerName,
        invoiceCount: 0,
        current: 0,
        d1_30: 0,
        d31_60: 0,
        d61_90: 0,
        d90_plus: 0,
        totalReceivable: 0,
      };
      map.set(row.customerId, summary);
    }

    summary.invoiceCount += 1;
    summary[row.bucket] += row.remaining;
    summary.totalReceivable += row.remaining;

    totals.invoiceCount += 1;
    totals[row.bucket] += row.remaining;
    totals.totalReceivable += row.remaining;
  }

  const customerRows = Array.from(map.values()).sort((a, b) => {
    if (b.totalReceivable !== a.totalReceivable) {
      return b.totalReceivable - a.totalReceivable;
    }
    return a.customerCode.localeCompare(b.customerCode);
  });

  return { customerRows, totals };
}
