"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  customerPrices,
  customers,
  items,
  itemUnits,
  stockDocLines,
  stockDocs,
  stockMovements,
  warehouses,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import {
  requireAnyPermission,
  requirePermission,
  toActionError,
  type ActionResult,
} from "@/lib/auth-guard";
import { parseCsv } from "@/lib/csv";
import { nextDocNumber } from "@/lib/doc-sequence";
import { getJakartaDateParts } from "@/lib/format";
import { toBaseQty, toScaledInt } from "@/lib/units";
import { isItemUnitUsed } from "@/lib/usage-checks";
import {
  customerPriceCsvRowSchema,
  itemCsvRowSchema,
  openingStockCsvRowSchema,
  parseCsvBoolean,
} from "@/lib/validations/csv";

export type CsvRowError = {
  row: number;
  message: string;
};

export type ItemCsvPreviewRow = {
  row: number;
  sku: string;
  name: string;
  category: string;
  baseUnit: string;
  minStock: string;
  taxable: boolean;
  unit: string;
  factor: string;
  sellPrice: number;
  lastBuyPrice: number;
  action: "Baru" | "Perbarui";
};

export type OpeningStockCsvPreviewRow = {
  row: number;
  warehouseCode: string;
  warehouseName: string;
  sku: string;
  itemName: string;
  unit: string;
  qty: string;
  factor: string;
  baseQty: string;
  baseUnit: string;
  cost: number;
  date: string;
};

export type CustomerPriceCsvPreviewRow = {
  row: number;
  customerCode: string;
  customerName: string;
  sku: string;
  itemName: string;
  unit: string;
  price: number;
};

async function validateItemsCsv(csvText: string) {
  const parsed = parseCsv(csvText);
  const requiredHeaders = [
    "sku",
    "name",
    "base_unit",
    "taxable",
    "unit",
    "factor",
    "sell_price",
  ];
  const missingHeaders = requiredHeaders.filter(
    (h) => !parsed.headers.includes(h)
  );
  if (missingHeaders.length > 0) {
    return {
      rows: [] as ItemCsvPreviewRow[],
      errors: [
        {
          row: 1,
          message: `Header CSV wajib belum lengkap: ${missingHeaders.join(", ")}`,
        },
      ],
    };
  }

  if (parsed.rows.length === 0) {
    return {
      rows: [] as ItemCsvPreviewRow[],
      errors: [{ row: 1, message: "File CSV tidak memiliki baris data." }],
    };
  }

  const allSkus = Array.from(
    new Set(parsed.rows.map((r) => (r.sku ?? "").trim().toUpperCase()).filter(Boolean))
  );

  const existingItems =
    allSkus.length > 0
      ? await db.query.items.findMany({
          where: inArray(items.sku, allSkus),
          with: { units: true },
        })
      : [];
  const itemBySku = new Map(existingItems.map((i) => [i.sku, i]));

  const seenSkuBase = new Map<string, { name: string; baseUnit: string; taxable: boolean }>();
  const seenSkuUnits = new Set<string>();
  const errors: CsvRowError[] = [];
  const preview: ItemCsvPreviewRow[] = [];

  for (let idx = 0; idx < parsed.rows.length; idx++) {
    const raw = parsed.rows[idx];
    const rowNo = idx + 2;

    const taxableVal = parseCsvBoolean(raw.taxable ?? "");
    if (taxableVal === null) {
      errors.push({
        row: rowNo,
        message: `Nilai kolom taxable "${raw.taxable ?? ""}" tidak valid (gunakan ya/tidak).`,
      });
      continue;
    }

    const rowResult = itemCsvRowSchema.safeParse({
      sku: raw.sku ?? "",
      name: raw.name ?? "",
      category: raw.category ?? "",
      base_unit: raw.base_unit ?? "",
      min_stock: raw.min_stock?.trim() ? raw.min_stock : "0",
      taxable: taxableVal,
      unit: raw.unit ?? "",
      factor: raw.factor ?? "",
      sell_price: raw.sell_price?.trim() ? raw.sell_price : "0",
      last_buy_price: raw.last_buy_price?.trim() ? raw.last_buy_price : "0",
    });

    if (!rowResult.success) {
      errors.push({
        row: rowNo,
        message: rowResult.error.issues[0]?.message ?? "Baris tidak valid.",
      });
      continue;
    }

    const v = rowResult.data;
    const sku = v.sku.toUpperCase();
    const skuUnitKey = `${sku}::${v.unit.toLowerCase()}`;
    if (seenSkuUnits.has(skuUnitKey)) {
      errors.push({
        row: rowNo,
        message: `Duplikat kombinasi SKU "${sku}" dan satuan "${v.unit}" dalam file.`,
      });
      continue;
    }
    seenSkuUnits.add(skuUnitKey);

    if (
      v.unit.toLowerCase() === v.base_unit.toLowerCase() &&
      toScaledInt(v.factor) !== 10_000n
    ) {
      errors.push({
        row: rowNo,
        message: `Satuan dasar "${v.base_unit}" wajib memiliki faktor konversi = 1.`,
      });
      continue;
    }

    const prevMeta = seenSkuBase.get(sku);
    if (prevMeta) {
      if (
        prevMeta.baseUnit.toLowerCase() !== v.base_unit.toLowerCase() ||
        prevMeta.name !== v.name ||
        prevMeta.taxable !== v.taxable
      ) {
        errors.push({
          row: rowNo,
          message: `SKU "${sku}" memiliki nama/satuan dasar/taxable berbeda antar baris.`,
        });
        continue;
      }
    } else {
      seenSkuBase.set(sku, {
        name: v.name,
        baseUnit: v.base_unit,
        taxable: v.taxable,
      });
    }

    const existing = itemBySku.get(sku);
    if (existing) {
      if (existing.baseUnit.toLowerCase() !== v.base_unit.toLowerCase()) {
        errors.push({
          row: rowNo,
          message: `SKU "${sku}" sudah ada dengan satuan dasar "${existing.baseUnit}", tidak cocok dengan "${v.base_unit}".`,
        });
        continue;
      }

      const existingUnit = existing.units.find(
        (u) => u.unit.toLowerCase() === v.unit.toLowerCase()
      );
      if (
        existingUnit &&
        toScaledInt(existingUnit.factor) !== toScaledInt(v.factor) &&
        (await isItemUnitUsed(existing.id, existingUnit.unit))
      ) {
        errors.push({
          row: rowNo,
          message: `Faktor satuan "${existingUnit.unit}" pada SKU "${sku}" tidak dapat diubah karena sudah dipakai di transaksi (M-7).`,
        });
        continue;
      }
    }

    preview.push({
      row: rowNo,
      sku,
      name: v.name,
      category: v.category,
      baseUnit: v.base_unit,
      minStock: v.min_stock,
      taxable: v.taxable,
      unit: v.unit,
      factor: v.factor,
      sellPrice: v.sell_price,
      lastBuyPrice: v.last_buy_price,
      action: existing ? "Perbarui" : "Baru",
    });
  }

  return { rows: preview, errors };
}

export async function previewItemsImportAction(csvText: string): Promise<
  ActionResult<{ rows: ItemCsvPreviewRow[]; errors: CsvRowError[] }>
> {
  try {
    await requirePermission("master.import_csv");
    const result = await validateItemsCsv(csvText);
    return { ok: true, data: result };
  } catch (err) {
    return toActionError(err);
  }
}

export async function commitItemsImportAction(csvText: string): Promise<
  ActionResult<{ createdItems: number; updatedItems: number; unitRows: number }>
> {
  try {
    const actor = await requirePermission("master.import_csv");
    const { rows, errors } = await validateItemsCsv(csvText);
    if (errors.length > 0) {
      return {
        ok: false,
        error: `Impor dibatalkan karena ada ${errors.length} baris bermasalah (baris ${errors[0].row}: ${errors[0].message}).`,
      };
    }

    const grouped = new Map<string, ItemCsvPreviewRow[]>();
    for (const r of rows) {
      const list = grouped.get(r.sku) ?? [];
      list.push(r);
      grouped.set(r.sku, list);
    }

    let createdItems = 0;
    let updatedItems = 0;
    let unitRows = 0;

    await db.transaction(async (tx) => {
      for (const [sku, groupRows] of grouped.entries()) {
        const first = groupRows[0];
        let itemRow = await tx.query.items.findFirst({
          where: eq(items.sku, sku),
          with: { units: true },
        });

        if (!itemRow) {
          const [inserted] = await tx
            .insert(items)
            .values({
              sku,
              name: first.name,
              category: first.category,
              baseUnit: first.baseUnit,
              minStock: first.minStock,
              taxable: first.taxable,
              active: true,
            })
            .returning();

          await tx.insert(itemUnits).values({
            itemId: inserted.id,
            unit: first.baseUnit,
            factor: "1",
            sellPrice: 0,
            lastBuyPrice: 0,
            isBase: true,
          });

          itemRow = {
            ...inserted,
            units: [
              {
                id: "",
                itemId: inserted.id,
                unit: first.baseUnit,
                factor: "1",
                sellPrice: 0,
                lastBuyPrice: 0,
                isBase: true,
              },
            ],
          };
          createdItems++;
        } else {
          await tx
            .update(items)
            .set({
              name: first.name,
              category: first.category,
              minStock: first.minStock,
              taxable: first.taxable,
              updatedAt: new Date(),
            })
            .where(eq(items.id, itemRow.id));
          updatedItems++;
        }

        for (const r of groupRows) {
          const existingUnit = itemRow.units.find(
            (u) => u.unit.toLowerCase() === r.unit.toLowerCase()
          );
          if (existingUnit) {
            await tx
              .update(itemUnits)
              .set({
                factor: existingUnit.isBase ? "1" : r.factor,
                sellPrice: r.sellPrice,
                lastBuyPrice: r.lastBuyPrice,
              })
              .where(
                and(
                  eq(itemUnits.itemId, itemRow.id),
                  eq(itemUnits.unit, existingUnit.unit)
                )
              );
          } else {
            await tx.insert(itemUnits).values({
              itemId: itemRow.id,
              unit: r.unit,
              factor: r.factor,
              sellPrice: r.sellPrice,
              lastBuyPrice: r.lastBuyPrice,
              isBase: r.unit.toLowerCase() === itemRow.baseUnit.toLowerCase(),
            });
          }
          unitRows++;
        }
      }

      await recordAudit(tx, {
        userId: actor.id,
        action: "csv_import_items",
        entity: "items",
        entityId: "bulk",
        data: { createdItems, updatedItems, unitRows },
      });
    });

    revalidatePath("/master/barang");
    revalidatePath("/");
    return {
      ok: true,
      data: { createdItems, updatedItems, unitRows },
      message: `Impor selesai: ${createdItems} barang baru, ${updatedItems} barang diperbarui, ${unitRows} baris satuan diproses.`,
    };
  } catch (err) {
    return toActionError(err);
  }
}

async function validateOpeningStockCsv(csvText: string) {
  const parsed = parseCsv(csvText);
  const requiredHeaders = ["warehouse_code", "sku", "unit", "qty", "cost", "date"];
  const missingHeaders = requiredHeaders.filter(
    (h) => !parsed.headers.includes(h)
  );
  if (missingHeaders.length > 0) {
    return {
      rows: [] as OpeningStockCsvPreviewRow[],
      errors: [
        {
          row: 1,
          message: `Header CSV wajib belum lengkap: ${missingHeaders.join(", ")}`,
        },
      ],
    };
  }

  if (parsed.rows.length === 0) {
    return {
      rows: [] as OpeningStockCsvPreviewRow[],
      errors: [{ row: 1, message: "File CSV tidak memiliki baris data." }],
    };
  }

  const whCodes = Array.from(
    new Set(
      parsed.rows.map((r) => (r.warehouse_code ?? "").trim().toUpperCase()).filter(Boolean)
    )
  );
  const skus = Array.from(
    new Set(parsed.rows.map((r) => (r.sku ?? "").trim().toUpperCase()).filter(Boolean))
  );

  const [whList, itemList] = await Promise.all([
    whCodes.length > 0
      ? db.query.warehouses.findMany({ where: inArray(warehouses.code, whCodes) })
      : Promise.resolve([]),
    skus.length > 0
      ? db.query.items.findMany({
          where: inArray(items.sku, skus),
          with: { units: true },
        })
      : Promise.resolve([]),
  ]);

  const whByCode = new Map(whList.map((w) => [w.code, w]));
  const itemBySku = new Map(itemList.map((i) => [i.sku, i]));

  const preview: OpeningStockCsvPreviewRow[] = [];
  const errors: CsvRowError[] = [];

  for (let idx = 0; idx < parsed.rows.length; idx++) {
    const raw = parsed.rows[idx];
    const rowNo = idx + 2;

    const rowResult = openingStockCsvRowSchema.safeParse({
      warehouse_code: raw.warehouse_code ?? "",
      sku: raw.sku ?? "",
      unit: raw.unit ?? "",
      qty: raw.qty ?? "",
      cost: raw.cost?.trim() ? raw.cost : "0",
      date: raw.date?.trim() ? raw.date.trim() : getJakartaDateParts().isoDate,
    });

    if (!rowResult.success) {
      errors.push({
        row: rowNo,
        message: rowResult.error.issues[0]?.message ?? "Baris tidak valid.",
      });
      continue;
    }

    const v = rowResult.data;
    const whCode = v.warehouse_code.toUpperCase();
    const sku = v.sku.toUpperCase();

    const wh = whByCode.get(whCode);
    if (!wh) {
      errors.push({
        row: rowNo,
        message: `Gudang "${whCode}" tidak ditemukan.`,
      });
      continue;
    }
    if (!wh.active) {
      errors.push({
        row: rowNo,
        message: `Gudang "${whCode}" berstatus nonaktif.`,
      });
      continue;
    }

    const item = itemBySku.get(sku);
    if (!item) {
      errors.push({
        row: rowNo,
        message: `Barang dengan SKU "${sku}" tidak ditemukan.`,
      });
      continue;
    }
    if (!item.active) {
      errors.push({
        row: rowNo,
        message: `Barang "${sku}" berstatus nonaktif.`,
      });
      continue;
    }

    const unitObj = item.units.find(
      (u) => u.unit.toLowerCase() === v.unit.toLowerCase()
    );
    if (!unitObj) {
      errors.push({
        row: rowNo,
        message: `Satuan "${v.unit}" tidak terdaftar untuk SKU "${sku}".`,
      });
      continue;
    }

    const baseQty = toBaseQty(v.qty, unitObj.factor);

    preview.push({
      row: rowNo,
      warehouseCode: wh.code,
      warehouseName: wh.name,
      sku: item.sku,
      itemName: item.name,
      unit: unitObj.unit,
      qty: v.qty,
      factor: unitObj.factor,
      baseQty,
      baseUnit: item.baseUnit,
      cost: v.cost,
      date: v.date,
    });
  }

  return { rows: preview, errors };
}

export async function previewOpeningStockImportAction(csvText: string): Promise<
  ActionResult<{ rows: OpeningStockCsvPreviewRow[]; errors: CsvRowError[] }>
> {
  try {
    await requirePermission("master.import_csv");
    const result = await validateOpeningStockCsv(csvText);
    return { ok: true, data: result };
  } catch (err) {
    return toActionError(err);
  }
}

export async function commitOpeningStockImportAction(csvText: string): Promise<
  ActionResult<{ docsCreated: number; linesImported: number; docNumbers: string[] }>
> {
  try {
    const actor = await requirePermission("master.import_csv");
    const { rows, errors } = await validateOpeningStockCsv(csvText);
    if (errors.length > 0) {
      return {
        ok: false,
        error: `Impor saldo awal dibatalkan karena ada ${errors.length} baris bermasalah (baris ${errors[0].row}: ${errors[0].message}).`,
      };
    }

    const whList = await db.query.warehouses.findMany();
    const itemList = await db.query.items.findMany();
    const whByCode = new Map(whList.map((w) => [w.code, w]));
    const itemBySku = new Map(itemList.map((i) => [i.sku, i]));

    const grouped = new Map<string, OpeningStockCsvPreviewRow[]>();
    for (const r of rows) {
      const key = `${r.warehouseCode}::${r.date}`;
      const list = grouped.get(key) ?? [];
      list.push(r);
      grouped.set(key, list);
    }

    const docNumbers: string[] = [];

    await db.transaction(async (tx) => {
      for (const [, groupRows] of grouped.entries()) {
        const first = groupRows[0];
        const wh = whByCode.get(first.warehouseCode);
        if (!wh) throw new Error(`Gudang ${first.warehouseCode} tidak ditemukan.`);

        const docNumber = await nextDocNumber(tx, "BM", first.date);
        docNumbers.push(docNumber);

        const [doc] = await tx
          .insert(stockDocs)
          .values({
            type: "IN",
            number: docNumber,
            date: first.date,
            warehouseId: wh.id,
            status: "posted",
            reason: "Saldo awal",
            note: "Impor saldo awal stok via CSV",
            createdBy: actor.id,
            postedBy: actor.id,
            postedAt: new Date(),
          })
          .returning({ id: stockDocs.id });

        for (const r of groupRows) {
          const item = itemBySku.get(r.sku);
          if (!item) throw new Error(`SKU ${r.sku} tidak ditemukan.`);

          await tx.insert(stockDocLines).values({
            docId: doc.id,
            itemId: item.id,
            unit: r.unit,
            qty: r.qty,
            factor: r.factor,
            baseQty: r.baseQty,
            cost: r.cost,
          });

          await tx.insert(stockMovements).values({
            itemId: item.id,
            warehouseId: wh.id,
            baseQty: r.baseQty,
            sourceType: "IN",
            sourceId: doc.id,
            movementDate: first.date,
            userId: actor.id,
          });

          await tx.execute(sql`
            INSERT INTO stock_balances (item_id, warehouse_id, qty)
            VALUES (${item.id}::uuid, ${wh.id}::uuid, ${r.baseQty}::numeric)
            ON CONFLICT (item_id, warehouse_id)
            DO UPDATE SET qty = stock_balances.qty + EXCLUDED.qty
          `);
        }
      }

      await recordAudit(tx, {
        userId: actor.id,
        action: "csv_import_opening_stock",
        entity: "stock_docs",
        entityId: docNumbers.join(","),
        data: {
          docsCreated: docNumbers.length,
          linesImported: rows.length,
          docNumbers,
        },
      });
    });

    revalidatePath("/master/barang");
    revalidatePath("/");
    return {
      ok: true,
      data: {
        docsCreated: docNumbers.length,
        linesImported: rows.length,
        docNumbers,
      },
      message: `Saldo awal berhasil diposting (${docNumbers.join(", ")}).`,
    };
  } catch (err) {
    return toActionError(err);
  }
}

async function validateCustomerPricesCsv(csvText: string) {
  const parsed = parseCsv(csvText);
  const requiredHeaders = ["customer_code", "sku", "unit", "price"];
  const missingHeaders = requiredHeaders.filter(
    (h) => !parsed.headers.includes(h)
  );
  if (missingHeaders.length > 0) {
    return {
      rows: [] as CustomerPriceCsvPreviewRow[],
      errors: [
        {
          row: 1,
          message: `Header CSV wajib belum lengkap: ${missingHeaders.join(", ")}`,
        },
      ],
    };
  }

  if (parsed.rows.length === 0) {
    return {
      rows: [] as CustomerPriceCsvPreviewRow[],
      errors: [{ row: 1, message: "File CSV tidak memiliki baris data." }],
    };
  }

  const custCodes = Array.from(
    new Set(
      parsed.rows.map((r) => (r.customer_code ?? "").trim().toUpperCase()).filter(Boolean)
    )
  );
  const skus = Array.from(
    new Set(parsed.rows.map((r) => (r.sku ?? "").trim().toUpperCase()).filter(Boolean))
  );

  const [custList, itemList] = await Promise.all([
    custCodes.length > 0
      ? db.query.customers.findMany({ where: inArray(customers.code, custCodes) })
      : Promise.resolve([]),
    skus.length > 0
      ? db.query.items.findMany({
          where: inArray(items.sku, skus),
          with: { units: true },
        })
      : Promise.resolve([]),
  ]);

  const custByCode = new Map(custList.map((c) => [c.code, c]));
  const itemBySku = new Map(itemList.map((i) => [i.sku, i]));

  const preview: CustomerPriceCsvPreviewRow[] = [];
  const errors: CsvRowError[] = [];

  for (let idx = 0; idx < parsed.rows.length; idx++) {
    const raw = parsed.rows[idx];
    const rowNo = idx + 2;

    const rowResult = customerPriceCsvRowSchema.safeParse({
      customer_code: raw.customer_code ?? "",
      sku: raw.sku ?? "",
      unit: raw.unit ?? "",
      price: raw.price ?? "",
    });

    if (!rowResult.success) {
      errors.push({
        row: rowNo,
        message: rowResult.error.issues[0]?.message ?? "Baris tidak valid.",
      });
      continue;
    }

    const v = rowResult.data;
    const custCode = v.customer_code.toUpperCase();
    const sku = v.sku.toUpperCase();

    const cust = custByCode.get(custCode);
    if (!cust) {
      errors.push({
        row: rowNo,
        message: `Pelanggan "${custCode}" tidak ditemukan.`,
      });
      continue;
    }

    const item = itemBySku.get(sku);
    if (!item) {
      errors.push({
        row: rowNo,
        message: `Barang dengan SKU "${sku}" tidak ditemukan.`,
      });
      continue;
    }

    const unitObj = item.units.find(
      (u) => u.unit.toLowerCase() === v.unit.toLowerCase()
    );
    if (!unitObj) {
      errors.push({
        row: rowNo,
        message: `Satuan "${v.unit}" tidak terdaftar pada SKU "${sku}".`,
      });
      continue;
    }

    preview.push({
      row: rowNo,
      customerCode: cust.code,
      customerName: cust.name,
      sku: item.sku,
      itemName: item.name,
      unit: unitObj.unit,
      price: v.price,
    });
  }

  return { rows: preview, errors };
}

export async function previewCustomerPricesImportAction(csvText: string): Promise<
  ActionResult<{ rows: CustomerPriceCsvPreviewRow[]; errors: CsvRowError[] }>
> {
  try {
    await requireAnyPermission([
      "master.import_csv",
      "master.customer_prices.write",
    ]);
    const result = await validateCustomerPricesCsv(csvText);
    return { ok: true, data: result };
  } catch (err) {
    return toActionError(err);
  }
}

export async function commitCustomerPricesImportAction(
  csvText: string
): Promise<ActionResult<{ upserted: number }>> {
  try {
    const actor = await requireAnyPermission([
      "master.import_csv",
      "master.customer_prices.write",
    ]);
    const { rows, errors } = await validateCustomerPricesCsv(csvText);
    if (errors.length > 0) {
      return {
        ok: false,
        error: `Impor dibatalkan karena ada ${errors.length} baris bermasalah (baris ${errors[0].row}: ${errors[0].message}).`,
      };
    }

    const [custList, itemList] = await Promise.all([
      db.query.customers.findMany(),
      db.query.items.findMany(),
    ]);
    const custByCode = new Map(custList.map((c) => [c.code, c]));
    const itemBySku = new Map(itemList.map((i) => [i.sku, i]));

    // Deduplicate last-wins in same CSV before DB upsert
    const deduped = new Map<
      string,
      { customerId: string; itemId: string; unit: string; price: number }
    >();

    for (const r of rows) {
      const cust = custByCode.get(r.customerCode);
      const item = itemBySku.get(r.sku);
      if (!cust || !item) continue;
      deduped.set(`${cust.id}::${item.id}::${r.unit}`, {
        customerId: cust.id,
        itemId: item.id,
        unit: r.unit,
        price: r.price,
      });
    }

    const entries = Array.from(deduped.values());

    await db.transaction(async (tx) => {
      for (const entry of entries) {
        await tx
          .insert(customerPrices)
          .values({
            customerId: entry.customerId,
            itemId: entry.itemId,
            unit: entry.unit,
            price: entry.price,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [
              customerPrices.customerId,
              customerPrices.itemId,
              customerPrices.unit,
            ],
            set: {
              price: entry.price,
              updatedAt: new Date(),
            },
          });
      }

      await recordAudit(tx, {
        userId: actor.id,
        action: "csv_import_customer_prices",
        entity: "customer_prices",
        entityId: "bulk",
        data: { upserted: entries.length },
      });
    });

    revalidatePath("/master/pelanggan");
    return {
      ok: true,
      data: { upserted: entries.length },
      message: `${entries.length} harga khusus pelanggan berhasil disimpan.`,
    };
  } catch (err) {
    return toActionError(err);
  }
}
