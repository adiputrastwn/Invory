import { z } from "zod";
import { ROLES } from "@/lib/rbac";

const roleEnum = z.enum(ROLES);

export const createUserSchema = z.object({
  name: z.string().trim().min(1, "Nama wajib diisi").max(150),
  email: z.string().trim().email("Format email tidak valid"),
  password: z.string().min(8, "Password minimal 8 karakter").max(128),
  roles: z.array(roleEnum).min(1, "Pilih minimal satu peran"),
  active: z.boolean().default(true),
});

export const updateUserSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1, "Nama wajib diisi").max(150),
  email: z.string().trim().email("Format email tidak valid"),
  roles: z.array(roleEnum).min(1, "Pilih minimal satu peran"),
  active: z.boolean(),
});

export const adminResetPasswordSchema = z.object({
  id: z.string().min(1),
  newPassword: z.string().min(8, "Password baru minimal 8 karakter").max(128),
});
