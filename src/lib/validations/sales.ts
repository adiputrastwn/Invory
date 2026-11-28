import { z } from "zod";

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const positiveQtyString = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,4})?$/, "Kuantitas harus angka positif (maks 4 desimal)")
  .refine((v) => Number(v) > 0, "Kuantitas harus lebih dari 0");

const nonNegRupiah = z.coerce
  .number()
  .int("Harga harus rupiah bulat")
  .min(0, "Harga tidak boleh negatif");

const discountPctString = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,2})?$/, "Diskon % harus angka 0–100 (maks 2 desimal)")
  .refine((v) => {
    const n = Number(v);
    return n >= 0 && n <= 100;
  }, "Diskon baris harus antara 0% sampai 100%");

export const doLineInputSchema = z.object({
  itemId: z.string().uuid("Pilih barang"),
  unit: z.string().trim().min(1, "Pilih satuan"),
  qty: positiveQtyString,
  price: nonNegRupiah,
});

export const doDraftSchema = z.object({
  id: z.string().uuid().optional(),
  version: z.coerce.number().int().positive().optional(),
  customerId: z.string().uuid("Pilih pelanggan"),
  warehouseId: z.string().uuid("Pilih gudang asal"),
  date: z
    .string()
    .trim()
    .regex(isoDateRegex, "Tanggal Surat Jalan tidak valid (YYYY-MM-DD)"),
  shipAddress: z.string().trim().min(1, "Alamat kirim wajib diisi.").max(500),
  driver: z.string().trim().max(120).default(""),
  vehicle: z.string().trim().max(80).default(""),
  customerPoRef: z.string().trim().max(100).default(""),
  note: z.string().trim().max(500).default(""),
  lines: z.array(doLineInputSchema).min(1, "Tambahkan minimal 1 baris barang"),
});

export const doVersionSchema = z.object({
  id: z.string().uuid(),
  version: z.coerce.number().int().positive(),
});

export const deliverDoSchema = z.object({
  id: z.string().uuid(),
  version: z.coerce.number().int().positive(),
  deliveredDate: z
    .string()
    .trim()
    .regex(isoDateRegex, "Tanggal terima tidak valid (YYYY-MM-DD)"),
  receivedBy: z
    .string()
    .trim()
    .min(2, "Nama penerima wajib diisi (minimal 2 karakter).")
    .max(120),
});

export const cancelDoSchema = z.object({
  id: z.string().uuid(),
  version: z.coerce.number().int().positive(),
  reason: z
    .string()
    .trim()
    .min(3, "Alasan pembatalan wajib diisi (minimal 3 karakter).")
    .max(300),
});

export const invoiceLineInputSchema = z.object({
  doLineId: z.string().uuid().optional().nullable(),
  itemId: z.string().uuid().optional().nullable(),
  description: z
    .string()
    .trim()
    .min(1, "Deskripsi baris wajib diisi")
    .max(300),
  unit: z.string().trim().min(1, "Satuan wajib diisi").max(40),
  qty: positiveQtyString,
  price: nonNegRupiah,
  discountPct: discountPctString.default("0"),
  taxable: z.boolean().default(true),
});

export const invoiceDraftSchema = z.object({
  id: z.string().uuid().optional(),
  version: z.coerce.number().int().positive().optional(),
  customerId: z.string().uuid("Pilih pelanggan"),
  date: z
    .string()
    .trim()
    .regex(isoDateRegex, "Tanggal invoice tidak valid (YYYY-MM-DD)"),
  dueDate: z
    .union([
      z.literal(""),
      z.string().trim().regex(isoDateRegex, "Tanggal jatuh tempo tidak valid"),
    ])
    .optional()
    .nullable(),
  taxEnabled: z.boolean().optional(),
  discount: nonNegRupiah.default(0),
  note: z.string().trim().max(500).default(""),
  lines: z.array(invoiceLineInputSchema).min(1, "Tambahkan minimal 1 baris invoice"),
});

export const invoiceVersionSchema = z.object({
  id: z.string().uuid(),
  version: z.coerce.number().int().positive(),
});

export const cancelInvoiceSchema = z.object({
  id: z.string().uuid(),
  version: z.coerce.number().int().positive(),
  reason: z
    .string()
    .trim()
    .min(3, "Alasan pembatalan wajib diisi (minimal 3 karakter).")
    .max(300),
});

export const recordPaymentSchema = z.object({
  invoiceId: z.string().uuid("Pilih invoice"),
  date: z
    .string()
    .trim()
    .regex(isoDateRegex, "Tanggal pembayaran tidak valid (YYYY-MM-DD)"),
  amount: z.coerce
    .number()
    .int("Nominal harus rupiah bulat")
    .min(1, "Nominal pembayaran minimal Rp 1"),
  method: z.enum(["transfer", "tunai", "giro"]),
  reference: z.string().trim().max(120).default(""),
  note: z.string().trim().max(500).default(""),
});
