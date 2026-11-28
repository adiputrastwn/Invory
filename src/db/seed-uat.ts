import { config } from "dotenv";
import crypto from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";

config({ path: ".env.local" });
config({ path: ".env" });

type UatRole = "admin" | "purchasing" | "sales" | "warehouse" | "finance" | "owner";

async function main() {
  const { db, pool } = await import("./index");
  const {
    accounts,
    companySettings,
    customerPrices,
    customers,
    items,
    itemUnits,
    stockDocLines,
    stockDocs,
    stockMovements,
    suppliers,
    users,
    warehouses,
  } = await import("./schema");
  const { nextDocNumber } = await import("../lib/doc-sequence");
  const { getJakartaDateParts } = await import("../lib/format");
  const { applyStockDeltas } = await import("../lib/stock-ledger");
  const { toBaseQty } = await import("../lib/units");

  try {
    // 1. Pengaturan perusahaan & pajak dasar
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

    // 2. Gudang UAT (GDG-01 & GDG-02)
    await db
      .insert(warehouses)
      .values([
        {
          code: "GDG-01",
          name: "Gudang Utama",
          address: "Jl. Gudang No. 3, Jakarta",
          active: true,
        },
        {
          code: "GDG-02",
          name: "Gudang Cabang",
          address: "Jl. Logistik Raya No. 8, Tangerang",
          active: true,
        },
      ])
      .onConflictDoNothing({ target: warehouses.code });

    const whMain = await db.query.warehouses.findFirst({
      where: eq(warehouses.code, "GDG-01"),
    });
    if (!whMain) {
      throw new Error("Gudang utama GDG-01 gagal ditemukan.");
    }

    // 3. Akun latihan per peran (6 peran)
    const uatUsers: Array<{
      email: string;
      name: string;
      roles: UatRole[];
      password: string;
    }> = [
      {
        email: "admin@invory.local",
        name: "Administrator",
        roles: ["admin"],
        password: "admin12345",
      },
      {
        email: "purchasing@invory.local",
        name: "Staf Pembelian (UAT)",
        roles: ["purchasing"],
        password: "invory12345",
      },
      {
        email: "sales@invory.local",
        name: "Staf Penjualan (UAT)",
        roles: ["sales"],
        password: "invory12345",
      },
      {
        email: "warehouse@invory.local",
        name: "Staf Gudang (UAT)",
        roles: ["warehouse"],
        password: "invory12345",
      },
      {
        email: "finance@invory.local",
        name: "Staf Finance (UAT)",
        roles: ["finance"],
        password: "invory12345",
      },
      {
        email: "owner@invory.local",
        name: "Pemilik Usaha (UAT)",
        roles: ["owner"],
        password: "invory12345",
      },
    ];

    let adminId = "";
    for (const u of uatUsers) {
      const existing = await db.query.users.findFirst({
        where: eq(users.email, u.email),
        columns: { id: true },
      });
      if (existing) {
        if (u.email === "admin@invory.local") adminId = existing.id;
        continue;
      }

      const userId = crypto.randomUUID();
      const passwordHash = await hashPassword(u.password);

      await db.transaction(async (tx) => {
        await tx.insert(users).values({
          id: userId,
          name: u.name,
          email: u.email,
          emailVerified: true,
          roles: u.roles,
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

      if (u.email === "admin@invory.local") adminId = userId;
      console.log(`Seeded UAT user: ${u.email} (${u.roles.join(", ")})`);
    }

    if (!adminId) {
      const adminRow = await db.query.users.findFirst({
        where: eq(users.email, "admin@invory.local"),
        columns: { id: true },
      });
      if (!adminRow) throw new Error("Akun admin@invory.local tidak ditemukan.");
      adminId = adminRow.id;
    }

    // 4. Pemasok & Pelanggan sampel
    await db
      .insert(suppliers)
      .values([
        {
          code: "SUP-001",
          name: "PT Sumber Makmur Jaya",
          address: "Jl. Industri Barat No. 12, Bekasi",
          npwp: "02.111.222.3-404.000",
          termDays: 30,
          contactName: "Budi Santoso",
          contactPhone: "021-8899001",
          contactEmail: "sales@sumbermakmur.example",
          active: true,
        },
        {
          code: "SUP-002",
          name: "CV Mitra Distribusi",
          address: "Jl. Pelabuhan Nusantara No. 5, Jakarta Utara",
          npwp: "02.333.444.5-606.000",
          termDays: 14,
          contactName: "Dewi Lestari",
          contactPhone: "021-7766554",
          contactEmail: "order@mitradistribusi.example",
          active: true,
        },
      ])
      .onConflictDoNothing({ target: suppliers.code });

    await db
      .insert(customers)
      .values([
        {
          code: "PLG-001",
          name: "Toko Maju Bersama",
          shipAddress: "Jl. Pasar Baru No. 18, Jakarta Pusat",
          billAddress: "Jl. Pasar Baru No. 18, Jakarta Pusat",
          npwp: "03.555.666.7-808.000",
          termDays: 30,
          contactName: "Hendra Wijaya",
          contactPhone: "0812-3456-7890",
          contactEmail: "ap@majubersama.example",
          active: true,
        },
        {
          code: "PLG-002",
          name: "CV Cahaya Abadi",
          shipAddress: "Jl. Raya Bogor KM 24, Jakarta Timur",
          billAddress: "Jl. Raya Bogor KM 24, Jakarta Timur",
          npwp: null,
          termDays: 14,
          contactName: "Siti Rahma",
          contactPhone: "0813-9876-5432",
          contactEmail: "finance@cahayaabadi.example",
          active: true,
        },
      ])
      .onConflictDoNothing({ target: customers.code });

    const customerOne = await db.query.customers.findFirst({
      where: eq(customers.code, "PLG-001"),
      columns: { id: true },
    });

    // 5. Barang & Multi-Satuan sampel
    const seedItems: Array<{
      sku: string;
      name: string;
      category: string;
      baseUnit: string;
      minStock: string;
      taxable: boolean;
      units: Array<{
        unit: string;
        factor: string;
        sellPrice: number;
        lastBuyPrice: number;
        isBase: boolean;
      }>;
    }> = [
      {
        sku: "BRG-001",
        name: "Sabun Cair 500ml",
        category: "Kebersihan",
        baseUnit: "pcs",
        minStock: "24",
        taxable: true,
        units: [
          {
            unit: "pcs",
            factor: "1",
            sellPrice: 15000,
            lastBuyPrice: 11000,
            isBase: true,
          },
          {
            unit: "dus",
            factor: "12",
            sellPrice: 175000,
            lastBuyPrice: 130000,
            isBase: false,
          },
          {
            unit: "karton",
            factor: "144",
            sellPrice: 2050000,
            lastBuyPrice: 1500000,
            isBase: false,
          },
        ],
      },
      {
        sku: "BRG-002",
        name: "Minyak Goreng 1L",
        category: "Sembako",
        baseUnit: "botol",
        minStock: "20",
        taxable: true,
        units: [
          {
            unit: "botol",
            factor: "1",
            sellPrice: 18000,
            lastBuyPrice: 14500,
            isBase: true,
          },
          {
            unit: "dus",
            factor: "12",
            sellPrice: 210000,
            lastBuyPrice: 170000,
            isBase: false,
          },
        ],
      },
      {
        sku: "BRG-003",
        name: "Beras Premium 5kg",
        category: "Sembako",
        baseUnit: "karung",
        minStock: "10",
        taxable: false,
        units: [
          {
            unit: "karung",
            factor: "1",
            sellPrice: 72000,
            lastBuyPrice: 64000,
            isBase: true,
          },
        ],
      },
    ];

    const itemIdBySku = new Map<string, string>();
    for (const def of seedItems) {
      let itemRow = await db.query.items.findFirst({
        where: eq(items.sku, def.sku),
        columns: { id: true },
      });

      if (!itemRow) {
        const [inserted] = await db
          .insert(items)
          .values({
            sku: def.sku,
            name: def.name,
            category: def.category,
            baseUnit: def.baseUnit,
            minStock: def.minStock,
            taxable: def.taxable,
            active: true,
          })
          .returning({ id: items.id });
        itemRow = inserted;
      }

      itemIdBySku.set(def.sku, itemRow.id);

      await db
        .insert(itemUnits)
        .values(
          def.units.map((u) => ({
            itemId: itemRow.id,
            unit: u.unit,
            factor: u.factor,
            sellPrice: u.sellPrice,
            lastBuyPrice: u.lastBuyPrice,
            isBase: u.isBase,
          }))
        )
        .onConflictDoNothing({ target: [itemUnits.itemId, itemUnits.unit] });
    }

    // 6. Harga khusus pelanggan (AB-9)
    const brg001Id = itemIdBySku.get("BRG-001");
    if (customerOne && brg001Id) {
      await db
        .insert(customerPrices)
        .values({
          customerId: customerOne.id,
          itemId: brg001Id,
          unit: "dus",
          price: 168000,
        })
        .onConflictDoNothing({
          target: [
            customerPrices.customerId,
            customerPrices.itemId,
            customerPrices.unit,
          ],
        });
    }

    // 7. Saldo awal stok (idempoten: hanya dibuat bila belum ada mutasi untuk SKU latihan)
    const seededItemIds = Array.from(itemIdBySku.values());
    const existingMovements =
      seededItemIds.length > 0
        ? await db.query.stockMovements.findMany({
            where: inArray(stockMovements.itemId, seededItemIds),
            columns: { id: true },
            limit: 1,
          })
        : [];

    if (existingMovements.length === 0 && seededItemIds.length === 3) {
      const { isoDate: todayIso } = getJakartaDateParts();
      const openingLines = [
        {
          itemId: itemIdBySku.get("BRG-001")!,
          unit: "karton",
          qty: "2",
          factor: "144",
          cost: 1500000,
        },
        {
          itemId: itemIdBySku.get("BRG-002")!,
          unit: "dus",
          qty: "5",
          factor: "12",
          cost: 170000,
        },
        {
          itemId: itemIdBySku.get("BRG-003")!,
          unit: "karung",
          qty: "20",
          factor: "1",
          cost: 64000,
        },
      ];

      await db.transaction(async (tx) => {
        const docNumber = await nextDocNumber(tx, "BM", todayIso);
        const [doc] = await tx
          .insert(stockDocs)
          .values({
            type: "IN",
            number: docNumber,
            date: todayIso,
            warehouseId: whMain.id,
            status: "posted",
            reason: "Saldo awal latihan UAT",
            note: "Dibuat otomatis oleh pnpm db:seed:uat",
            createdBy: adminId,
            postedBy: adminId,
            postedAt: new Date(),
          })
          .returning({ id: stockDocs.id });

        const lineValues = openingLines.map((line) => ({
          docId: doc.id,
          itemId: line.itemId,
          unit: line.unit,
          qty: line.qty,
          factor: line.factor,
          baseQty: toBaseQty(line.qty, line.factor),
          cost: line.cost,
        }));

        await tx.insert(stockDocLines).values(lineValues);

        await applyStockDeltas(
          tx,
          lineValues.map((line) => ({
            itemId: line.itemId,
            warehouseId: whMain.id,
            deltaBaseQty: line.baseQty,
            sourceType: "IN",
            sourceId: doc.id,
            movementDate: todayIso,
            userId: adminId,
          }))
        );

        console.log(`Seeded UAT opening stock document: ${docNumber}`);
      });
    } else {
      console.log("UAT opening stock skipped (existing stock movements found).");
    }

    console.log("UAT seed completed successfully.");
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("UAT seed failed:", err);
  process.exit(1);
});
