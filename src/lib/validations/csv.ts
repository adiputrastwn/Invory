import { z } from "zod";

const nonNegDecimal = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,4})?$/, "Harus angka >= 0 (maks 4 desimal)");

const positiveDecimal = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,4})?$/, "Harus angka positif (maks 4 desimal)")
  .refine((v) => Number(v) > 0, "Nilai harus lebih dari 0");

export function parseCsvBoolean(raw: string): boolean | null {
  const v = raw.trim().toLowerCase();
  if (["ya", "yes", "true", "1", "y"].includes(v)) return true;
  if (["tidak", "no", "false", "0", "n"].includes(v)) return false;
  return null;
}

export const itemCsvRowSchema = z.object({
  sku: z.string().trim().min(1, "SKU wajib diisi"),
  name: z.string().trim().min(1, "Nama barang wajib diisi"),
  category: z.string().trim().default(""),
  base_unit: z.string().trim().min(1, "Satuan dasar wajib diisi"),
  min_stock: nonNegDecimal.default("0"),
  taxable: z.boolean(),
  unit: z.string().trim().min(1, "Satuan wajib diisi"),
  factor: positiveDecimal,
  sell_price: z.coerce.number().int("Harga jual harus bulat").min(0),
  last_buy_price: z.coerce.number().int("Harga beli harus bulat").min(0),
});

export const openingStockCsvRowSchema = z.object({
  warehouse_code: z.string().trim().min(1, "Kode gudang wajib diisi"),
  sku: z.string().trim().min(1, "SKU wajib diisi"),
  unit: z.string().trim().min(1, "Satuan wajib diisi"),
  qty: positiveDecimal,
  cost: z.coerce.number().int("Harga pokok harus bulat").min(0),
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus format YYYY-MM-DD"),
});

export const customerPriceCsvRowSchema = z.object({
  customer_code: z.string().trim().min(1, "Kode pelanggan wajib diisi"),
  sku: z.string().trim().min(1, "SKU wajib diisi"),
  unit: z.string().trim().min(1, "Satuan wajib diisi"),
  price: z.coerce.number().int("Harga khusus harus bulat").min(0),
});
