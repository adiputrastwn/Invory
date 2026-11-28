import { z } from "zod";

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const positiveQtyString = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,4})?$/, "Kuantitas harus angka positif (maks 4 desimal)")
  .refine((v) => Number(v) > 0, "Kuantitas harus lebih dari 0");

const nonNegQtyString = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,4})?$/, "Kuantitas harus angka >= 0 (maks 4 desimal)");

const nonNegCost = z.coerce
  .number()
  .int("Harga pokok harus rupiah bulat")
  .min(0, "Harga pokok tidak boleh negatif");

export const stockInLineInputSchema = z.object({
  itemId: z.string().uuid("Pilih barang"),
  unit: z.string().trim().min(1, "Pilih satuan"),
  qty: positiveQtyString,
  cost: nonNegCost.default(0),
});

export const stockInDraftSchema = z.object({
  id: z.string().uuid().optional(),
  version: z.coerce.number().int().positive().optional(),
  date: z.string().trim().regex(isoDateRegex, "Tanggal tidak valid (YYYY-MM-DD)"),
  warehouseId: z.string().uuid("Pilih gudang tujuan"),
  supplierId: z.string().uuid().optional().nullable(),
  reason: z.string().trim().min(1, "Alasan barang masuk wajib diisi").max(200),
  note: z.string().trim().max(500).default(""),
  lines: z.array(stockInLineInputSchema).min(1, "Tambahkan minimal 1 baris barang"),
});

export const stockTransferLineInputSchema = z.object({
  itemId: z.string().uuid("Pilih barang"),
  unit: z.string().trim().min(1, "Pilih satuan"),
  qty: positiveQtyString,
});

export const stockTransferDraftSchema = z
  .object({
    id: z.string().uuid().optional(),
    version: z.coerce.number().int().positive().optional(),
    date: z.string().trim().regex(isoDateRegex, "Tanggal tidak valid (YYYY-MM-DD)"),
    warehouseId: z.string().uuid("Pilih gudang asal"),
    toWarehouseId: z.string().uuid("Pilih gudang tujuan"),
    note: z.string().trim().max(500).default(""),
    lines: z
      .array(stockTransferLineInputSchema)
      .min(1, "Tambahkan minimal 1 baris barang"),
  })
  .refine((d) => d.warehouseId !== d.toWarehouseId, {
    message: "Gudang asal dan gudang tujuan tidak boleh sama",
    path: ["toWarehouseId"],
  });

export const opnameCountEntrySchema = z.object({
  unit: z.string().trim().min(1),
  qty: nonNegQtyString,
});

export const stockOpnameLineInputSchema = z.object({
  itemId: z.string().uuid("Pilih barang"),
  counts: z
    .array(opnameCountEntrySchema)
    .min(1, "Masukkan minimal satu hitungan satuan"),
});

export const stockOpnameDraftSchema = z
  .object({
    id: z.string().uuid().optional(),
    version: z.coerce.number().int().positive().optional(),
    date: z.string().trim().regex(isoDateRegex, "Tanggal tidak valid (YYYY-MM-DD)"),
    warehouseId: z.string().uuid("Pilih gudang"),
    reason: z.string().trim().min(1, "Alasan penyesuaian/opname wajib diisi").max(200),
    note: z.string().trim().max(500).default(""),
    lines: z
      .array(stockOpnameLineInputSchema)
      .min(1, "Tambahkan minimal 1 barang untuk opname"),
  })
  .refine(
    (d) => new Set(d.lines.map((l) => l.itemId)).size === d.lines.length,
    {
      message: "Setiap barang hanya boleh muncul satu kali dalam satu dokumen opname",
      path: ["lines"],
    }
  );

export const postStockDocSchema = z.object({
  id: z.string().uuid(),
  version: z.coerce.number().int().positive(),
});

export const cancelStockDocSchema = z.object({
  id: z.string().uuid(),
  reason: z.string().trim().min(1, "Alasan pembatalan wajib diisi").max(300),
});
