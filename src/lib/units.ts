import { roundDivHalfUp } from "./tax";

const SCALE_DECIMALS = 4;
const SCALE = 10_000n;

export function toScaledInt(value: string | number): bigint {
  const raw = String(value).trim();
  if (!/^-?\d+(\.\d+)?$/.test(raw)) {
    throw new Error(`Nilai kuantitas/faktor tidak valid: ${raw}`);
  }
  const negative = raw.startsWith("-");
  const unsigned = negative ? raw.slice(1) : raw;
  const [intPart, fracPart = ""] = unsigned.split(".");
  if (fracPart.length > SCALE_DECIMALS) {
    // Round to 4 decimals cleanly if longer
    const padded = (fracPart + "0000").slice(0, SCALE_DECIMALS);
    const rest = fracPart.slice(SCALE_DECIMALS);
    let scaled = BigInt(intPart) * SCALE + BigInt(padded);
    if (rest.length > 0 && Number(rest[0]) >= 5) {
      scaled += 1n;
    }
    return negative ? -scaled : scaled;
  }
  const padded = (fracPart + "0000").slice(0, SCALE_DECIMALS);
  const scaled = BigInt(intPart) * SCALE + BigInt(padded);
  return negative ? -scaled : scaled;
}

export function fromScaledInt(scaled: bigint): string {
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const intPart = abs / SCALE;
  const fracPart = abs % SCALE;
  if (fracPart === 0n) {
    return `${negative ? "-" : ""}${intPart.toString()}`;
  }
  const fracStr = fracPart.toString().padStart(SCALE_DECIMALS, "0").replace(/0+$/, "");
  return `${negative ? "-" : ""}${intPart.toString()}.${fracStr}`;
}

/**
 * Multiply transaction qty by unit conversion factor using exact BigInt math.
 * Result normalized to up to 4 decimal places matching NUMERIC(18,4).
 */
export function toBaseQty(qty: string | number, factor: string | number): string {
  const qtyScaled = toScaledInt(qty);
  const factorScaled = toScaledInt(factor);
  if (factorScaled <= 0n) {
    throw new Error("Faktor konversi harus lebih dari 0.");
  }
  const resultScaled = roundDivHalfUp(qtyScaled * factorScaled, SCALE);
  return fromScaledInt(resultScaled);
}

export type UnitOption = {
  unit: string;
  factor: string | number;
};

/**
 * Format a base-unit quantity as a multi-unit breakdown, e.g. 150 pcs -> "1 karton 0 dus 6 pcs".
 */
export function formatMultiUnitBreakdown(
  baseQty: string | number,
  units: readonly UnitOption[]
): string {
  if (units.length === 0) return String(baseQty);

  const sorted = [...units]
    .map((u) => ({ unit: u.unit, factorScaled: toScaledInt(u.factor) }))
    .filter((u) => u.factorScaled > 0n)
    .sort((a, b) => (b.factorScaled > a.factorScaled ? 1 : b.factorScaled < a.factorScaled ? -1 : 0));

  if (sorted.length === 0) return String(baseQty);

  let remaining = toScaledInt(baseQty);
  if (remaining === 0n) {
    const smallest = sorted[sorted.length - 1];
    return `0 ${smallest.unit}`;
  }

  const isNegative = remaining < 0n;
  if (isNegative) {
    remaining = -remaining;
  }

  const parts: string[] = [];
  let started = false;

  for (let i = 0; i < sorted.length; i++) {
    const current = sorted[i];
    const isLast = i === sorted.length - 1;

    if (isLast) {
      if (remaining > 0n || started) {
        const qtyInUnit = roundDivHalfUp(remaining * SCALE, current.factorScaled);
        parts.push(`${fromScaledInt(qtyInUnit)} ${current.unit}`);
      }
      break;
    }

    // Whole count for non-last larger units
    const count = remaining / current.factorScaled;
    if (count > 0n || started) {
      started = true;
      parts.push(`${count.toString()} ${current.unit}`);
      remaining = remaining % current.factorScaled;
    }
  }

  const formatted = parts.join(" ");
  return isNegative ? `-${formatted}` : formatted;
}
