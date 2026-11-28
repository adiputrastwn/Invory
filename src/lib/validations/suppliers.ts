import { z } from "zod";

export const supplierSchema = z.object({
  code: z.string().trim().min(1, "Kode pemasok wajib diisi").max(40),
  name: z.string().trim().min(1, "Nama pemasok wajib diisi").max(200),
  address: z.string().trim().max(500).default(""),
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

export const updateSupplierSchema = supplierSchema.extend({
  id: z.string().uuid(),
});
