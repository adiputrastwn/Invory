export type TaxConfig = {
  taxEnabled: boolean;
  taxRate: string | number;
  dppNum: number;
  dppDen: number;
  priceIncludesTax: boolean;
};

export type TaxLineInput = {
  amount: number;
  taxable: boolean;
};

export type TaxResult = {
  subtotal: number;
  discount: number;
  taxableSubtotal: number;
  taxableNet: number;
  dpp: number;
  tax: number;
  total: number;
};

/**
 * Exact half-up integer division for non-negative integers (and sign-preserving).
 */
export function roundDivHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) {
    throw new Error("Penyebut pembulatan harus lebih dari 0.");
  }
  if (numerator === 0n) return 0n;
  const sign = numerator < 0n ? -1n : 1n;
  const absNum = numerator < 0n ? -numerator : numerator;
  const q = absNum / denominator;
  const r = absNum % denominator;
  const rounded = r * 2n >= denominator ? q + 1n : q;
  return sign * rounded;
}

/**
 * Parse a decimal percentage (e.g. "12.00" or "11.5") into an exact fraction
 * relative to 1 (e.g. 12% -> 1200 / 100000). Up to 4 decimal places supported.
 */
export function parseRateToFraction(rate: string | number): {
  num: bigint;
  den: bigint;
} {
  const raw = String(rate).trim();
  if (!/^\d+(\.\d+)?$/.test(raw)) {
    throw new Error(`Tarif PPN tidak valid: ${raw}`);
  }
  const [intPart, fracPart = ""] = raw.split(".");
  const paddedFrac = (fracPart + "0000").slice(0, 4);
  const pctScaled = BigInt(intPart) * 10_000n + BigInt(paddedFrac);
  return {
    num: pctScaled,
    den: 1_000_000n, // 100 * 10_000
  };
}

function parseDecimalToScaled(value: string | number, decimals = 4): bigint {
  const raw = String(value).trim();
  if (!/^\d+(\.\d+)?$/.test(raw)) {
    throw new Error(`Angka desimal tidak valid: ${raw}`);
  }
  const [intPart, fracPart = ""] = raw.split(".");
  const paddedFrac = (fracPart + "0".repeat(decimals)).slice(0, decimals);
  const scale = 10n ** BigInt(decimals);
  return BigInt(intPart) * scale + BigInt(paddedFrac);
}

/**
 * Compute exact line amount in integer rupiah: round(qty * unitPrice * (100 - discountPct) / 100)
 */
export function calculateLineAmount(
  qty: string | number,
  unitPrice: number,
  discountPct: string | number = 0
): number {
  const qtyScaled = parseDecimalToScaled(qty, 4); // scale 10^4
  const priceBig = BigInt(Math.trunc(unitPrice));
  const discScaled = parseDecimalToScaled(discountPct, 4); // scale 10^4
  const hundredScaled = 1_000_000n; // 100 * 10^4
  if (discScaled < 0n || discScaled > hundredScaled) {
    throw new Error("Diskon baris harus di antara 0% dan 100%.");
  }
  const netFactorScaled = hundredScaled - discScaled;
  // numerator scale = 10^4 * 10^6 = 10^10
  const numerator = qtyScaled * priceBig * netFactorScaled;
  const denominator = 10_000n * hundredScaled;
  return Number(roundDivHalfUp(numerator, denominator));
}

/**
 * Exact BigInt tax computation per PRD §3.6:
 * - Rounding per document, never per line.
 * - DPP uses rational factor dppNum / dppDen (no floating point).
 * - Non-taxable lines are excluded from DPP, with proportional document discount allocation.
 */
export function calculateTax(
  lines: readonly TaxLineInput[],
  totalDiscount: number,
  config: TaxConfig
): TaxResult {
  let subtotal = 0n;
  let taxableSubtotal = 0n;

  for (const line of lines) {
    const amount = BigInt(Math.trunc(line.amount));
    if (amount < 0n) {
      throw new Error("Jumlah baris tidak boleh negatif.");
    }
    subtotal += amount;
    if (line.taxable) {
      taxableSubtotal += amount;
    }
  }

  const rawDiscount = BigInt(Math.trunc(totalDiscount));
  if (rawDiscount < 0n) {
    throw new Error("Diskon total tidak boleh negatif.");
  }
  const discount = rawDiscount > subtotal ? subtotal : rawDiscount;
  const netDocumentTotal = subtotal - discount;

  if (!config.taxEnabled || taxableSubtotal === 0n) {
    return {
      subtotal: Number(subtotal),
      discount: Number(discount),
      taxableSubtotal: Number(taxableSubtotal),
      taxableNet: 0,
      dpp: 0,
      tax: 0,
      total: Number(netDocumentTotal),
    };
  }

  const dppNum = BigInt(Math.trunc(config.dppNum));
  const dppDen = BigInt(Math.trunc(config.dppDen));
  if (dppNum <= 0n || dppDen <= 0n) {
    throw new Error("Pembilang dan penyebut faktor DPP harus lebih dari 0.");
  }

  const { num: rateNum, den: rateDen } = parseRateToFraction(config.taxRate);

  let taxableDiscount = 0n;
  if (discount > 0n && subtotal > 0n) {
    taxableDiscount =
      taxableSubtotal === subtotal
        ? discount
        : roundDivHalfUp(discount * taxableSubtotal, subtotal);
  }
  const taxableNet =
    taxableSubtotal > taxableDiscount ? taxableSubtotal - taxableDiscount : 0n;

  if (rateNum === 0n || taxableNet === 0n) {
    return {
      subtotal: Number(subtotal),
      discount: Number(discount),
      taxableSubtotal: Number(taxableSubtotal),
      taxableNet: Number(taxableNet),
      dpp: Number(roundDivHalfUp(taxableNet * dppNum, dppDen)),
      tax: 0,
      total: Number(netDocumentTotal),
    };
  }

  if (!config.priceIncludesTax) {
    const dpp = roundDivHalfUp(taxableNet * dppNum, dppDen);
    const tax = roundDivHalfUp(dpp * rateNum, rateDen);
    const total = netDocumentTotal + tax;
    return {
      subtotal: Number(subtotal),
      discount: Number(discount),
      taxableSubtotal: Number(taxableSubtotal),
      taxableNet: Number(taxableNet),
      dpp: Number(dpp),
      tax: Number(tax),
      total: Number(total),
    };
  }

  // Price includes tax:
  // Harga_jual = round(Kena * penyebut / (penyebut + tarif * pembilang))
  //            = round(Kena * dppDen * rateDen / (dppDen * rateDen + rateNum * dppNum))
  const hargaJual = roundDivHalfUp(
    taxableNet * dppDen * rateDen,
    dppDen * rateDen + rateNum * dppNum
  );
  const dpp = roundDivHalfUp(hargaJual * dppNum, dppDen);
  const tax = taxableNet - hargaJual;
  return {
    subtotal: Number(subtotal),
    discount: Number(discount),
    taxableSubtotal: Number(taxableSubtotal),
    taxableNet: Number(taxableNet),
    dpp: Number(dpp),
    tax: Number(tax),
    total: Number(netDocumentTotal),
  };
}
