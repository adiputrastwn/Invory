import { z } from "zod";

export const warehouseSchema = z.object({
  code: z.string().trim().min(1, "Kode gudang wajib diisi").max(40),
  name: z.string().trim().min(1, "Nama gudang wajib diisi").max(150),
  address: z.string().trim().max(500).default(""),
  active: z.boolean().default(true),
});

export const updateWarehouseSchema = warehouseSchema.extend({
  id: z.string().uuid(),
});
