# Playbook Go-Live, Saldo Awal, Pelatihan & Operasional Harian — Invory Mini-ERP

| | |
|---|---|
| Dokumen | Panduan Implementasi Go-Live (Fase 7) |
| Acuan | [PRD.md](PRD.md) (§7 NF-5, §9 Fase 7) · [BRD.md](BRD.md) (§9 Risiko) · [UAT-CHECKLIST.md](UAT-CHECKLIST.md) |
| Template CSV | [docs/templates/](templates/) |

---

## 1. Checklist Pra-Go-Live Infrastruktur & Keamanan

Sebelum membuka akses ke seluruh staf, pastikan seluruh butir berikut terpenuhi pada server produksi:

1. **Variabel Lingkungan (`.env.local` / env container):**
   - `DATABASE_URL` mengarah ke PostgreSQL produksi dengan user berizin terbatas.
   - `BETTER_AUTH_SECRET` diisi string acak minimal 32 karakter (jangan gunakan nilai contoh `.env.example`).
   - `BETTER_AUTH_URL` dan `NEXT_PUBLIC_APP_URL` menggunakan domain HTTPS produksi (`https://erp.perusahaananda.com`).
   - Konfigurasi `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` aktif agar fitur **Lupa Password** mengirim email ke pengguna.
2. **Keamanan Jaringan & Sesi (NF-3):**
   - Akses aplikasi dibungkus HTTPS melalui reverse proxy (Nginx / Caddy / managed TLS).
   - Port PostgreSQL (`5432`) tidak dibuka ke internet publik.
3. **Pembersihan Data Latihan & Kredensial Awal:**
   - Pastikan database produksi dimulai dari `pnpm db:push && pnpm db:seed` (bukan `db:seed:uat` yang berisi data sampel), **atau** nonaktifkan seluruh akun latihan UAT melalui `/pengaturan/pengguna`.
   - Segera masuk sebagai `admin@invory.local`, ubah password default `admin12345`, dan buat akun per pengguna sesuai peran masing-masing.
4. **Verifikasi Healthcheck Endpoint:**
   - Pastikan monitor uptime (Uptime Kuma / Railway / Render / cron) memanggil `GET /api/health` dan menerima HTTP `200` dengan `{"status":"ok","db":"connected",...}`.

---

## 2. Prosedur Cut-Off, Stock Opname & Impor Saldo Awal

> **Mitigasi Risiko BRD §9 ("Saldo awal stok tidak akurat"):** Impor hanya dilakukan setelah stock opname fisik cut-off selesai dihitung dan ditandatangani kepala gudang & owner.

Ikuti urutan langkah di bawah ini secara berurutan agar seluruh validasi referensial berhasil tanpa error:

### Langkah 1 — Profil Perusahaan & Pajak
1. Buka `/pengaturan/perusahaan`: lengkapi nama resmi perusahaan, alamat lengkap, NPWP, logo (untuk kop PO/SJ/Invoice/Kuitansi), nomor telepon, email, daftar rekening bank, termin default, dan nama penanda tangan dokumen.
2. Buka `/pengaturan/pajak`: atur status PKP (`PPN Aktif`), tarif PPN (`12%` atau sesuai aturan berlaku), faktor DPP pecahan (misal `11/12` atau `1/1`), dan opsi harga termasuk/belum termasuk PPN. Uji angka di panel simulasi.

### Langkah 2 — Master Gudang, Pemasok & Pelanggan
1. Buka `/master/gudang`: daftarkan seluruh gudang aktif (`GDG-01`, `GDG-02`, dst.).
2. Buka `/master/pemasok`: input daftar pemasok aktif beserta termin pembelian.
3. Buka `/master/pelanggan`: input seluruh pelanggan aktif, alamat kirim, alamat tagih, NPWP, dan termin (hari).

### Langkah 3 — Impor Barang & Multi-Satuan (`/master/impor`)
1. Siapkan file CSV mengacu pada template [`impor-barang-satuan.csv`](templates/impor-barang-satuan.csv).
2. Kolom wajib: `sku,name,category,base_unit,min_stock,taxable,unit,factor,sell_price,last_buy_price`.
   - Setiap barang **wajib memiliki 1 baris untuk `base_unit` dengan `factor = 1`**.
   - Jika satu barang memiliki beberapa satuan (mis. `pcs`, `dus`, `karton`), ulangi kolom barangnya pada beberapa baris dengan `unit` dan `factor` berbeda.
   - Nilai `taxable` menggunakan `ya` atau `tidak`.
3. Unggah atau tempel ke tab **Barang & Multi-Satuan**, klik **Pratinjau & Validasi**, pastikan 0 error, lalu klik **Konfirmasi & Impor**.

### Langkah 4 — Impor Saldo Awal Stok (`/master/impor?tab=opening-stock`)
1. Hentikan transaksi gudang sementara saat pencacahan cut-off (mis. Minggu sore sebelum Senin Go-Live).
2. Catat jumlah fisik bersih per gudang ke template [`impor-saldo-awal.csv`](templates/impor-saldo-awal.csv).
   - Kolom wajib: `warehouse_code,sku,unit,qty,cost,date` (format tanggal `YYYY-MM-DD`).
   - Pastikan `warehouse_code`, `sku`, dan `unit` sudah terdaftar di Langkah 2–3.
3. Unggah ke tab **Saldo Awal Stok**, periksa kolom konversi **Qty Satuan Dasar**, lalu klik **Posting Saldo Awal**.
   - Sistem otomatis menerbitkan dokumen **Barang Masuk (`BM/YYYY/MM/NNNN`)** berstatus `posted`, mencatat Kartu Stok, dan mengisi saldo awal gudang secara atomik.

### Langkah 5 — Impor Harga Khusus Pelanggan (`/master/impor?tab=customer-prices`)
1. Siapkan daftar kontrak harga per pelanggan mengacu pada template [`impor-harga-khusus.csv`](templates/impor-harga-khusus.csv).
2. Kolom wajib: `customer_code,sku,unit,price`.
3. Pratinjau dan klik **Konfirmasi & Impor**.

### Langkah 6 — Rekonsiliasi Saldo Awal (Wajib Sebelum Transaksi Hari-1)
- Buka `/gudang/stok` dan klik **Ekspor CSV**. Bandingkan seluruh SKU & qty satuan dasar terhadap lembar opname fisik cut-off.
- Pastikan nilai **0 selisih** sebelum penjualan/penerimaan hari pertama dimulai.

---

## 3. Panduan Pelatihan per Peran (6 Sesi Singkat)

Gunakan akun latihan (`pnpm db:seed:uat`) di server staging/latihan sebelum Go-Live:

| Sesi | Peserta | Durasi | Materi Praktik Wajib |
|---|---|---|---|
| **1. Fondasi Admin** | Admin | 45 mnt | Manajemen pengguna & multi-peran, pengaturan perusahaan & rekening bank, ekspor/baca Audit Log (`/pengaturan/audit-log`), impor CSV. |
| **2. Pembelian & Persetujuan** | Staf Pembelian & Owner | 45 mnt | Buat PO (`/pembelian/po/baru`), ajukan persetujuan, cara Owner setujui/tolak dengan alasan (`/pembelian/persetujuan`), cek notifikasi lonceng, tutup PO manual vs batal PO, cetak PDF PO A4. |
| **3. Operasional Gudang** | Staf Gudang (HP/Tablet & Desktop) | 45 mnt | Penerimaan Barang bertahap dari PO (`/pembelian/penerimaan/baru`), Barang Masuk tanpa PO, Transfer antar gudang, Stock Opname multi-satuan, Kartu Stok & cek stok minimum. |
| **4. Penjualan & Surat Jalan** | Admin Penjualan | 45 mnt | Buat SJ & cek indikator `Harga Khusus` vs `Harga Standar`, cetak 3 lembar SJ A4/A5 (tanpa harga), konfirmasi pengiriman terkirim, pantau filter `Belum Ditagih`. |
| **5. Invoice, PPN & Penagihan** | Staf Finance | 45 mnt | Gabung ≥1 SJ menjadi Invoice, tambah baris ongkir/jasa non-stok, toggle PPN per dokumen, cetak Invoice A4 + Terbilang, catat cicilan/pelunasan & cetak Kuitansi A5, hapus pembayaran salah, pengaturan pajak. |
| **6. Kontrol Eksekutif** | Owner / Manajer | 30 mnt | Membaca Dashboard (PO menunggu approval, PO telat, stok minimum, SJ belum ditagih, piutang jatuh tempo), laporan Penjualan, Umur Piutang, Pembelian Outstanding, Rekap PPN, dan ekspor CSV. |

---

## 4. Rencana Paralel Excel 2 Minggu & Kriteria Penghentian Excel

Sesuai PRD §9 Fase 7 dan BRD §9 Risiko (*"Pengguna tetap pakai Excel → data ganda"*), masa transisi berjalan selama **2 minggu kalender** dengan disiplin ketat:

### Minggu 1 — Input Paralel & Rekonsiliasi Harian
- Setiap PO, GR, Surat Jalan, Invoice, dan Pembayaran dicatat di Invory **terlebih dahulu**, lalu direkap ke Excel seperti biasa di akhir hari.
- Setiap pukul 17:00 WIB, lakukan rekonsiliasi 4 angka antara Invory dan Excel:
  1. **Saldo Stok Akhir Hari** (`/gudang/stok` CSV vs kartu stok Excel)
  2. **Total Pengiriman Hari Ini** (`/penjualan/surat-jalan` vs rekap SJ Excel)
  3. **Total Omzet Invoice Hari Ini** (`/laporan/penjualan` vs buku penjualan Excel)
  4. **Total Penerimaan Pembayaran & Sisa Piutang** (`/laporan/piutang` vs buku piutang Excel)
- Setiap selisih dicatat di log harian: jika selisih berasal dari kesalahan input manusia, perbaiki via pembatalan/opname ber-alasan di Invory agar jejak audit bersih.

### Minggu 2 — Invory sebagai Sumber Tunggal Cetak Dokumen
- **Mulai Senin Minggu 2, seluruh dokumen resmi (PO, Surat Jalan 3 lembar, Invoice, Kuitansi) wajib dicetak dari Invory.** Dilarang menerbitkan surat jalan/invoice manual dari template Excel/Word terpisah.
- Excel hanya boleh berfungsi sebagai catatan pembanding pasif di akhir hari.

### Kriteria Keluar Paralel (Resmi Hentikan Excel)
Excel dihentikan permanen dan dipindahkan ke folder arsip baca-saja apabila seluruh syarat berikut terpenuhi pada akhir Minggu 2:
- [ ] **5 hari kerja berturut-turut mencatat 0 selisih** antara Invory dan Excel pada stok, omzet, piutang, dan PPN.
- [ ] Seluruh pengguna aktif telah terbiasa menjalankan transaksi harian di Invory tanpa pendampingan intensif.
- [ ] Uji restore backup PostgreSQL sudah diuji minimal 1 kali di database uji/staging dan berjalan sukses.
- [ ] Owner menandatangani persetujuan penghentian Excel secara resmi.

---

## 5. Operasional Backup Harian & Restore PostgreSQL (NF-5)

Aplikasi menyertakan dua skrip operasional terstandar:

### 5.1 Backup Harian Otomatis (Retensi 30 Hari)
Jalankan manual atau melalui cron server setiap pukul **02:00 WIB**:

```bash
# Uji manual (menyimpan hasil terkompresi ke ./backups/invory-YYYYMMDD-HHMMSS.sql.gz)
./scripts/backup-db.sh
```

Contoh konfigurasi `crontab -e` pada VPS produksi (menyimpan ke direktori aman & otomatis menghapus file > 30 hari):

```cron
0 2 * * * BACKUP_DIR=/var/backups/invory RETENTION_DAYS=30 /opt/invory/scripts/backup-db.sh >> /var/log/invory-backup.log 2>&1
```

> **Praktik Terbaik:** Sinkronkan folder `/var/backups/invory` ke penyimpanan terpisah/cloud object storage (mis. S3 / Google Drive / server lain) agar aman jika disk server utama rusak.

### 5.2 Prosedur Restore & Uji Berkala
**Selalu uji restore ke database staging/terpisah terlebih dahulu, jangan langsung menimpa produksi tanpa verifikasi:**

```bash
# Wajib menyertakan flag --confirm sebagai pengaman
DATABASE_URL="postgresql://invory:pass@localhost:5432/invory_staging" \
  ./scripts/restore-db.sh ./backups/invory-20261128-020000.sql.gz --confirm
```

Jadwalkan **uji restore bulanan** pada database staging setiap tanggal 1, lalu verifikasi `GET /api/health` dan kesesuaian angka stok/piutang sebelum mengarsipkan log pemeriksaan.
