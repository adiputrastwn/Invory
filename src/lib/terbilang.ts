const WORDS = [
  "",
  "satu",
  "dua",
  "tiga",
  "empat",
  "lima",
  "enam",
  "tujuh",
  "delapan",
  "sembilan",
  "sepuluh",
  "sebelas",
];

function terbilangBigInt(n: bigint): string {
  if (n === 0n) return "nol";
  if (n < 0n) return `minus ${terbilangBigInt(-n)}`;

  if (n < 12n) {
    return WORDS[Number(n)];
  }
  if (n < 20n) {
    return `${terbilangBigInt(n - 10n)} belas`;
  }
  if (n < 100n) {
    const tens = WORDS[Number(n / 10n)];
    const rem = n % 10n;
    return rem !== 0n ? `${tens} puluh ${terbilangBigInt(rem)}` : `${tens} puluh`;
  }
  if (n < 200n) {
    const rem = n % 100n;
    return rem !== 0n ? `seratus ${terbilangBigInt(rem)}` : "seratus";
  }
  if (n < 1000n) {
    const hundreds = WORDS[Number(n / 100n)];
    const rem = n % 100n;
    return rem !== 0n
      ? `${hundreds} ratus ${terbilangBigInt(rem)}`
      : `${hundreds} ratus`;
  }
  if (n < 2000n) {
    const rem = n % 1000n;
    return rem !== 0n ? `seribu ${terbilangBigInt(rem)}` : "seribu";
  }
  if (n < 1_000_000n) {
    const rem = n % 1000n;
    return rem !== 0n
      ? `${terbilangBigInt(n / 1000n)} ribu ${terbilangBigInt(rem)}`
      : `${terbilangBigInt(n / 1000n)} ribu`;
  }
  if (n < 1_000_000_000n) {
    const rem = n % 1_000_000n;
    return rem !== 0n
      ? `${terbilangBigInt(n / 1_000_000n)} juta ${terbilangBigInt(rem)}`
      : `${terbilangBigInt(n / 1_000_000n)} juta`;
  }
  if (n < 1_000_000_000_000n) {
    const rem = n % 1_000_000_000n;
    return rem !== 0n
      ? `${terbilangBigInt(n / 1_000_000_000n)} miliar ${terbilangBigInt(rem)}`
      : `${terbilangBigInt(n / 1_000_000_000n)} miliar`;
  }

  const rem = n % 1_000_000_000_000n;
  return rem !== 0n
    ? `${terbilangBigInt(n / 1_000_000_000_000n)} triliun ${terbilangBigInt(rem)}`
    : `${terbilangBigInt(n / 1_000_000_000_000n)} triliun`;
}

export function terbilang(value: number | bigint): string {
  const n = typeof value === "bigint" ? value : BigInt(Math.trunc(value));
  return terbilangBigInt(n).trim();
}

export function terbilangRupiah(value: number | bigint): string {
  const words = terbilang(value);
  const capitalized = words.charAt(0).toUpperCase() + words.slice(1);
  return `${capitalized} rupiah`;
}
