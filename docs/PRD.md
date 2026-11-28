# PRD — Invory Mini-ERP (MVP)

| | |
|---|---|
| Dokumen | Product Requirements Document |
| Versi | 1.0 (disetujui) |
| Tanggal | 28 November 2026 |
| Acuan | [BRD.md](BRD.md) · [FORMAT-DOKUMEN.md](FORMAT-DOKUMEN.md) |

**Perubahan v0.2:** multi-satuan, harga khusus per pelanggan, PPN bisa diatur perusahaan, modul Purchase Order + penerimaan barang, format dokumen standar.
**Perubahan v0.3:** persetujuan PO, faktor DPP pecahan yang bisa diatur, multi-peran per pengguna, penguncian draft untuk pengguna bersamaan.

## 1. Ringkasan

Aplikasi web untuk mengelola pembelian (PO), stok multi-gudang, surat jalan, dan invoice beserta pembayarannya. Satu sumber data: setiap perubahan stok tercatat di buku mutasi stok, setiap penerimaan bersumber dari PO (atau barang masuk manual), dan setiap invoice bersumber dari surat jalan.

## 2. Peran & Hak Akses

| Modul | Admin | Pembelian | Penjualan | Gudang | Finance | Owner |
|---|---|---|---|---|---|---|
| Master data | CRUD | Pemasok: CRUD | Pelanggan & harga khusus: CRUD | Barang: lihat | Lihat | Lihat |
| Purchase Order | CRUD | Buat, ajukan | – | Lihat | Lihat | Lihat, **setujui/tolak** |
| Penerimaan / barang masuk / transfer / opname | CRUD | Lihat | Lihat | CRUD | – | Lihat |
| Surat jalan | CRUD | – | Buat, posting, batal | Konfirmasi kirim | Lihat | Lihat |
| Invoice | CRUD | – | Buat, posting | – | Lihat, batal | Lihat |
| Pembayaran | CRUD | – | – | – | CRUD | Lihat |
| Laporan | Semua | Pembelian | Penjualan | Stok | Piutang, penjualan | Semua |
| Pengguna & pengaturan | CRUD | – | – | – | Pengaturan pajak | Lihat |

- Satu pengguna boleh punya **lebih dari satu peran**; hak aksesnya gabungan dari semua perannya (AB-16).
- Hak **setujui PO** bisa diberikan ke Owner dan Admin. Pembuat PO tidak bisa menyetujui PO-nya sendiri (AB-14).

## 3. Kebutuhan Fungsional

### 3.1 Master Data (M)

| ID | Kebutuhan | BR |
|---|---|---|
| M-1 | Barang: SKU (unik), nama, kategori, **satuan dasar**, stok minimum (satuan dasar), kena PPN ya/tidak, aktif/nonaktif | BR-1 |
| M-2 | **Satuan barang**: daftar satuan per barang dengan faktor konversi ke satuan dasar (contoh: pcs = 1, dus = 12, karton = 144), harga jual per satuan, harga beli terakhir per satuan. Satuan dasar selalu faktor 1 | BR-14 |
| M-3 | Gudang: kode, nama, alamat. Jumlah gudang tidak dibatasi | BR-3 |
| M-4 | Pelanggan: kode, nama, alamat kirim, alamat tagih, NPWP, termin (hari), kontak | BR-5 |
| M-5 | **Harga khusus pelanggan**: pelanggan + barang + satuan → harga. Dikelola dari halaman pelanggan; impor CSV | BR-15 |
| M-6 | Pemasok: kode, nama, alamat, NPWP, termin, kontak | BR-16 |
| M-7 | Data yang sudah dipakai di transaksi tidak bisa dihapus, hanya dinonaktifkan. Faktor konversi satuan yang sudah dipakai tidak bisa diubah | BR-9 |
| M-8 | Impor barang, satuan, dan saldo awal stok dari CSV | Risiko BRD §9 |

### 3.2 Aturan Satuan & Harga (lintas modul)

- Setiap baris transaksi menyimpan: `unit`, `qty`, `factor` (disalin saat input), `base_qty = qty × factor`. Stok dan kartu stok memakai `base_qty`.
- Kartu stok dan daftar stok bisa ditampilkan dalam satuan lain (contoh: 150 pcs = 1 karton 0 dus 6 pcs).
- Harga default baris jual (SJ/invoice): harga khusus pelanggan untuk barang + satuan itu → harga jual satuan itu (AB-9). Penanda "harga khusus" tampil di baris.
- Harga default baris PO: harga beli terakhir dari pemasok yang sama untuk barang + satuan itu → harga beli terakhir satuan itu.
- Ubah harga manual dicatat di audit log.

### 3.3 Pembelian (PO)

| ID | Kebutuhan | BR |
|---|---|---|
| PO-1 | Buat PO: pemasok, gudang tujuan, tanggal, perkiraan tanggal datang, catatan, baris (barang, satuan, qty, harga, diskon %) | BR-16 |
| PO-2 | PPN di PO mengikuti pengaturan pajak saat PO dibuat (sama seperti invoice, §3.6) | BR-6 |
| PO-3 | **Ajukan persetujuan**: PO draft dikirim ke penyetuju; muncul di daftar "Menunggu Persetujuan" dan dashboard penyetuju | BR-18 |
| PO-3a | **Setujui**: nomor `PO/YYYY/MM/NNNN` terbit, nama & waktu penyetuju tercatat. **Tolak**: wajib alasan, PO kembali ke draft untuk direvisi dan diajukan ulang | AB-13, AB-14 |
| PO-3b | PO yang menunggu persetujuan atau sudah disetujui tidak bisa diedit. Revisi PO yang sudah disetujui = tutup/batal lalu buat PO baru | BR-9 |
| PO-4 | Cetak PDF PO (final hanya setelah disetujui; sebelum itu watermark `DRAFT`) | BR-8, AB-13 |
| PO-5 | Daftar PO dengan kolom qty dipesan / diterima / sisa per baris; filter "Menunggu Persetujuan" | BR-17 |
| PO-6 | Tutup PO manual (dengan alasan) bila sisa barang tidak akan datang | AB-11 |
| PO-7 | Batal PO hanya jika belum ada penerimaan | AB-12 |

Status: `draft → pending_approval → open → partial → received`, `pending_approval → draft` (ditolak), `open|partial → closed`, `open → cancelled`. Hanya PO `open|partial` yang bisa dipilih di penerimaan barang.

### 3.4 Stok Gudang (S)

| ID | Kebutuhan | BR |
|---|---|---|
| S-1 | **Penerimaan Barang (GR)**: pilih PO yang sudah disetujui → baris sisa PO tersalin, staf gudang isi qty yang datang (≤ sisa; lebih dari sisa ditolak dengan pesan jelas). Posting memberi nomor `GR/YYYY/MM/NNNN`, menambah stok, dan memperbarui `received_qty` & status PO | BR-17, AB-11 |
| S-2 | **Barang masuk tanpa PO** (retur, hibah, saldo awal): pemasok opsional, wajib alasan | BR-1 |
| S-3 | **Transfer**: gudang asal → tujuan. Posting = keluar di asal + masuk di tujuan dalam satu transaksi | BR-3 |
| S-4 | **Penyesuaian / Opname**: input qty fisik per barang (boleh dalam beberapa satuan, dijumlah ke satuan dasar); sistem hitung selisih dan posting sebagai mutasi penyesuaian dengan alasan | BR-1 |
| S-5 | Setiap posting menulis baris ke `stock_movements` (barang, gudang, base_qty ±, jenis & ID dokumen, waktu, user) | BR-1 |
| S-6 | Posting ditolak jika stok di gudang terkait akan menjadi minus | BR-2 |
| S-7 | **Kartu stok**: per barang per gudang, rentang tanggal; saldo awal, mutasi, saldo akhir | BR-1 |
| S-8 | Daftar stok saat ini per gudang dengan penanda di bawah stok minimum, plus qty "dalam pesanan" (sisa PO terbuka) | BR-11 |

### 3.5 Surat Jalan (SJ)

| ID | Kebutuhan | BR |
|---|---|---|
| SJ-1 | Buat SJ: pelanggan, gudang asal, alamat kirim (default dari pelanggan), tanggal, sopir/kendaraan, catatan, baris (barang, satuan, qty, harga default per §3.2) | BR-4 |
| SJ-2 | Draft bisa diedit/dihapus. Posting memberi nomor `SJ/YYYY/MM/NNNN` dan mengurangi stok | AB-1, BR-4 |
| SJ-3 | Cetak PDF sesuai [FORMAT-DOKUMEN.md](FORMAT-DOKUMEN.md) §3 (tanpa harga) | BR-8 |
| SJ-4 | Konfirmasi terkirim: tanggal terima, nama penerima | BR-5 |
| SJ-5 | Batal (dengan alasan): stok kembali; hanya jika belum masuk invoice aktif | AB-3 |
| SJ-6 | Daftar SJ dengan filter status, pelanggan, tanggal, dan penanda "belum ditagih" | BO-2 |

Status: `draft → posted → delivered`, `posted|delivered → cancelled`.

### 3.6 Pajak (TAX)

| ID | Kebutuhan | BR |
|---|---|---|
| TAX-1 | Pengaturan perusahaan: **PPN aktif** (ya/tidak), **tarif PPN** (%), **faktor DPP** sebagai pecahan pembilang/penyebut (default 11/12; isi 1/1 untuk DPP penuh), **harga termasuk PPN** (ya/tidak). Perubahan pengaturan tercatat di audit log | BR-6, AB-15 |
| TAX-2 | Bila PPN nonaktif, invoice dan PO tidak menampilkan baris DPP/PPN dan judul dokumen tetap "INVOICE" (bukan faktur pajak) | BR-6 |
| TAX-3 | Pengaturan disalin ke dokumen saat dibuat (`tax_enabled`, `tax_rate`, `dpp_num`, `dpp_den`, `price_includes_tax`); dokumen lama tidak berubah | AB-10 |
| TAX-4 | Per dokumen, PPN boleh dimatikan manual (contoh: pelanggan bebas PPN), tercatat di audit log | BR-6 |
| TAX-5 | Barang dengan "kena PPN = tidak" dikecualikan dari DPP | BR-6 |

Perhitungan (semua dalam rupiah bulat, pembulatan per dokumen, bukan per baris):

```
Kena = Σ baris kena PPN setelah diskon baris − porsi diskon total
Jika harga belum termasuk PPN:
  DPP = round(Kena × pembilang / penyebut)        -- faktor_DPP = pembilang/penyebut
  PPN = round(DPP × tarif)
  Total = Σ semua baris − diskon total + PPN
Jika harga termasuk PPN:
  Harga_jual = round(Kena × penyebut / (penyebut + tarif × pembilang))
  DPP = round(Harga_jual × pembilang / penyebut)
  PPN = Kena − Harga_jual
  Total = Σ semua baris − diskon total
```

Hitung pakai integer/desimal tepat (bukan float). Fungsi hitung pajak wajib punya unit test dengan kasus: PPN nonaktif, belum termasuk, termasuk, faktor DPP 11/12 dan 1/1, campuran barang kena/tidak kena PPN, diskon total.

### 3.7 Invoice (INV)

| ID | Kebutuhan | BR |
|---|---|---|
| INV-1 | Buat invoice: pilih pelanggan, centang satu/lebih SJ yang belum ditagih; baris tersalin dari SJ (qty & satuan terkunci, harga bisa diubah) | BR-5, AB-2 |
| INV-2 | Baris tambahan non-stok (ongkir, jasa) | BR-13 |
| INV-3 | Diskon per baris (%) dan diskon total (nominal) | – |
| INV-4 | PPN dihitung sesuai §3.6 | BR-6 |
| INV-5 | Posting memberi nomor `INV/YYYY/MM/NNNN`; jatuh tempo = tanggal + termin pelanggan | AB-1, AB-7 |
| INV-6 | Cetak PDF sesuai [FORMAT-DOKUMEN.md](FORMAT-DOKUMEN.md) §4 | BR-8 |
| INV-7 | Batal (dengan alasan) hanya jika belum ada pembayaran; SJ terkait kembali "belum ditagih" | AB-4 |

Status: `draft → unpaid → partial → paid`, `unpaid → cancelled`. Status `overdue` adalah turunan (unpaid/partial dan lewat jatuh tempo), tidak disimpan.

### 3.8 Pembayaran (PAY)

| ID | Kebutuhan | BR |
|---|---|---|
| PAY-1 | Catat pembayaran: invoice, tanggal, nominal, metode (transfer/tunai/giro), referensi, catatan | BR-7 |
| PAY-2 | Nominal ≤ sisa tagihan | AB-5 |
| PAY-3 | Status invoice diperbarui otomatis dari total pembayaran | BR-7 |
| PAY-4 | Hapus pembayaran hanya oleh Admin/Finance, tercatat di audit log | BR-9 |
| PAY-5 | Cetak kuitansi pembayaran ([FORMAT-DOKUMEN.md](FORMAT-DOKUMEN.md) §5) | BR-8 |

### 3.9 Laporan (R)

| ID | Laporan | Filter |
|---|---|---|
| R-1 | Stok saat ini (+ dalam pesanan) | Gudang, kategori, di bawah minimum, satuan tampilan |
| R-2 | Kartu stok | Barang, gudang, tanggal |
| R-3 | Penjualan | Tanggal, pelanggan, barang |
| R-4 | Piutang & umur piutang (0–30, 31–60, 61–90, >90 hari) | Pelanggan, per tanggal |
| R-5 | SJ belum ditagih | Pelanggan, tanggal |
| R-6 | Pembelian & PO outstanding (sisa belum diterima) | Pemasok, tanggal, status |
| R-7 | Rekap PPN keluaran per bulan | Bulan |

Semua laporan bisa diekspor CSV (BR-12).

### 3.10 Sistem (SYS)

| ID | Kebutuhan |
|---|---|
| SYS-1 | Login email + password; reset password via email |
| SYS-2 | Kelola pengguna dan peran; satu pengguna bisa punya beberapa peran |
| SYS-3 | Pengaturan perusahaan: nama, alamat, NPWP, logo, telepon, email, rekening bank, termin default, pengaturan pajak (§3.6), penanda tangan dokumen |
| SYS-4 | Audit log: siapa, kapan, aksi (posting, batal, tutup, hapus, ubah harga, ubah pengaturan pajak) pada dokumen apa |
| SYS-5 | Dashboard sesuai peran: PO menunggu persetujuan (penyetuju), stok di bawah minimum, PO terlambat datang, SJ belum ditagih, piutang jatuh tempo, penjualan bulan ini |
| SYS-6 | Notifikasi dalam aplikasi: PO diajukan (ke penyetuju), PO disetujui/ditolak (ke pembuat) |

## 4. User Stories Utama

1. Sebagai **staf pembelian**, saya membuat PO dan mengajukannya ke atasan. *Kriteria:* harga default dari harga beli terakhir; PO tidak bisa dicetak final sebelum disetujui.
1a. Sebagai **owner**, saya menyetujui atau menolak PO. *Kriteria:* setuju = nomor PO terbit dan PDF final bisa dicetak; tolak = wajib alasan, PO kembali ke pembuat; saya tidak bisa menyetujui PO buatan saya sendiri.
2. Sebagai **staf gudang**, saya menerima barang dari PO yang datang sebagian. *Kriteria:* PO berstatus `partial`, sisa qty terlihat; penerimaan melebihi sisa ditolak.
3. Sebagai **admin penjualan**, saya membuat surat jalan dalam satuan karton untuk pelanggan dengan harga khusus. *Kriteria:* harga khusus terisi otomatis; stok berkurang 144 pcs per karton.
4. Sebagai **admin penjualan**, saya membuat satu invoice dari beberapa surat jalan pelanggan yang sama. *Kriteria:* SJ yang sudah ditagih tidak muncul di pilihan.
5. Sebagai **admin**, saya menonaktifkan PPN karena perusahaan belum PKP. *Kriteria:* invoice baru tanpa PPN; invoice lama tetap dengan PPN.
6. Sebagai **finance**, saya mencatat pembayaran cicilan. *Kriteria:* status `partial`, lalu `paid` saat lunas; kelebihan bayar ditolak.
7. Sebagai **owner**, saya melihat umur piutang agar bisa menagih pelanggan yang telat.
8. Sebagai **staf gudang**, saya melakukan stock opname dengan menghitung karton dan pcs eceran. *Kriteria:* selisih tercatat sebagai mutasi penyesuaian dengan alasan.

## 5. Model Data (inti)

```
company_settings(name, address, npwp, logo, phone, email, bank_accounts JSON, default_term_days,
                 tax_enabled, tax_rate, dpp_num, dpp_den CHECK (dpp_den > 0), price_includes_tax, signer_name)
users(id, name, email, password_hash, roles TEXT[], active)
notifications(id, user_id, message, link, read_at, created_at)

items(id, sku UNIQUE, name, category, base_unit, min_stock, taxable, active)
item_units(id, item_id, unit, factor CHECK (factor > 0), sell_price, last_buy_price,
           UNIQUE(item_id, unit))                         -- base_unit selalu ada dengan factor 1
warehouses(id, code UNIQUE, name, address, active)
customers(id, code UNIQUE, name, ship_address, bill_address, npwp, term_days, active)
customer_prices(customer_id, item_id, unit, price, PRIMARY KEY(customer_id, item_id, unit))
suppliers(id, code UNIQUE, name, address, npwp, term_days, active)

-- Kolom baris standar (semua *_lines): item_id, unit, qty, factor, base_qty
-- Kolom pajak standar (PO & invoice): tax_enabled, tax_rate, dpp_num, dpp_den, price_includes_tax,
--                                     subtotal, discount, dpp, tax, total
-- Kolom versi (semua header dokumen): version INT, dinaikkan tiap simpan (optimistic lock)

purchase_orders(id, number UNIQUE NULL, date, expected_date, supplier_id, warehouse_id, status,
                created_by, submitted_at, approved_by CHECK (approved_by <> created_by), approved_at,
                reject_reason, close_reason, <pajak standar>, note)
purchase_order_lines(id, po_id, <baris standar>, price, discount_pct, amount,
                     received_base_qty CHECK (received_base_qty <= base_qty))

stock_docs(id, type[GR|IN|TRANSFER|ADJUST], number, date, warehouse_id, to_warehouse_id,
           supplier_id, po_id NULL, status, reason, note)
stock_doc_lines(id, doc_id, po_line_id NULL, <baris standar>, cost)

delivery_orders(id, number UNIQUE, date, customer_id, warehouse_id, ship_address, driver, vehicle,
                status, delivered_at, received_by, cancel_reason)
delivery_order_lines(id, do_id, <baris standar>, price, price_source[CUSTOMER|DEFAULT|MANUAL])

invoices(id, number UNIQUE, date, due_date, customer_id, <pajak standar>, paid_amount,
         status, cancel_reason)
invoice_lines(id, invoice_id, do_line_id NULL, item_id NULL, unit, description, qty, price,
              discount_pct, amount, taxable)
payments(id, invoice_id, number UNIQUE, date, amount, method, reference, note)

stock_movements(id, item_id, warehouse_id, base_qty(±), source_type, source_id, created_at, user_id)
stock_balances(item_id, warehouse_id, qty CHECK (qty >= 0), PRIMARY KEY(item_id, warehouse_id))
doc_sequences(prefix, year, month, last_no, PRIMARY KEY(prefix, year, month))
audit_logs(id, user_id, action, entity, entity_id, data JSON, created_at)
```

Keputusan desain:
- **Stok tidak minus dijaga database** (`CHECK qty >= 0` di `stock_balances`). Mutasi dan saldo ditulis dalam satu transaksi DB.
- **Penerimaan tidak melebihi PO dijaga database** (`CHECK received_base_qty <= base_qty`).
- **Penyetuju ≠ pembuat dijaga database** (`CHECK approved_by <> created_by`).
- **Pengguna bersamaan:** draft dikunci optimistik lewat kolom `version` (simpan dengan versi lama ditolak). Posting memakai row lock (`SELECT … FOR UPDATE`) pada saldo stok dan nomor dokumen, jadi dua posting bersamaan tidak bisa membuat stok minus atau nomor dobel.
- **Faktor konversi disalin ke baris**, jadi riwayat tetap benar walau master satuan berubah.
- **Pengaturan pajak disalin ke dokumen** (AB-10), jadi invoice lama tidak berubah saat pengaturan diganti.
- **Satu baris SJ satu invoice** (AB-2): partial unique index `UNIQUE(do_line_id) WHERE invoice aktif`, atau hapus tautan saat invoice batal.
- **Nomor dokumen** dari `doc_sequences` dengan `SELECT … FOR UPDATE` di transaksi posting.
- **Uang** disimpan sebagai integer rupiah (`BIGINT`). Qty sebagai `NUMERIC(18,4)` untuk satuan pecahan (kg, meter).

## 6. Halaman (Sitemap)

```
Login
Dashboard
Master     ─ Barang (+ satuan) · Gudang · Pelanggan (+ harga khusus) · Pemasok
Pembelian  ─ Purchase Order · Menunggu Persetujuan · Penerimaan Barang
Gudang     ─ Stok Saat Ini · Barang Masuk · Transfer · Stock Opname · Kartu Stok
Penjualan  ─ Surat Jalan · Invoice · Pembayaran
Laporan    ─ Penjualan · Pembelian · Piutang · SJ Belum Ditagih · Rekap PPN
Pengaturan ─ Perusahaan · Pajak · Pengguna · Audit Log
```

Setiap dokumen: halaman daftar (filter + pencarian) dan halaman form/detail dengan tombol sesuai status dan peran (Simpan Draft, Ajukan, Setujui, Tolak, Posting, Cetak, Tutup, Batal).

## 7. Kebutuhan Non-Fungsional

| ID | Kebutuhan |
|---|---|
| NF-1 | Halaman daftar dan form < 2 detik untuk 50.000 baris mutasi stok |
| NF-2 | Posting dokumen atomik: gagal sebagian = gagal semua |
| NF-3 | Password di-hash (bcrypt/argon2), HTTPS, sesi kedaluwarsa 8 jam idle |
| NF-4 | Otorisasi dicek di server pada setiap endpoint, bukan hanya disembunyikan di UI |
| NF-5 | Backup database harian, retensi 30 hari |
| NF-6 | Responsif: penerimaan barang, opname, dan konfirmasi kirim usable di layar HP |
| NF-7 | Bahasa Indonesia; format tanggal `DD/MM/YYYY`, angka `1.234.567` |
| NF-8 | Zona waktu Asia/Jakarta untuk penomoran dan laporan |
| NF-9 | Cetak dokumen di kertas A4 (SJ boleh A5/setengah A4) |
| NF-10 | Mendukung minimal 20 pengguna aktif bersamaan tanpa penurunan kinerja di NF-1 |

## 8. Teknologi

Monolit sederhana, satu database, satu deploy. Disetujui 28/11/2026.

| Lapisan | Pilihan | Alasan |
|---|---|---|
| Aplikasi | Next.js (App Router) + TypeScript, Server Actions untuk mutasi | Satu codebase untuk UI dan API |
| Database | PostgreSQL | Transaksi, CHECK constraint, partial index, row lock untuk penomoran |
| ORM | Drizzle ORM + drizzle-kit | Mendukung CHECK constraint, partial index, dan `SELECT … FOR UPDATE` langsung di skema/query; semua aturan database di §5 butuh ini |
| PDF | Render HTML + print CSS di browser (`window.print`) | Tanpa library PDF tambahan; upgrade ke server-side PDF jika perlu kirim email otomatis |
| Auth | Better Auth (email + password, reset password, adapter Drizzle) | Tidak membuat auth sendiri; peran disimpan di tabel `users` dan dicek di setiap Server Action |
| Validasi | Zod | Validasi input di server, skema sama dipakai form |
| UI | Tailwind CSS + shadcn/ui | Komponen form/tabel siap pakai, responsif |
| Hosting | VPS / Railway / Render + Postgres terkelola | Murah, backup otomatis |

## 9. Rencana Rilis

| Fase | Isi | Estimasi |
|---|---|---|
| 0 | ~~Finalisasi stack, pertanyaan terbuka, format dokumen~~ — selesai 28/11/2026 | – |
| 1 | Auth, pengguna, pengaturan (termasuk pajak), master data + multi-satuan + harga khusus, impor CSV | 2,5 minggu |
| 2 | Stok: barang masuk, transfer, opname, kartu stok, stok saat ini | 2 minggu |
| 3 | Purchase Order + persetujuan + notifikasi + penerimaan barang + cetak PO | 2,5 minggu |
| 4 | Surat jalan + cetak | 1,5 minggu |
| 5 | Invoice, perhitungan pajak, cetak, pembayaran, kuitansi | 2 minggu |
| 6 | Laporan, dashboard, audit log | 1,5 minggu |
| 7 | UAT, saldo awal, pelatihan, go-live (paralel Excel 2 minggu) | 2 minggu |

Total ± 14 minggu untuk 1–2 developer (fase 1–7).

## 10. Fase Berikutnya (Backlog)

Tagihan pemasok & hutang dagang · approval PO bertingkat / batas nominal · notifikasi email/WA · Sales Order/quotation · harga per periode/volume/grup pelanggan · batch/expired · e-Faktur (Coretax) · kirim dokumen via email/WA · retur penjualan & pembelian · integrasi akuntansi.

## 11. Kriteria Penerimaan MVP

- Alur lengkap PO → persetujuan → penerimaan (bertahap) → SJ → invoice → pembayaran lunas berjalan tanpa input ulang data.
- PO yang belum disetujui tidak bisa diterima barangnya; pembuat PO tidak bisa menyetujui PO sendiri.
- Penerimaan melebihi sisa PO ditolak.
- Dua pengguna menyimpan draft yang sama: penyimpanan kedua ditolak, tidak menimpa diam-diam.
- Stok tidak pernah minus, termasuk saat dua pengguna memposting bersamaan.
- Nomor dokumen unik dan urut walau diposting bersamaan.
- Saldo di kartu stok = saldo di stok saat ini untuk semua barang/gudang, dalam satuan dasar.
- Transaksi dalam satuan non-dasar mengubah stok sebesar `qty × faktor`.
- Harga khusus pelanggan terisi otomatis di SJ.
- Mengubah pengaturan PPN (termasuk faktor DPP) tidak mengubah total invoice yang sudah ada.
- Total piutang di laporan = Σ(total − terbayar) invoice aktif.
