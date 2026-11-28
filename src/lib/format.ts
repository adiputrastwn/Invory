import { fromScaledInt, toScaledInt } from "./units";

const JAKARTA_TZ = "Asia/Jakarta";

export function formatNumber(value: number | bigint): string {
  return new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatRupiah(value: number | bigint): string {
  return `Rp ${formatNumber(value)}`;
}

/**
 * Format quantity up to 4 decimal places with Indonesian decimal separator or stripped trailing zeros.
 */
export function formatQty(value: string | number): string {
  const normalized = fromScaledInt(toScaledInt(value));
  const [intPart, fracPart] = normalized.split(".");
  const negative = intPart.startsWith("-");
  const absInt = negative ? intPart.slice(1) : intPart;
  const formattedInt = new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 0,
  }).format(BigInt(absInt));
  const signedInt = negative ? `-${formattedInt}` : formattedInt;
  return fracPart ? `${signedInt},${fracPart}` : signedInt;
}

export function getJakartaDateParts(dateInput: Date | string = new Date()): {
  year: number;
  month: number;
  day: number;
  isoDate: string;
  hour: number;
  minute: number;
} {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: JAKARTA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour === "24" ? "0" : map.hour);
  const minute = Number(map.minute);
  return {
    year,
    month,
    day,
    isoDate: `${map.year}-${map.month}-${map.day}`,
    hour,
    minute,
  };
}

export function formatDate(dateInput: Date | string | null | undefined): string {
  if (!dateInput) return "-";
  // If YYYY-MM-DD date-only string, preserve calendar day without timezone shift
  if (typeof dateInput === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    const [y, m, d] = dateInput.trim().split("-");
    return `${d}/${m}/${y}`;
  }
  const { year, month, day } = getJakartaDateParts(dateInput);
  return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
}

export function formatDateTime(dateInput: Date | string | null | undefined): string {
  if (!dateInput) return "-";
  const { year, month, day, hour, minute } = getJakartaDateParts(dateInput);
  return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year} ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}
