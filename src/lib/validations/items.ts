import { z } from "zod";

const positiveDecimalString = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,4})?$/, "Harus angka positif (maksimal 4 desimal)")
  .refine((v) => Number(v) > 0, "Nilai harus lebih dari 0");

const nonNegDecimalString = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,4})?$/, "Harus angka >= 0 (maksimal 4 desimal)");

const nonNegInt = z.coerce
  .number()
  .int("Harga harus rupiah bulat")
  .min(0, "Harga tidak boleh negatif");

export const extraUnitInputSchema = z.object({
  unit: z.string().trim().min(1, "Nama satuan wajib diisi").max(40),
  factor: positiveDecimalString,
  sellPrice: nonNegInt,
  lastBuyPrice: nonNegInt,
});

export const createItemSchema = z.object({
  sku: z.string().trim().min(1, "SKU wajib diisi").max(60),
  name: z.string().trim().min(1, "Nama barang wajib diisi").max(200),
  category: z.string().trim().max(100).default(""),
  baseUnit: z.string().trim().min(1, "Satuan dasar wajib diisi").max(40),
  minStock: nonNegDecimalString.default("0"),
  taxable: z.boolean().default(true),
  active: z.boolean().default(true),
  baseSellPrice: nonNegInt.default(0),
  baseLastBuyPrice: nonNegInt.default(0),
  extraUnits: z.array(extraUnitInputSchema).default([]),
});

export const updateItemSchema = z.object({
  id: z.string().uuid(),
  sku: z.string().trim().min(1, "SKU wajib diisi").max(60),
  name: z.string().trim().min(1, "Nama barang wajib diisi").max(200),
  category: z.string().trim().max(100).default(""),
  minStock: nonNegDecimalString.default("0"),
  taxable: z.boolean(),
  active: z.boolean(),
});

export const addItemUnitSchema = z.object({
  itemId: z.string().uuid(),
  unit: z.string().trim().min(1, "Nama satuan wajib diisi").max(40),
  factor: positiveDecimalString,
  sellPrice: nonNegInt,
  lastBuyPrice: nonNegInt,
});

export const updateItemUnitSchema = z.object({
  id: z.string().uuid(),
  itemId: z.string().uuid(),
  factor: positiveDecimalString,
  sellPrice: nonNegInt,
  lastBuyPrice: nonNegInt,
});
