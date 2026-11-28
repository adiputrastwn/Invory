import { config } from "dotenv";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { and, eq, inArray, lte, sql } from "drizzle-orm";

config({ path: ".env.local" });
config({ path: ".env" });

function extractPgErrorInfo(err: unknown): {
  code?: string;
  constraint?: string;
  message: string;
} {
  if (!err || typeof err !== "object") {
    return { message: String(err) };
  }
  const obj = err as Record<string, unknown>;
  const cause =
    obj.cause && typeof obj.cause === "object"
      ? (obj.cause as Record<string, unknown>)
      : undefined;
  return {
    code:
      typeof obj.code === "string"
        ? obj.code
        : typeof cause?.code === "string"
          ? cause.code
          : undefined,
    constraint:
      typeof obj.constraint === "string"
        ? obj.constraint
        : typeof cause?.constraint === "string"
          ? cause.constraint
          : undefined,
    message: typeof obj.message === "string" ? obj.message : String(err),
  };
}

function createBarrier(parties: number) {
  let arrived = 0;
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  return async () => {
    arrived += 1;
    if (arrived >= parties) {
      release();
    }
    await ready;
  };
}

async function main() {
  const { db, pool } = await import("../src/db");
  const {
    companySettings,
    customerPrices,
    customers,
    deliveryOrderLines,
    deliveryOrders,
    invoiceLines,
    invoices,
    items,
    itemUnits,
    payments,
    purchaseOrderLines,
    purchaseOrders,
    stockBalances,
    stockDocLines,
    stockDocs,
    stockMovements,
    suppliers,
    users,
    warehouses,
    docSequences,
  } = await import("../src/db/schema");
  const { nextDocNumber } = await import("../src/lib/doc-sequence");
  const {
    computeDueDate,
    computeInvoicePaymentStatus,
  } = await import("../src/lib/invoice-status");
  const { canApprovePo, canReceivePo, computePoReceiptStatus } = await import(
    "../src/lib/po-status"
  );
  const { resolveDefaultSellPrice } = await import("../src/lib/pricing");
  const { queryArAgingReport } = await import("../src/lib/report-queries");
  const { applyStockDeltas, InsufficientStockError } = await import(
    "../src/lib/stock-ledger"
  );
  const { queryCurrentStock, queryStockCard } = await import(
    "../src/lib/stock-queries"
  );
  const { calculateLineAmount, calculateTax } = await import("../src/lib/tax");
  const { fromScaledInt, toBaseQty, toScaledInt } = await import("../src/lib/units");

  const runTag = crypto.randomBytes(3).toString("hex").toUpperCase();
  const createdUserIds: string[] = [];
  const createdWarehouseIds: string[] = [];
  const createdSupplierIds: string[] = [];
  const createdCustomerIds: string[] = [];
  const createdItemIds: string[] = [];
  const createdPoIds: string[] = [];
  const createdStockDocIds: string[] = [];
  const createdDoIds: string[] = [];
  const createdInvoiceIds: string[] = [];

  const originalSettings = await db.query.companySettings.findFirst({
    where: eq(companySettings.id, 1),
  });

  console.log(`=== Menjalankan UAT Otomatis Invory (runTag: ${runTag}) ===`);

  try {
    // ── Persiapan aktor, master data & konfigurasi terisolasi ──
    const creatorId = `uat-creator-${runTag}`;
    const approverId = `uat-approver-${runTag}`;
    createdUserIds.push(creatorId, approverId);

    await db.insert(users).values([
      {
        id: creatorId,
        name: `UAT Purchasing ${runTag}`,
        email: `uat-creator-${runTag}@example.invalid`,
        emailVerified: true,
        roles: ["purchasing"],
        active: true,
      },
      {
        id: approverId,
        name: `UAT Owner ${runTag}`,
        email: `uat-approver-${runTag}@example.invalid`,
        emailVerified: true,
        roles: ["owner"],
        active: true,
      },
    ]);

    const [wh1, wh2] = await db
      .insert(warehouses)
      .values([
        {
          code: `UAT-WH1-${runTag}`,
          name: `Gudang UAT 1 (${runTag})`,
          address: "Jl. Uji No. 1",
          active: true,
        },
        {
          code: `UAT-WH2-${runTag}`,
          name: `Gudang UAT 2 (${runTag})`,
          address: "Jl. Uji No. 2",
          active: true,
        },
      ])
      .returning();
    createdWarehouseIds.push(wh1.id, wh2.id);

    const [supplier] = await db
      .insert(suppliers)
      .values({
        code: `UAT-SUP-${runTag}`,
        name: `Pemasok UAT (${runTag})`,
        termDays: 30,
        active: true,
      })
      .returning();
    createdSupplierIds.push(supplier.id);

    const [customer] = await db
      .insert(customers)
      .values({
        code: `UAT-CUST-${runTag}`,
        name: `Pelanggan UAT (${runTag})`,
        shipAddress: "Jl. Pelanggan UAT No. 9",
        billAddress: "Jl. Pelanggan UAT No. 9",
        termDays: 30,
        active: true,
      })
      .returning();
    createdCustomerIds.push(customer.id);

    const [mainItem, raceItem] = await db
      .insert(items)
      .values([
        {
          sku: `UAT-SKU1-${runTag}`,
          name: `Sabun Uji UAT ${runTag}`,
          category: "UAT",
          baseUnit: "pcs",
          minStock: "24",
          taxable: true,
          active: true,
        },
        {
          sku: `UAT-RACE-${runTag}`,
          name: `Barang Konkurensi UAT ${runTag}`,
          category: "UAT",
          baseUnit: "pcs",
          minStock: "0",
          taxable: true,
          active: true,
        },
      ])
      .returning();
    createdItemIds.push(mainItem.id, raceItem.id);

    await db.insert(itemUnits).values([
      {
        itemId: mainItem.id,
        unit: "pcs",
        factor: "1",
        sellPrice: 15000,
        lastBuyPrice: 11000,
        isBase: true,
      },
      {
        itemId: mainItem.id,
        unit: "dus",
        factor: "12",
        sellPrice: 175000,
        lastBuyPrice: 130000,
        isBase: false,
      },
      {
        itemId: mainItem.id,
        unit: "karton",
        factor: "144",
        sellPrice: 2050000,
        lastBuyPrice: 1500000,
        isBase: false,
      },
      {
        itemId: raceItem.id,
        unit: "pcs",
        factor: "1",
        sellPrice: 10000,
        lastBuyPrice: 7000,
        isBase: true,
      },
    ]);

    // Clean any leftover 2099-06 doc_sequences before running
    await db
      .delete(docSequences)
      .where(and(eq(docSequences.year, 2099), eq(docSequences.month, 6)));

    // ── Kriteria 9 (Persiapan sebelum SJ): Harga Khusus Pelanggan (AB-9) ──
    await db.insert(customerPrices).values({
      customerId: customer.id,
      itemId: mainItem.id,
      unit: "dus",
      price: 168000,
    });
    const specialResolved = await resolveDefaultSellPrice(
      customer.id,
      mainItem.id,
      "dus"
    );
    assert.deepEqual(specialResolved, { price: 168000, source: "CUSTOMER" });
    const defaultResolved = await resolveDefaultSellPrice(
      customer.id,
      mainItem.id,
      "pcs"
    );
    assert.deepEqual(defaultResolved, { price: 15000, source: "DEFAULT" });
    console.log("[9/11] Harga khusus pelanggan (AB-9) terisi otomatis saat SJ.");

    // ── Kriteria 1: Alur lengkap PO -> Approval -> GR Bertahap -> SJ -> Invoice -> Lunas ──
    const poDate = "2099-06-05";
    const poLineAmount = calculateLineAmount("2", 1500000, 0);
    const poTax = calculateTax([{ amount: poLineAmount, taxable: true }], 0, {
      taxEnabled: true,
      taxRate: "12.00",
      dppNum: 11,
      dppDen: 12,
      priceIncludesTax: false,
    });

    const [poDraft] = await db
      .insert(purchaseOrders)
      .values({
        date: poDate,
        expectedDate: "2099-06-07",
        supplierId: supplier.id,
        warehouseId: wh1.id,
        status: "draft",
        version: 1,
        createdBy: creatorId,
        taxEnabled: true,
        taxRate: "12.00",
        dppNum: 11,
        dppDen: 12,
        priceIncludesTax: false,
        subtotal: poTax.subtotal,
        discount: poTax.discount,
        dpp: poTax.dpp,
        tax: poTax.tax,
        total: poTax.total,
        note: `PO UAT ${runTag}`,
      })
      .returning();
    createdPoIds.push(poDraft.id);

    const poBaseQty = toBaseQty("2", "144");
    const [poLine] = await db
      .insert(purchaseOrderLines)
      .values({
        poId: poDraft.id,
        itemId: mainItem.id,
        unit: "karton",
        qty: "2",
        factor: "144",
        baseQty: poBaseQty,
        price: 1500000,
        discountPct: "0",
        amount: poLineAmount,
        taxable: true,
        receivedBaseQty: "0",
      })
      .returning();

    // ── Kriteria 2: PO belum disetujui tidak bisa GR + creator tidak bisa approve (AB-13, AB-14) ──
    assert.equal(canReceivePo({ status: "draft" }), false);
    assert.equal(canReceivePo({ status: "pending_approval" }), false);
    assert.equal(
      canApprovePo({ status: "pending_approval", createdBy: creatorId }, creatorId).ok,
      false
    );

    // Ajukan persetujuan
    await db
      .update(purchaseOrders)
      .set({ status: "pending_approval", submittedAt: new Date(), version: 2 })
      .where(eq(purchaseOrders.id, poDraft.id));

    // Pastikan constraint DB po_approver_not_creator juga memblokir self-approval
    let selfApproveDbBlocked = false;
    try {
      await db
        .update(purchaseOrders)
        .set({ approvedBy: creatorId })
        .where(eq(purchaseOrders.id, poDraft.id));
    } catch (err) {
      const info = extractPgErrorInfo(err);
      if (info.code === "23514") {
        selfApproveDbBlocked = true;
      }
    }
    assert.equal(
      selfApproveDbBlocked,
      true,
      "DB CHECK constraint po_approver_not_creator harus menolak creator menyetujui PO sendiri"
    );

    // Setujui PO oleh approver berbeda
    assert.equal(
      canApprovePo({ status: "pending_approval", createdBy: creatorId }, approverId).ok,
      true
    );
    const poNumber = await db.transaction(async (tx) => {
      const num = await nextDocNumber(tx, "PO", poDate);
      await tx
        .update(purchaseOrders)
        .set({
          number: num,
          status: "open",
          approvedBy: approverId,
          approvedAt: new Date(),
          version: 3,
        })
        .where(eq(purchaseOrders.id, poDraft.id));
      return num;
    });
    assert.equal(poNumber, "PO/2099/06/0001");
    console.log("[2/11] PO belum disetujui ditolak GR & pembuat diblokir menyetujui PO sendiri.");

    // ── Kriteria 3: Tolak penerimaan melebihi sisa qty PO (AB-11 DB CHECK) ──
    let overReceiveBlocked = false;
    try {
      await db
        .update(purchaseOrderLines)
        .set({ receivedBaseQty: "289" })
        .where(eq(purchaseOrderLines.id, poLine.id));
    } catch (err) {
      const info = extractPgErrorInfo(err);
      if (info.code === "23514") {
        overReceiveBlocked = true;
      }
    }
    assert.equal(
      overReceiveBlocked,
      true,
      "DB CHECK constraint po_lines_received_lte_base harus menolak penerimaan melebihi qty PO"
    );
    console.log("[3/11] Penerimaan melebihi sisa qty PO ditolak (AB-11 DB CHECK).");

    // Penerimaan bertahap GR #1 (1 karton = 144 pcs -> PO partial) & GR #2 (1 karton = 144 pcs -> PO received)
    for (const [stepIdx, grDate] of [
      [1, "2099-06-06"],
      [2, "2099-06-07"],
    ] as const) {
      await db.transaction(async (tx) => {
        const grNum = await nextDocNumber(tx, "GR", grDate);
        const [grDoc] = await tx
          .insert(stockDocs)
          .values({
            type: "GR",
            number: grNum,
            date: grDate,
            warehouseId: wh1.id,
            supplierId: supplier.id,
            poId: poDraft.id,
            status: "posted",
            reason: `GR tahap ${stepIdx} untuk ${poNumber}`,
            createdBy: approverId,
            postedBy: approverId,
            postedAt: new Date(),
          })
          .returning();
        createdStockDocIds.push(grDoc.id);

        const baseQty = toBaseQty("1", "144");
        await tx.insert(stockDocLines).values({
          docId: grDoc.id,
          poLineId: poLine.id,
          itemId: mainItem.id,
          unit: "karton",
          qty: "1",
          factor: "144",
          baseQty,
          cost: 1500000,
        });

        await applyStockDeltas(tx, [
          {
            itemId: mainItem.id,
            warehouseId: wh1.id,
            deltaBaseQty: baseQty,
            sourceType: "GR",
            sourceId: grDoc.id,
            movementDate: grDate,
            userId: approverId,
          },
        ]);

        const nextReceived = fromScaledInt(toScaledInt(stepIdx * 144));
        await tx
          .update(purchaseOrderLines)
          .set({ receivedBaseQty: nextReceived })
          .where(eq(purchaseOrderLines.id, poLine.id));

        const nextPoStatus = computePoReceiptStatus([
          { baseQty: poBaseQty, receivedBaseQty: nextReceived },
        ]);
        await tx
          .update(purchaseOrders)
          .set({ status: nextPoStatus })
          .where(eq(purchaseOrders.id, poDraft.id));
      });
    }

    const poAfterGr = await db.query.purchaseOrders.findFirst({
      where: eq(purchaseOrders.id, poDraft.id),
    });
    assert.equal(poAfterGr?.status, "received");

    // ── Kriteria 8: Non-base unit (2 karton x 144) menghasilkan tepat 288 pcs ──
    assert.equal(toBaseQty("2", "144"), "288");
    const balAfterGr = await db.query.stockBalances.findFirst({
      where: and(
        eq(stockBalances.itemId, mainItem.id),
        eq(stockBalances.warehouseId, wh1.id)
      ),
    });
    assert.equal(toScaledInt(balAfterGr?.qty ?? "0"), toScaledInt("288"));

    // ── Kriteria 4: Optimistic Locking (AB-16) pada draft Surat Jalan ──
    const sjDate = "2099-06-10";
    const [doDraft] = await db
      .insert(deliveryOrders)
      .values({
        date: sjDate,
        customerId: customer.id,
        warehouseId: wh1.id,
        shipAddress: customer.shipAddress,
        status: "draft",
        version: 1,
        note: `SJ UAT ${runTag}`,
        createdBy: creatorId,
      })
      .returning();
    createdDoIds.push(doDraft.id);

    const [doLine] = await db
      .insert(deliveryOrderLines)
      .values({
        doId: doDraft.id,
        itemId: mainItem.id,
        unit: "dus",
        qty: "10",
        factor: "12",
        baseQty: toBaseQty("10", "12"), // 120 pcs
        price: specialResolved!.price, // 168.000 otomatis (AB-9)
        priceSource: specialResolved!.source,
      })
      .returning();

    // Update pertama dengan version=1 berhasil -> version=2
    const lockOk = await db
      .update(deliveryOrders)
      .set({ driver: "Pak Budi", version: 2 })
      .where(and(eq(deliveryOrders.id, doDraft.id), eq(deliveryOrders.version, 1)))
      .returning({ id: deliveryOrders.id, version: deliveryOrders.version });
    assert.equal(lockOk.length, 1);
    assert.equal(lockOk[0].version, 2);

    // Update kedua oleh tab lain dengan version lama (=1) ditolak (0 rows)
    const lockStale = await db
      .update(deliveryOrders)
      .set({ driver: "Pak Andi", version: 2 })
      .where(and(eq(deliveryOrders.id, doDraft.id), eq(deliveryOrders.version, 1)))
      .returning({ id: deliveryOrders.id });
    assert.equal(lockStale.length, 0);
    console.log("[4/11] Optimistic locking (AB-16) menolak pembaruan bersaing tanpa menimpa.");

    // Posting SJ (potong stok 10 dus = 120 pcs) -> sisa WH1 = 288 - 120 = 168 pcs
    await db.transaction(async (tx) => {
      const sjNum = await nextDocNumber(tx, "SJ", sjDate);
      await tx
        .update(deliveryOrders)
        .set({
          number: sjNum,
          status: "delivered",
          postedBy: approverId,
          postedAt: new Date(),
          deliveredBy: approverId,
          deliveredAt: new Date(),
          version: 3,
        })
        .where(eq(deliveryOrders.id, doDraft.id));

      await applyStockDeltas(tx, [
        {
          itemId: mainItem.id,
          warehouseId: wh1.id,
          deltaBaseQty: `-${doLine.baseQty}`,
          sourceType: "DO",
          sourceId: doDraft.id,
          movementDate: sjDate,
          userId: approverId,
        },
      ]);
    });

    // Transfer 2 dus (24 pcs) WH1 -> WH2: WH1 = 144 pcs, WH2 = 24 pcs
    const trDate = "2099-06-11";
    await db.transaction(async (tx) => {
      const trNum = await nextDocNumber(tx, "TR", trDate);
      const [trDoc] = await tx
        .insert(stockDocs)
        .values({
          type: "TRANSFER",
          number: trNum,
          date: trDate,
          warehouseId: wh1.id,
          toWarehouseId: wh2.id,
          status: "posted",
          reason: `Transfer UAT ${runTag}`,
          createdBy: approverId,
          postedBy: approverId,
          postedAt: new Date(),
        })
        .returning();
      createdStockDocIds.push(trDoc.id);

      const trBaseQty = toBaseQty("2", "12"); // 24 pcs
      await tx.insert(stockDocLines).values({
        docId: trDoc.id,
        itemId: mainItem.id,
        unit: "dus",
        qty: "2",
        factor: "12",
        baseQty: trBaseQty,
        cost: 0,
      });

      await applyStockDeltas(tx, [
        {
          itemId: mainItem.id,
          warehouseId: wh1.id,
          deltaBaseQty: `-${trBaseQty}`,
          sourceType: "TRANSFER",
          sourceId: trDoc.id,
          movementDate: trDate,
          userId: approverId,
        },
        {
          itemId: mainItem.id,
          warehouseId: wh2.id,
          deltaBaseQty: trBaseQty,
          sourceType: "TRANSFER",
          sourceId: trDoc.id,
          movementDate: trDate,
          userId: approverId,
        },
      ]);
    });
    console.log("[8/11] Transaksi non-satuan dasar (karton x 144, dus x 12) mengonversi stok secara eksak.");

    // ── Kriteria 7: Kartu Stok closingBalance === Stok Saat Ini ──
    const [cardWh1, stockWh1, cardWh2, stockWh2] = await Promise.all([
      queryStockCard({
        itemId: mainItem.id,
        warehouseId: wh1.id,
        from: "2099-06-01",
        to: "2099-06-30",
      }),
      queryCurrentStock({ warehouseId: wh1.id, q: mainItem.sku }),
      queryStockCard({
        itemId: mainItem.id,
        warehouseId: wh2.id,
        from: "2099-06-01",
        to: "2099-06-30",
      }),
      queryCurrentStock({ warehouseId: wh2.id, q: mainItem.sku }),
    ]);

    assert.equal(cardWh1?.closingBalance, "144");
    assert.equal(stockWh1.rows[0]?.qty, "144");
    assert.equal(cardWh2?.closingBalance, "24");
    assert.equal(stockWh2.rows[0]?.qty, "24");
    console.log("[7/11] Saldo akhir Kartu Stok === Saldo Stok Saat Ini (WH1=144 pcs, WH2=24 pcs).");

    // ── Invoice dari SJ & Pelunasan bertahap (melanjutkan Kriteria 1) ──
    const invDate = "2099-06-12";
    const invDueDate = computeDueDate(invDate, customer.termDays);
    const invLineAmt = calculateLineAmount(doLine.qty, doLine.price, 0);
    const invTax = calculateTax([{ amount: invLineAmt, taxable: true }], 0, {
      taxEnabled: true,
      taxRate: "12.00",
      dppNum: 11,
      dppDen: 12,
      priceIncludesTax: false,
    });

    const inv1 = await db.transaction(async (tx) => {
      const invNum = await nextDocNumber(tx, "INV", invDate);
      const [created] = await tx
        .insert(invoices)
        .values({
          number: invNum,
          date: invDate,
          dueDate: invDueDate,
          customerId: customer.id,
          taxEnabled: true,
          taxRate: "12.00",
          dppNum: 11,
          dppDen: 12,
          priceIncludesTax: false,
          subtotal: invTax.subtotal,
          discount: invTax.discount,
          dpp: invTax.dpp,
          tax: invTax.tax,
          total: invTax.total,
          paidAmount: 0,
          status: "unpaid",
          version: 1,
          createdBy: approverId,
          postedBy: approverId,
          postedAt: new Date(),
        })
        .returning();
      createdInvoiceIds.push(created.id);

      await tx.insert(invoiceLines).values({
        invoiceId: created.id,
        doLineId: doLine.id,
        isActive: true,
        itemId: mainItem.id,
        unit: doLine.unit,
        description: `${mainItem.name} (${doLine.qty} ${doLine.unit})`,
        qty: doLine.qty,
        price: doLine.price,
        discountPct: "0",
        amount: invLineAmt,
        taxable: true,
      });

      // Pembayaran bertahap 1 (sebagian) dan 2 (pelunasan)
      const part1 = Math.floor(invTax.total / 2);
      const part2 = invTax.total - part1;

      const kw1 = await nextDocNumber(tx, "KW", "2099-06-13");
      await tx.insert(payments).values({
        invoiceId: created.id,
        number: kw1,
        date: "2099-06-13",
        amount: part1,
        method: "transfer",
        reference: "TRF-UAT-1",
        createdBy: approverId,
      });
      await tx
        .update(invoices)
        .set({
          paidAmount: part1,
          status: computeInvoicePaymentStatus(invTax.total, part1),
        })
        .where(eq(invoices.id, created.id));

      const kw2 = await nextDocNumber(tx, "KW", "2099-06-14");
      await tx.insert(payments).values({
        invoiceId: created.id,
        number: kw2,
        date: "2099-06-14",
        amount: part2,
        method: "tunai",
        reference: "TUNAI-UAT-2",
        createdBy: approverId,
      });
      await tx
        .update(invoices)
        .set({
          paidAmount: invTax.total,
          status: computeInvoicePaymentStatus(invTax.total, invTax.total),
        })
        .where(eq(invoices.id, created.id));

      return created;
    });

    const inv1Final = await db.query.invoices.findFirst({
      where: eq(invoices.id, inv1.id),
    });
    assert.equal(inv1Final?.status, "paid");
    assert.equal(inv1Final?.paidAmount, invTax.total);
    console.log("[1/11] Alur lengkap PO -> approval -> GR bertahap -> SJ -> Invoice -> Lunas berjalan mulus.");

    // ── Kriteria 10: Mengubah pengaturan PPN tidak mengubah Invoice lama (AB-10) ──
    await db
      .update(companySettings)
      .set({
        taxEnabled: false,
        taxRate: "15.00",
        dppNum: 1,
        dppDen: 1,
      })
      .where(eq(companySettings.id, 1));

    const inv1AfterTaxChange = await db.query.invoices.findFirst({
      where: eq(invoices.id, inv1.id),
    });
    assert.equal(inv1AfterTaxChange?.taxEnabled, true);
    assert.equal(inv1AfterTaxChange?.taxRate, "12.00");
    assert.equal(inv1AfterTaxChange?.dppNum, 11);
    assert.equal(inv1AfterTaxChange?.dppDen, 12);
    assert.equal(inv1AfterTaxChange?.dpp, invTax.dpp);
    assert.equal(inv1AfterTaxChange?.tax, invTax.tax);
    assert.equal(inv1AfterTaxChange?.total, invTax.total);

    if (originalSettings) {
      await db
        .update(companySettings)
        .set({
          taxEnabled: originalSettings.taxEnabled,
          taxRate: originalSettings.taxRate,
          dppNum: originalSettings.dppNum,
          dppDen: originalSettings.dppDen,
        })
        .where(eq(companySettings.id, 1));
    }
    console.log("[10/11] Perubahan pengaturan PPN tidak mengubah total invoice lama (AB-10).");

    // ── Kriteria 5: Stok tidak bisa minus saat dua posting berjalan bersamaan (konkurensi) ──
    await db.insert(stockBalances).values({
      itemId: raceItem.id,
      warehouseId: wh1.id,
      qty: "10",
    });

    const raceBarrier = createBarrier(2);
    const raceResults = await Promise.allSettled([
      db.transaction(async (tx) => {
        await tx.execute(sql`SELECT 1`);
        await raceBarrier();
        await applyStockDeltas(tx, [
          {
            itemId: raceItem.id,
            warehouseId: wh1.id,
            deltaBaseQty: "-10",
            sourceType: "DO",
            sourceId: crypto.randomUUID(),
            movementDate: "2099-06-15",
            userId: approverId,
          },
        ]);
      }),
      db.transaction(async (tx) => {
        await tx.execute(sql`SELECT 1`);
        await raceBarrier();
        await applyStockDeltas(tx, [
          {
            itemId: raceItem.id,
            warehouseId: wh1.id,
            deltaBaseQty: "-10",
            sourceType: "DO",
            sourceId: crypto.randomUUID(),
            movementDate: "2099-06-15",
            userId: approverId,
          },
        ]);
      }),
    ]);

    const raceFulfilled = raceResults.filter((r) => r.status === "fulfilled");
    const raceRejected = raceResults.filter(
      (r): r is PromiseRejectedResult => r.status === "rejected"
    );
    assert.equal(
      raceFulfilled.length,
      1,
      "Tepat 1 transaksi konkuren harus berhasil memotong stok terakhir"
    );
    assert.equal(
      raceRejected.length,
      1,
      "Transaksi kedua harus gagal karena stok tidak mencukupi"
    );
    assert.ok(
      raceRejected[0].reason instanceof InsufficientStockError,
      `Error harus InsufficientStockError, bukan: ${String(raceRejected[0].reason)}`
    );

    const raceBal = await db.query.stockBalances.findFirst({
      where: and(
        eq(stockBalances.itemId, raceItem.id),
        eq(stockBalances.warehouseId, wh1.id)
      ),
    });
    assert.equal(toScaledInt(raceBal?.qty ?? "-1"), 0n);
    console.log("[5/11] Uji konkurensi: 2 transaksi berebut stok akhir -> 1 sukses, 1 ditolak, saldo 0 (BR-2).");

    // ── Kriteria 6: Penomoran dokumen unik & berurutan di bawah konkurensi nyata ──
    const seqBarrier = createBarrier(10);
    const parallelNumbers = await Promise.all(
      Array.from({ length: 10 }, () =>
        db.transaction(async (tx) => {
          await tx.execute(sql`SELECT 1`);
          await seqBarrier();
          return nextDocNumber(tx, "BM", "2099-06-20");
        })
      )
    );
    const sortedNumbers = [...parallelNumbers].sort();
    const expectedNumbers = Array.from(
      { length: 10 },
      (_, idx) => `BM/2099/06/${String(idx + 1).padStart(4, "0")}`
    );
    assert.deepEqual(sortedNumbers, expectedNumbers);
    console.log("[6/11] Uji konkurensi penomoran: 10 transaksi paralel -> BM/2099/06/0001..0010 unik & urut.");

    // ── Kriteria 11: Total Piutang di Laporan === Σ(total - terbayar) Invoice Aktif ──
    const inv2Total = 1_000_000;
    const inv2Paid = 350_000;
    await db.transaction(async (tx) => {
      const num2 = await nextDocNumber(tx, "INV", "2099-06-15");
      const [created2] = await tx
        .insert(invoices)
        .values({
          number: num2,
          date: "2099-06-15",
          dueDate: "2099-06-20",
          customerId: customer.id,
          taxEnabled: false,
          taxRate: "0.00",
          dppNum: 1,
          dppDen: 1,
          priceIncludesTax: false,
          subtotal: inv2Total,
          discount: 0,
          dpp: inv2Total,
          tax: 0,
          total: inv2Total,
          paidAmount: inv2Paid,
          status: "partial",
          version: 1,
          createdBy: approverId,
          postedBy: approverId,
          postedAt: new Date(),
        })
        .returning();
      createdInvoiceIds.push(created2.id);

      await tx.insert(invoiceLines).values({
        invoiceId: created2.id,
        doLineId: null,
        isActive: true,
        itemId: null,
        unit: "jasa",
        description: "Ongkos Kirim UAT",
        qty: "1",
        price: inv2Total,
        discountPct: "0",
        amount: inv2Total,
        taxable: false,
      });

      const kw3 = await nextDocNumber(tx, "KW", "2099-06-18");
      await tx.insert(payments).values({
        invoiceId: created2.id,
        number: kw3,
        date: "2099-06-18",
        amount: inv2Paid,
        method: "transfer",
        reference: "TRF-UAT-3",
        createdBy: approverId,
      });
    });

    const asOfDate = "2099-06-30";
    const arReport = await queryArAgingReport({ asOf: asOfDate });
    const custArRows = arReport.invoiceRows.filter(
      (row) => row.customerId === customer.id
    );
    assert.equal(custArRows.length, 1);
    assert.equal(custArRows[0].remaining, inv2Total - inv2Paid);

    // Hitung Σ(total - terbayar_as_of) langsung dari seluruh invoice aktif di DB
    const allActiveInv = await db
      .select({ id: invoices.id, total: invoices.total })
      .from(invoices)
      .where(
        and(
          inArray(invoices.status, ["unpaid", "partial", "paid"]),
          lte(invoices.date, asOfDate)
        )
      );
    const activeIds = allActiveInv.map((i) => i.id);
    const paidSums =
      activeIds.length > 0
        ? await db
            .select({
              invoiceId: payments.invoiceId,
              paid: sql<string>`COALESCE(SUM(${payments.amount}), 0)::text`,
            })
            .from(payments)
            .where(
              and(inArray(payments.invoiceId, activeIds), lte(payments.date, asOfDate))
            )
            .groupBy(payments.invoiceId)
        : [];
    const paidByInv = new Map(paidSums.map((r) => [r.invoiceId, Number(r.paid)]));
    const expectedGlobalAr = allActiveInv.reduce((sum, inv) => {
      const paid = Math.min(inv.total, paidByInv.get(inv.id) ?? 0);
      return sum + (inv.total - paid);
    }, 0);

    assert.equal(arReport.totals.totalReceivable, expectedGlobalAr);
    console.log(
      `[11/11] Total piutang laporan (${arReport.totals.totalReceivable}) === Σ(total - terbayar) invoice aktif.`
    );

    console.log("=== SEMUA 11 KRITERIA PENERIMAAN MVP (PRD §11) LULUS 100% ===");
  } finally {
    // Selalu pulihkan company_settings jika dimodifikasi
    if (originalSettings) {
      await db
        .update(companySettings)
        .set({
          taxEnabled: originalSettings.taxEnabled,
          taxRate: originalSettings.taxRate,
          dppNum: originalSettings.dppNum,
          dppDen: originalSettings.dppDen,
        })
        .where(eq(companySettings.id, 1));
    }

    // Bersihkan seluruh data sintetis UAT sesuai urutan ketergantungan FK
    if (createdInvoiceIds.length > 0) {
      await db.delete(payments).where(inArray(payments.invoiceId, createdInvoiceIds));
      await db.delete(invoiceLines).where(inArray(invoiceLines.invoiceId, createdInvoiceIds));
      await db.delete(invoices).where(inArray(invoices.id, createdInvoiceIds));
    }
    if (createdDoIds.length > 0) {
      await db.delete(deliveryOrderLines).where(inArray(deliveryOrderLines.doId, createdDoIds));
      await db.delete(deliveryOrders).where(inArray(deliveryOrders.id, createdDoIds));
    }
    if (createdItemIds.length > 0) {
      await db.delete(stockMovements).where(inArray(stockMovements.itemId, createdItemIds));
      await db.delete(stockBalances).where(inArray(stockBalances.itemId, createdItemIds));
      await db.delete(customerPrices).where(inArray(customerPrices.itemId, createdItemIds));
    }
    if (createdStockDocIds.length > 0) {
      await db.delete(stockDocLines).where(inArray(stockDocLines.docId, createdStockDocIds));
      await db.delete(stockDocs).where(inArray(stockDocs.id, createdStockDocIds));
    }
    if (createdPoIds.length > 0) {
      await db.delete(purchaseOrderLines).where(inArray(purchaseOrderLines.poId, createdPoIds));
      await db.delete(purchaseOrders).where(inArray(purchaseOrders.id, createdPoIds));
    }
    if (createdItemIds.length > 0) {
      await db.delete(itemUnits).where(inArray(itemUnits.itemId, createdItemIds));
      await db.delete(items).where(inArray(items.id, createdItemIds));
    }
    if (createdCustomerIds.length > 0) {
      await db.delete(customers).where(inArray(customers.id, createdCustomerIds));
    }
    if (createdSupplierIds.length > 0) {
      await db.delete(suppliers).where(inArray(suppliers.id, createdSupplierIds));
    }
    if (createdWarehouseIds.length > 0) {
      await db.delete(warehouses).where(inArray(warehouses.id, createdWarehouseIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await db
      .delete(docSequences)
      .where(and(eq(docSequences.year, 2099), eq(docSequences.month, 6)));

    await pool.end();
  }
}

main().catch((err) => {
  console.error("UAT otomatis GAGAL:", err);
  process.exit(1);
});
