import { z } from "zod";

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const positiveQtyString = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,4})?$/, "Kuantitas harus angka positif (maks 4 desimal)")
  .refine((v) => Number(v) > 0, "Kuantitas harus lebih dari 0");

const discountPctString = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,2})?$/, "Diskon % harus angka 0–100 (maks 2 desimal)")
  .refine((v) => {
    const n = Number(v);
    return n >= 0 && n <= 100;
  }, "Diskon baris harus antara 0% sampai 100%");

const nonNegRupiah = z.coerce
  .number()
  .int("Nominal harus rupiah bulat")
  .min(0, "Nominal tidak boleh negatif");

export const poLineInputSchema = z.object({
  itemId: z.string().uuid("Pilih barang"),
  unit: z.string().trim().min(1, "Pilih satuan"),
  qty: positiveQtyString,
  price: nonNegRupiah,
  discountPct: discountPctString.default("0"),
});

export const poDraftSchema = z.object({
  id: z.string().uuid().optional(),
  version: z.coerce.number().int().positive().optional(),
  date: z.string().trim().regex(isoDateRegex, "Tanggal PO tidak valid (YYYY-MM-DD)"),
  expectedDate: z
    .union([
      z.literal(""),
      z.string().trim().regex(isoDateRegex, "Perkiraan datang tidak valid"),
    ])
    .optional()
    .nullable(),
  supplierId: z.string().uuid("Pilih pemasok"),
  warehouseId: z.string().uuid("Pilih gudang tujuan"),
  taxEnabled: z.boolean().optional(),
  discount: nonNegRupiah.default(0),
  note: z.string().trim().max(500).default(""),
  lines: z.array(poLineInputSchema).min(1, "Tambahkan minimal 1 baris barang"),
});

export const poVersionSchema = z.object({
  id: z.string().uuid(),
  version: z.coerce.number().int().positive(),
});

export const poReasonSchema = z.object({
  id: z.string().uuid(),
  version: z.coerce.number().int().positive(),
  reason: z.string().trim().min(1, "Alasan wajib diisi").max(300),
});

export const grLineInputSchema = z.object({
  poLineId: z.string().uuid("Baris PO tidak valid"),
  unit: z.string().trim().min(1, "Pilih satuan"),
  qty: positiveQtyString,
  cost: nonNegRupiah.default(0),
});

export const grDraftSchema = z.object({
  id: z.string().uuid().optional(),
  version: z.coerce.number().int().positive().optional(),
  poId: z.string().uuid("Pilih Purchase Order"),
  date: z.string().trim().regex(isoDateRegex, "Tanggal penerimaan tidak valid"),
  note: z.string().trim().max(500).default(""),
  lines: z.array(grLineInputSchema).min(1, "Masukkan minimal 1 baris barang diterima"),
});
