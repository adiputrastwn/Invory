import { z } from "zod";

export const bankAccountSchema = z.object({
  bankName: z.string().trim().min(1, "Nama bank wajib diisi"),
  accountNumber: z.string().trim().min(1, "Nomor rekening wajib diisi"),
  accountHolder: z.string().trim().min(1, "Nama pemilik rekening wajib diisi"),
});

export const companySettingsSchema = z.object({
  name: z.string().trim().min(1, "Nama perusahaan wajib diisi").max(200),
  address: z.string().trim().max(500).default(""),
  npwp: z.string().trim().max(50).optional().nullable(),
  logo: z
    .string()
    .max(700_000, "Ukuran logo terlalu besar (maksimal 500 KB)")
    .optional()
    .nullable(),
  phone: z.string().trim().max(50).optional().nullable(),
  email: z
    .union([z.literal(""), z.string().trim().email("Format email tidak valid")])
    .optional()
    .nullable(),
  bankAccounts: z.array(bankAccountSchema).default([]),
  defaultTermDays: z.coerce
    .number()
    .int("Termin default harus bilangan bulat")
    .min(0, "Termin default minimal 0 hari")
    .max(365, "Termin default maksimal 365 hari"),
  signerName: z.string().trim().max(150).default(""),
});

export const taxSettingsSchema = z.object({
  taxEnabled: z.boolean(),
  taxRate: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Tarif PPN harus angka maksimal 2 desimal")
    .refine((v) => {
      const n = Number(v);
      return n >= 0 && n <= 100;
    }, "Tarif PPN harus antara 0% sampai 100%"),
  dppNum: z.coerce
    .number()
    .int("Pembilang DPP harus bilangan bulat")
    .positive("Pembilang DPP harus lebih dari 0"),
  dppDen: z.coerce
    .number()
    .int("Penyebut DPP harus bilangan bulat")
    .positive("Penyebut DPP harus lebih dari 0"),
  priceIncludesTax: z.boolean(),
});
