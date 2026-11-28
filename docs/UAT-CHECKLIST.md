# Checklist User Acceptance Testing (UAT) — Invory Mini-ERP (MVP)

| | |
|---|---|
| Dokumen | Checklist Pengujian Penerimaan Pengguna (UAT) |
| Acuan | [PRD.md](PRD.md) (§4, §7, §11) · [BRD.md](BRD.md) (§7) · [FORMAT-DOKUMEN.md](FORMAT-DOKUMEN.md) |
| Skrip Otomatis | `pnpm uat:verify` |

---

## 1. Persiapan Lingkungan UAT

1. Pastikan PostgreSQL berjalan (`docker compose up -d`) dan skema terbaru sudah diterapkan (`pnpm db:push`).
2. Jalankan seed data UAT agar akun per peran, master data, dan saldo awal latihan tersedia:
   ```bash
   pnpm db:seed:uat
   ```
3. Jalankan aplikasi (`pnpm dev` atau `pnpm build && pnpm start`) dan pastikan endpoint kesehatan mengembalikan `200 OK`:
   ```bash
   curl -fsS http://localhost:3000/api/health
   ```
4. Jalankan uji otomatis terintegrasi untuk seluruh **11 Kriteria Penerimaan MVP (PRD §11)** termasuk uji konkurensi:
   ```bash
   pnpm uat:verify
   ```

### Daftar Akun Latihan (`pnpm db:seed:uat`)

| Peran | Email | Password | Hak Akses Utama |
|---|---|---|---|
| Admin | `admin@invory.local` | `admin12345` | Akses penuh sistem, pengguna, & pengaturan |
| Pembelian (`purchasing`) | `purchasing@invory.local` | `invory12345` | Master pemasok, buat & ajukan PO, lihat laporan pembelian |
| Penjualan (`sales`) | `sales@invory.local` | `invory12345` | Pelanggan & harga khusus, SJ, buat/posting invoice, laporan penjualan |
| Gudang (`warehouse`) | `warehouse@invory.local` | `invory12345` | Penerimaan barang (GR), barang masuk, transfer, opname, konfirmasi kirim SJ |
| Finance (`finance`) | `finance@invory.local` | `invory12345` | Pengaturan pajak, batal invoice, pembayaran & kuitansi, laporan piutang/PPN |
| Owner (`owner`) | `owner@invory.local` | `invory12345` | Setujui/tolak PO, pantau seluruh laporan, audit log & pengaturan (baca) |

> **Peringatan Go-Live:** Seluruh akun latihan `@invory.local` selain Admin produksi wajib dinonaktifkan (dan password Admin wajib diganti) sebelum sistem digunakan di produksi (lihat [GO-LIVE-PLAYBOOK.md](GO-LIVE-PLAYBOOK.md)).

---

## 2. Pengujian User Stories Utama (PRD §4)

| ID | Peran Uji | Skenario Pengujian | Hasil yang Diharapkan | Status | Catatan / Bukti |
|---|---|---|---|---|---|
| **US-1** | `purchasing` | Buka `/pembelian/po/baru`, pilih `SUP-001`, tambahkan `BRG-001` satuan `karton` qty `2`, simpan draft lalu ajukan persetujuan. | Harga beli terakhir terisi otomatis; sebelum disetujui, halaman cetak menampilkan watermark `DRAFT`. | [ ] Lulus / [ ] Gagal | |
| **US-1a** | `purchasing` & `owner` | Login sebagai pembuat PO → coba buka/setujui PO sendiri. Lalu login sebagai `owner` → tolak 1 PO (tanpa/dengan alasan) dan setujui PO hasil revisi. | Pembuat diblokir menyetujui PO sendiri (`AB-14`). Tolak wajib alasan & status kembali `draft`. Setujui menerbitkan nomor `PO/YYYY/MM/NNNN` & watermark `DRAFT` hilang saat cetak. | [ ] Lulus / [ ] Gagal | |
| **US-2** | `warehouse` | Buka `/pembelian/penerimaan/baru`, pilih PO `open`, isi penerimaan `1 karton` (`144 pcs`), posting. Coba terima melebihi sisa (`> 1 karton`). | Posting pertama terbit `GR/YYYY/MM/NNNN`, status PO berubah menjadi `partial`, sisa tampil `144 pcs`. Input melebihi sisa ditolak (`AB-11`). | [ ] Lulus / [ ] Gagal | |
| **US-3** | `sales` | Buka `/penjualan/surat-jalan/baru`, pilih `PLG-001`, pilih `BRG-001` satuan `dus` qty `1` dan satuan `karton` qty `1`, lalu posting. | Harga khusus `Rp 168.000` (`Harga Khusus`) otomatis terisi untuk `BRG-001` (`dus`). Setelah posting (`SJ/YYYY/MM/NNNN`), stok gudang berkurang `12 + 144 = 156 pcs`. | [ ] Lulus / [ ] Gagal | |
| **US-4** | `sales` | Buat 2 SJ berstatus `posted`/`delivered` untuk pelanggan sama. Buka `/penjualan/invoice/baru`, centang kedua SJ, tambah 1 baris non-stok (Ongkos Kirim), lalu posting. | Kedua SJ bergabung ke 1 Invoice (`INV/YYYY/MM/NNNN`). Setelah disimpan/diposting, SJ terkait berstatus sudah ditagih & tidak muncul lagi di pilihan invoice baru (`AB-2`). | [ ] Lulus / [ ] Gagal | |
| **US-5** | `finance` / `admin` | Buka `/pengaturan/pajak`, matikan PPN (`tax_enabled = tidak`). Buat Invoice baru, lalu cek Invoice lama yang dibuat saat PPN aktif. | Invoice baru tidak menampilkan DPP/PPN; judul cetak tetap `INVOICE`. Invoice lama tetap menyimpan DPP, PPN, dan total sebelumnya (`AB-10`). Kembalikan PPN aktif setelah uji selesai. | [ ] Lulus / [ ] Gagal | |
| **US-6** | `finance` | Buka `/penjualan/pembayaran/baru`, bayar 50% total tagihan → cek status invoice → bayar sisa 50%. Coba bayar melebihi sisa tagihan. | Pembayaran ke-1 terbit `KW/YYYY/MM/NNNN`, status invoice menjadi `partial`; pelunasan menjadi `paid`. Input melebihi sisa ditolak (`AB-5`). | [ ] Lulus / [ ] Gagal | |
| **US-7** | `owner` | Buka `/laporan/piutang` dengan invoice belum lunas berjatuh tempo lewat. | Rekap pelanggan & rincian 5 bucket umur (`Belum Jatuh Tempo`, `1–30`, `31–60`, `61–90`, `> 90`) tampil tepat; ekspor CSV berfungsi. | [ ] Lulus / [ ] Gagal | |
| **US-8** | `warehouse` | Buka `/gudang/opname/baru`, hitung stok fisik `BRG-001` memakai campuran `karton` + `pcs` eceran, lalu posting. | Sistem menjumlah ke satuan dasar, menghitung selisih vs stok sistem, menerbitkan `ADJ/YYYY/MM/NNNN`, dan menulis mutasi di Kartu Stok (`/gudang/kartu-stok`). | [ ] Lulus / [ ] Gagal | |

---

## 3. Matriks 11 Kriteria Penerimaan MVP (PRD §11)

> Seluruh 11 poin di bawah ini **juga diverifikasi otomatis ke PostgreSQL** melalui perintah `pnpm uat:verify`.

| No | Kriteria Penerimaan MVP (PRD §11) | Metode Verifikasi | Status |
|---|---|---|---|
| 1 | Alur lengkap `PO → persetujuan → penerimaan (bertahap) → SJ → invoice → pembayaran lunas` berjalan tanpa input ulang data. | `pnpm uat:verify` `[1/11]` & Uji UI US-1..US-6 | [ ] Lulus |
| 2 | PO yang belum disetujui tidak bisa diterima barangnya; pembuat PO tidak bisa menyetujui PO sendiri. | `pnpm uat:verify` `[2/11]` (`po_approver_not_creator`) & UI | [ ] Lulus |
| 3 | Penerimaan melebihi sisa PO ditolak. | `pnpm uat:verify` `[3/11]` (`po_lines_received_lte_base`) & UI | [ ] Lulus |
| 4 | Dua pengguna menyimpan draft yang sama: penyimpanan kedua ditolak, tidak menimpa diam-diam (`AB-16`). | `pnpm uat:verify` `[4/11]` & buka 2 tab browser pada 1 draft | [ ] Lulus |
| 5 | Stok tidak pernah minus, termasuk saat dua pengguna memposting bersamaan (`BR-2`). | `pnpm uat:verify` `[5/11]` (`Promise.allSettled` stok akhir) | [ ] Lulus |
| 6 | Nomor dokumen unik dan urut walau diposting bersamaan (`doc_sequences`). | `pnpm uat:verify` `[6/11]` (10 transaksi paralel `BM/...`) | [ ] Lulus |
| 7 | Saldo di kartu stok = saldo di stok saat ini untuk semua barang/gudang, dalam satuan dasar. | `pnpm uat:verify` `[7/11]` & cek `/gudang/stok` vs `/gudang/kartu-stok` | [ ] Lulus |
| 8 | Transaksi dalam satuan non-dasar mengubah stok sebesar `qty × faktor`. | `pnpm uat:verify` `[8/11]` (`2 karton × 144 = 288 pcs`) | [ ] Lulus |
| 9 | Harga khusus pelanggan terisi otomatis di SJ (`AB-9`). | `pnpm uat:verify` `[9/11]` & cek US-3 | [ ] Lulus |
| 10 | Mengubah pengaturan PPN (termasuk faktor DPP `dpp_num/dpp_den`) tidak mengubah total invoice yang sudah ada (`AB-10`). | `pnpm uat:verify` `[10/11]` & cek US-5 | [ ] Lulus |
| 11 | Total piutang di laporan = `Σ(total − terbayar)` invoice aktif. | `pnpm uat:verify` `[11/11]` & cek `/laporan/piutang` | [ ] Lulus |

---

## 4. Uji Hak Akses (RBAC 6 Peran) & Format Cetak Dokumen

### 4.1 Pemeriksaan Hak Akses Server-Side (NF-4)

- [ ] **Pembelian (`purchasing`):** Tidak dapat membuka `/pengaturan/pengguna`, `/pembelian/persetujuan`, atau menyetujui PO.
- [ ] **Gudang (`warehouse`):** Tidak dapat membuat/memposting Invoice (`/penjualan/invoice/baru`) atau mencatat Pembayaran (`/penjualan/pembayaran/baru`).
- [ ] **Penjualan (`sales`):** Tidak dapat membuat/memposting Stock Opname atau menghapus Pembayaran.
- [ ] **Finance (`finance`):** Dapat mengubah `/pengaturan/pajak`, namun ditolak pada `/pengaturan/pengguna`.
- [ ] **Owner (`owner`):** Dapat mengakses seluruh `/laporan/*`, `/pengaturan/audit-log`, dan `/pembelian/persetujuan`.

### 4.2 Pemeriksaan Cetak PDF (NF-9 · [FORMAT-DOKUMEN.md](FORMAT-DOKUMEN.md))

- [ ] **PO (`/pembelian/po/[id]/cetak`):** Ukuran A4, kop perusahaan tampil, rincian satuan/harga/DPP/PPN/total rapi, watermark `DRAFT` pada status draft/`pending_approval`, watermark `BATAL` pada status cancelled.
- [ ] **Surat Jalan (`/penjualan/surat-jalan/[id]/cetak`):** Tersedia toggle kertas **A4** & **A5 Landscape**, mencetak **3 lembar** (`Lembar 1 – Pelanggan`, `Lembar 2 – Kembali ke Admin`, `Lembar 3 – Gudang`), **tanpa kolom harga maupun total rupiah**.
- [ ] **Invoice (`/penjualan/invoice/[id]/cetak`):** Ukuran A4, menampilkan NPWP perusahaan jika PPN aktif, kolom rincian + diskon + DPP + PPN, baris `Terbilang`, rekening bank perusahaan, serta jumlah dibayar/sisa.
- [ ] **Kuitansi (`/penjualan/pembayaran/[id]/cetak`):** Ukuran A5 landscape, nomor `KW/YYYY/MM/NNNN`, keterangan pelunasan/cicilan ke nomor Invoice, nominal & `Terbilang` tepat.

---

## 5. Berita Acara Persetujuan UAT (Sign-Off)

Dengan ditandatanganinya daftar ini, seluruh fungsi utama MVP Invory Mini-ERP dinyatakan sesuai kebutuhan operasional dan siap melanjutkan ke tahap Saldo Awal, Pelatihan, dan Go-Live Paralel 2 Minggu.

| Peran / PIC | Nama Lengkap | Tanggal Uji | Keputusan | Tanda Tangan |
|---|---|---|---|---|
| **Owner / Direktur** | | | [ ] Disetujui / [ ] Perlu Revisi | |
| **Administrator Sistem** | | | [ ] Disetujui / [ ] Perlu Revisi | |
| **PIC Pembelian & Gudang** | | | [ ] Disetujui / [ ] Perlu Revisi | |
| **PIC Penjualan & Finance** | | | [ ] Disetujui / [ ] Perlu Revisi | |
