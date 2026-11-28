<img src="assets/icon.svg" width="64" height="64" alt="">

# Invory

Mini-ERP untuk pengelolaan pembelian (PO), stok multi-gudang, surat jalan, dan invoice (acuan: [docs/BRD.md](docs/BRD.md) · [docs/PRD.md](docs/PRD.md)).

## Cakupan Terimplementasi

### Fase 1 — Fondasi, Pengaturan & Master Data
- **Autentikasi & Multi-Peran (RBAC)**: Login email + password (Better Auth), reset password, sesi idle 8 jam, dukungan multi-peran per pengguna, proteksi rute & Server Action di server.
- **Pengaturan**: Profil perusahaan (kop dokumen, logo, rekening bank, termin default), pengaturan pajak PPN (status PKP, tarif, faktor DPP pecahan seperti `11/12` atau `1/1`, harga termasuk/belum termasuk PPN + simulasi langsung), manajemen pengguna, dan Audit Log.
- **Master Data & Impor CSV**: Barang & multi-satuan (konversi eksak ke satuan dasar, proteksi M-7), Gudang, Pelanggan & Harga Khusus, Pemasok, serta Impor CSV (Barang & Satuan, Saldo Awal Stok, Harga Khusus Pelanggan).

### Fase 2 — Stok Gudang
- **Stok Saat Ini** (`/gudang/stok`): Saldo per gudang, qty dalam pesanan PO terbuka, filter gudang/kategori/di bawah minimum, toggle tampilan satuan dasar vs multi-satuan, serta ekspor CSV (`/api/export/stok`).
- **Barang Masuk Tanpa PO** (`/gudang/barang-masuk`): Draft dengan optimistic lock (`version`), posting menerbitkan nomor `BM/YYYY/MM/NNNN` atomik, dan pembatalan dengan alasan.
- **Transfer Antar Gudang** (`/gudang/transfer`): Perpindahan stok antar gudang dalam satu transaksi atomik (`TR/YYYY/MM/NNNN`) dan proteksi anti-stok minus (`SELECT ... FOR UPDATE`).
- **Stock Opname / Penyesuaian** (`/gudang/opname`): Hitung stok fisik multi-satuan, hitung selisih otomatis terhadap stok sistem saat posting (`ADJ/YYYY/MM/NNNN`), serta pembatalan.
- **Kartu Stok** (`/gudang/kartu-stok`): Riwayat kronologis saldo awal, mutasi masuk/keluar, saldo berjalan, tautan dokumen sumber, dan ekspor CSV (`/api/export/kartu-stok`).

### Fase 3 — Pembelian (Purchase Order & Penerimaan Barang)
- **Purchase Order** (`/pembelian/po`): Pembuatan PO dengan default harga PO terakhir pemasok/barang, salinan pengaturan pajak (`AB-10`), toggle PPN per dokumen (`TAX-4`), perhitungan DPP/PPN presisi, tutup PO manual, serta batal PO (hanya jika belum ada penerimaan `AB-12`).
- **Persetujuan PO 1 Tingkat** (`/pembelian/persetujuan`): Antrean persetujuan untuk Owner/Admin, pemblokiran persetujuan PO buatan sendiri (`AB-14` di aplikasi & DB `CHECK`), penolakan wajib alasan kembali ke draft, penerbitan nomor `PO/YYYY/MM/NNNN` saat disetujui (`AB-13`), serta notifikasi dalam aplikasi (`SYS-6`).
- **Cetak PDF PO** (`/pembelian/po/[id]/cetak`): Format A4 sesuai [FORMAT-DOKUMEN.md](docs/FORMAT-DOKUMEN.md) §2 dengan watermark `DRAFT` / `BATAL` jika belum final.
- **Penerimaan Barang (`GR`)** (`/pembelian/penerimaan`): Mengacu pada PO yang disetujui, mendukung penerimaan bertahap (`partial` → `received`), penolakan melebihi sisa PO (`AB-11` di transaksi & DB `CHECK`), penerbitan nomor `GR/YYYY/MM/NNNN`, serta pembatalan penerimaan.

### Fase 4 — Penjualan (Surat Jalan & Cetak PDF)
- **Surat Jalan** (`/penjualan/surat-jalan`): Pembuatan SJ dengan pengisian otomatis alamat kirim dan harga jual default pelanggan → harga standar satuan (`AB-9`, penanda `Harga Khusus`/`Harga Standar`/`Manual`), daftar SJ dengan filter status/pelanggan/tanggal/penanda `Belum Ditagih` (`SJ-6`), pengurangan stok atomik saat posting dengan nomor `SJ/YYYY/MM/NNNN`, konfirmasi pengiriman terkirim (`SJ-4`), serta pembatalan SJ yang mengembalikan saldo stok (`AB-3`).
- **Cetak PDF Surat Jalan** (`/penjualan/surat-jalan/[id]/cetak`): Format standar **tanpa harga** sesuai [FORMAT-DOKUMEN.md](docs/FORMAT-DOKUMEN.md) §3 dalam **3 lembar** (`Lembar 1 – Pelanggan`, `Lembar 2 – Kembali ke Admin`, `Lembar 3 – Gudang`) dengan pilihan kertas **A4 Portrait** atau **A5 Landscape** serta watermark `DRAFT` / `BATAL`.

### Fase 5 — Penjualan (Invoice, Pajak, Pembayaran & Kuitansi)
- **Invoice Penjualan** (`/penjualan/invoice`): Pembuatan invoice dari satu atau beberapa Surat Jalan belum ditagih (penguncian 1 baris SJ = 1 invoice aktif via partial unique index `AB-2`, qty & satuan terkunci), dukungan baris non-stok seperti ongkos kirim/jasa (`BR-13`), salinan pengaturan pajak (`AB-10`), toggle PPN per dokumen (`TAX-4`), perhitungan DPP pecahan & PPN eksak, jatuh tempo otomatis dari termin pelanggan (`AB-7`), penerbitan nomor `INV/YYYY/MM/NNNN`, serta pembatalan invoice tanpa pembayaran yang mengembalikan SJ menjadi belum ditagih (`AB-4`, `INV-7`).
- **Cetak PDF Invoice** (`/penjualan/invoice/[id]/cetak`): Format A4 sesuai [FORMAT-DOKUMEN.md](docs/FORMAT-DOKUMEN.md) §4 lengkap dengan Terbilang, NPWP bersyarat PKP, blok pembayaran bank, rincian DPP/PPN, dibayar/sisa, dan watermark `DRAFT` / `BATAL`.
- **Pembayaran & Kuitansi** (`/penjualan/pembayaran`): Pencatatan pembayaran penuh maupun cicilan (`AB-5` batas sisa tagihan, nomor `KW/YYYY/MM/NNNN`, status invoice otomatis `unpaid → partial → paid`), penghapusan pembayaran oleh Admin/Finance (`PAY-4`), serta cetak kuitansi resmi format A5 landscape (`/penjualan/pembayaran/[id]/cetak`) sesuai [FORMAT-DOKUMEN.md](docs/FORMAT-DOKUMEN.md) §5.

### Fase 6 — Laporan, Dashboard & Audit Log
- **Laporan Penjualan** (`/laporan/penjualan` · CSV `/api/export/penjualan`): Omzet per periode, filter pelanggan & barang, tampilan ringkasan per invoice maupun rincian per baris item (`R-3`).
- **Laporan Pembelian & PO Outstanding** (`/laporan/pembelian` · CSV `/api/export/pembelian`): Status pemenuhan PO dan daftar baris barang sisa belum diterima (`R-6`).
- **Laporan Piutang & Umur Piutang** (`/laporan/piutang` · CSV `/api/export/piutang`): Rekap per pelanggan dan rincian invoice menurut 5 bucket umur (`Belum Jatuh Tempo`, `1–30`, `31–60`, `61–90`, `> 90 hari`) mendukung cut-off tanggal historis (`R-4`).
- **Laporan SJ Belum Ditagih** (`/laporan/sj-belum-ditagih` · CSV `/api/export/sj-belum-ditagih`): Pemantauan pengiriman yang belum dibuatkan invoice beserta pintasan pembuatan invoice (`R-5`).
- **Rekap PPN Keluaran Bulanan** (`/laporan/rekap-ppn` · CSV `/api/export/rekap-ppn`): Total DPP, PPN, dan invoice kena/tidak kena PPN per bulan (`R-7`).
- **Audit Log** (`/pengaturan/audit-log` · CSV `/api/export/audit-log`): Filter entitas, aksi, rentang tanggal, tautan dokumen, dan ekspor CSV (`SYS-4`).

### Fase 7 — UAT, Saldo Awal, Pelatihan & Go-Live
- **Uji Penerimaan MVP Otomatis (`pnpm uat:verify`)**: Verifikasi otomatis seluruh **11 Kriteria Penerimaan MVP** ([PRD.md](docs/PRD.md) §11) langsung terhadap PostgreSQL, termasuk uji konkurensi pemotongan stok paralel (`SELECT ... FOR UPDATE`), penomoran dokumen paralel (`doc_sequences`), constraint database, optimistic lock draft, dan akurasi laporan piutang.
- **Data Latihan UAT & Template Saldo Awal**: Skrip `pnpm db:seed:uat` untuk menyiapkan akun latihan 6 peran, multi-gudang, barang multi-satuan, harga khusus, dan saldo awal latihan; ditambah template CSV siap impor di [docs/templates/](docs/templates/).
- **Checklist UAT & Playbook Go-Live**: Panduan pengujian terstruktur di [docs/UAT-CHECKLIST.md](docs/UAT-CHECKLIST.md) serta prosedur cut-off stock opname, pelatihan per peran, jadwal paralel Excel 2 minggu, dan penghentian Excel di [docs/GO-LIVE-PLAYBOOK.md](docs/GO-LIVE-PLAYBOOK.md).
- **Kesiapan Operasional & Backup Harian (`NF-5`)**: Endpoint monitoring kesehatan aplikasi + database (`GET /api/health`) dan skrip operasional [scripts/backup-db.sh](scripts/backup-db.sh) (retensi 30 hari otomatis) serta [scripts/restore-db.sh](scripts/restore-db.sh).

## Menjalankan Secara Lokal

1. Salin environment dan sesuaikan bila perlu:

   ```bash
   cp .env.example .env.local
   ```

2. Jalankan PostgreSQL dengan Docker:

   ```bash
   docker compose up -d
   ```

3. Push skema database & jalankan seed awal (gunakan `db:seed:uat` khusus untuk lingkungan latihan/UAT):

   ```bash
   pnpm db:push
   pnpm db:seed
   # Opsional khusus UAT/pelatihan:
   # pnpm db:seed:uat
   ```

4. Jalankan aplikasi:

   ```bash
   pnpm dev
   ```

5. Buka `http://localhost:3000` dan masuk dengan akun admin bawaan (atau cek `GET http://localhost:3000/api/health`):
   - **Email:** `admin@invory.local`
   - **Password:** `admin12345`

## Perintah Verifikasi & Operasional

```bash
pnpm typecheck          # TypeScript check
pnpm lint               # ESLint
pnpm test               # Unit tests (Vitest)
pnpm build              # Production Next.js build
pnpm uat:verify         # Uji UAT otomatis 11 kriteria MVP + konkurensi (live DB)
./scripts/backup-db.sh  # Backup PostgreSQL terkompresi (retensi 30 hari)
```
