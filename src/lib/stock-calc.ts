import type { OpnameCountEntry } from "@/db/schema/stock";
import { fromScaledInt, toBaseQty, toScaledInt } from "./units";

export function sumBaseQuantities(values: readonly (string | number)[]): string {
  let total = 0n;
  for (const val of values) {
    total += toScaledInt(val);
  }
  return fromScaledInt(total);
}

export function subtractBaseQuantities(
  a: string | number,
  b: string | number
): string {
  return fromScaledInt(toScaledInt(a) - toScaledInt(b));
}

export type OpnameCountInput = {
  unit: string;
  qty: string;
  factor: string;
};

export function computeOpnameLine(
  counts: readonly OpnameCountInput[],
  systemBaseQty: string | number
): {
  breakdown: OpnameCountEntry[];
  physicalBaseQty: string;
  systemBaseQty: string;
  diffBaseQty: string;
} {
  let totalPhysicalScaled = 0n;
  const breakdown: OpnameCountEntry[] = [];

  for (const entry of counts) {
    const baseQty = toBaseQty(entry.qty, entry.factor);
    totalPhysicalScaled += toScaledInt(baseQty);
    breakdown.push({
      unit: entry.unit,
      qty: fromScaledInt(toScaledInt(entry.qty)),
      factor: fromScaledInt(toScaledInt(entry.factor)),
      baseQty,
    });
  }

  const systemScaled = toScaledInt(systemBaseQty);
  const diffScaled = totalPhysicalScaled - systemScaled;

  return {
    breakdown,
    physicalBaseQty: fromScaledInt(totalPhysicalScaled),
    systemBaseQty: fromScaledInt(systemScaled),
    diffBaseQty: fromScaledInt(diffScaled),
  };
}

export type StockCardMovementInput = {
  baseQty: string | number;
};

export type StockCardComputedRow<T extends StockCardMovementInput> = T & {
  inQty: string | null;
  outQty: string | null;
  runningBalance: string;
};

export function computeStockCardRunningBalances<T extends StockCardMovementInput>(
  openingBaseQty: string | number,
  movements: readonly T[]
): {
  rows: StockCardComputedRow<T>[];
  totalIn: string;
  totalOut: string;
  closingBalance: string;
} {
  let running = toScaledInt(openingBaseQty);
  let totalIn = 0n;
  let totalOut = 0n;

  const rows: StockCardComputedRow<T>[] = movements.map((m) => {
    const delta = toScaledInt(m.baseQty);
    running += delta;
    let inQty: string | null = null;
    let outQty: string | null = null;

    if (delta > 0n) {
      inQty = fromScaledInt(delta);
      totalIn += delta;
    } else if (delta < 0n) {
      const absOut = -delta;
      outQty = fromScaledInt(absOut);
      totalOut += absOut;
    }

    return {
      ...m,
      inQty,
      outQty,
      runningBalance: fromScaledInt(running),
    };
  });

  return {
    rows,
    totalIn: fromScaledInt(totalIn),
    totalOut: fromScaledInt(totalOut),
    closingBalance: fromScaledInt(running),
  };
}

export function formatMovementSourceLabel(
  sourceType: string,
  baseQty: string | number
): string {
  switch (sourceType) {
    case "IN":
      return "Barang Masuk";
    case "IN_CANCEL":
      return "Batal Barang Masuk";
    case "TRANSFER":
      return toScaledInt(baseQty) < 0n ? "Transfer Keluar" : "Transfer Masuk";
    case "TRANSFER_CANCEL":
      return "Batal Transfer";
    case "ADJUST":
      return "Penyesuaian / Opname";
    case "ADJUST_CANCEL":
      return "Batal Opname";
    case "GR":
      return "Penerimaan Barang";
    case "GR_CANCEL":
      return "Batal Penerimaan Barang";
    case "DO":
      return "Surat Jalan";
    case "DO_CANCEL":
      return "Batal Surat Jalan";
    default:
      return sourceType;
  }
}

export function getStockDocHref(sourceType: string, sourceId: string): string | null {
  switch (sourceType) {
    case "IN":
    case "IN_CANCEL":
      return `/gudang/barang-masuk/${sourceId}`;
    case "GR":
    case "GR_CANCEL":
      return `/pembelian/penerimaan/${sourceId}`;
    case "TRANSFER":
    case "TRANSFER_CANCEL":
      return `/gudang/transfer/${sourceId}`;
    case "ADJUST":
    case "ADJUST_CANCEL":
      return `/gudang/opname/${sourceId}`;
    case "DO":
    case "DO_CANCEL":
      return `/penjualan/surat-jalan/${sourceId}`;
    default:
      return null;
  }
}
