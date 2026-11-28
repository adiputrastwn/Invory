import { config } from "dotenv";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";

config({ path: ".env.local" });
config({ path: ".env" });

async function main() {
  const { db, pool } = await import("./index");
  const { accounts, companySettings, users, warehouses } = await import("./schema");

  try {
    await db
      .insert(companySettings)
      .values({
        id: 1,
        name: "PT Invory Demo",
        address: "Jl. Contoh No. 1, Jakarta",
        npwp: "01.234.567.8-901.000",
        phone: "021-555-1234",
        email: "info@invory.local",
        bankAccounts: [
          {
            bankName: "BCA",
            accountNumber: "123-456-7890",
            accountHolder: "PT Invory Demo",
          },
        ],
        defaultTermDays: 30,
        taxEnabled: true,
        taxRate: "12.00",
        dppNum: 11,
        dppDen: 12,
        priceIncludesTax: false,
        signerName: "Direktur Utama",
      })
      .onConflictDoNothing({ target: companySettings.id });

    await db
      .insert(warehouses)
      .values({
        code: "GDG-01",
        name: "Gudang Utama",
        address: "Jl. Gudang No. 3, Jakarta",
        active: true,
      })
      .onConflictDoNothing({ target: warehouses.code });

    const adminEmail = "admin@invory.local";
    const existingAdmin = await db.query.users.findFirst({
      where: eq(users.email, adminEmail),
    });

    if (!existingAdmin) {
      const userId = crypto.randomUUID();
      const passwordHash = await hashPassword("admin12345");

      await db.transaction(async (tx) => {
        await tx.insert(users).values({
          id: userId,
          name: "Administrator",
          email: adminEmail,
          emailVerified: true,
          roles: ["admin"],
          active: true,
        });

        await tx.insert(accounts).values({
          id: crypto.randomUUID(),
          accountId: userId,
          providerId: "credential",
          userId,
          password: passwordHash,
        });
      });
      console.log("Seeded default admin: admin@invory.local / admin12345");
    } else {
      console.log("Default admin already exists:", adminEmail);
    }

    console.log("Database seed completed successfully.");
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
