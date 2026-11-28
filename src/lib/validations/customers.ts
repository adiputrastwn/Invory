import { z } from "zod";

export const customerSchema = z.object({
  code: z.string().trim().min(1, "Kode pelanggan wajib diisi").max(40),
  name: z.string().trim().min(1, "Nama pelanggan wajib diisi").max(200),
  shipAddress: z.string().trim().max(500).default(""),
  billAddress: z.string().trim().max(500).default(""),
  npwp: z.string().trim().max(50).optional().nullable(),
  termDays: z.coerce
    .number()
    .int("Termin harus bilangan bulat")
    .min(0, "Termin minimal 0 hari")
    .max(365, "Termin maksimal 365 hari"),
  contactName: z.string().trim().max(150).default(""),
  contactPhone: z.string().trim().max(50).default(""),
  contactEmail: z
    .union([z.literal(""), z.string().trim().email("Format email tidak valid")])
    .default(""),
  active: z.boolean().default(true),
});

export const updateCustomerSchema = customerSchema.extend({
  id: z.string().uuid(),
});

export const customerPriceSchema = z.object({
  customerId: z.string().uuid(),
  itemId: z.string().uuid("Pilih barang"),
  unit: z.string().trim().min(1, "Pilih satuan"),
  price: z.coerce
    .number()
    .int("Harga harus rupiah bulat")
    .min(0, "Harga tidak boleh negatif"),
});
