# BRD — Invory Mini-ERP

| | |
|---|---|
| Dokumen | Business Requirements Document |
| Versi | 1.0 (disetujui) |
| Tanggal | 28 November 2026 |
| Status | Disetujui 28/11/2026 |

## 1. Latar Belakang

UKM distribusi/perdagangan umumnya mencatat stok di Excel, membuat surat jalan dan invoice di Word, lalu mencocokkan semuanya manual. Akibatnya:

- Stok di catatan tidak sama dengan stok fisik.
- Barang sudah dikirim tapi belum ditagih, atau ditagih dua kali.
- Piutang sulit dilacak (siapa belum bayar, sudah jatuh tempo berapa lama).
- Nomor dokumen dobel atau loncat, menyulitkan audit dan pajak.

Invory menyatukan tiga proses ini dalam satu sistem dengan satu sumber data.

## 2. Tujuan Bisnis

| ID | Tujuan | Indikator keberhasilan |
|---|---|---|
| BO-1 | Stok sistem akurat | Selisih stock opname < 1% item dalam 3 bulan pertama |
| BO-2 | Semua pengiriman tertagih | 100% surat jalan terkirim punya invoice dalam 2 hari kerja |
| BO-3 | Pembuatan dokumen lebih cepat | Surat jalan + invoice < 3 menit per transaksi |
| BO-4 | Piutang terpantau | Laporan umur piutang tersedia real-time |
| BO-5 | Dokumen tertib | Nomor dokumen unik, berurutan, tidak bisa dihapus setelah diposting |

## 3. Ruang Lingkup

### Dalam lingkup (MVP)
1. Master data: barang dengan multi-satuan (pcs, dus, karton + konversi), gudang (lebih dari satu), pelanggan, pemasok, harga khusus per pelanggan.
2. Pembelian: Purchase Order ke pemasok dengan persetujuan atasan (satu tingkat), penerimaan barang berdasarkan PO (boleh bertahap).
3. Stok gudang: barang masuk, barang keluar, transfer antar gudang, penyesuaian (stock opname), kartu stok.
4. Surat jalan: buat, cetak, konfirmasi terkirim; posting mengurangi stok.
5. Invoicing: invoice dari satu atau beberapa surat jalan, PPN yang bisa diaktifkan/nonaktifkan perusahaan, cetak PDF, catat pembayaran (termasuk cicilan), status lunas.
6. Laporan: stok per gudang, kartu stok, pembelian, penjualan, piutang & umur piutang.
7. Pengguna dan hak akses per peran; jejak audit.
8. Format standar dokumen PO, surat jalan, dan invoice (lihat [FORMAT-DOKUMEN.md](FORMAT-DOKUMEN.md)).

### Di luar lingkup (MVP)
- Tagihan pemasok dan hutang dagang (PO dan penerimaan masuk MVP; pembayaran ke pemasok belum).
- Approval PO bertingkat (lebih dari satu penyetuju) atau berdasarkan batas nominal.
- Sales Order / quotation.
- Akuntansi penuh (jurnal, buku besar, neraca).
- Integrasi e-Faktur DJP, payment gateway, marketplace.
- Multi-perusahaan, multi-mata uang.
- Nomor seri / batch / tanggal kedaluwarsa.
- Harga khusus berdasarkan periode, volume, atau grup pelanggan.
- Aplikasi mobile native (web responsif cukup).

## 4. Pemangku Kepentingan

| Peran | Kepentingan |
|---|---|
| Pemilik / Direktur | Melihat stok, penjualan, piutang |
| Admin Penjualan | Membuat surat jalan dan invoice |
| Staf Pembelian | Membuat PO ke pemasok, memantau barang yang belum datang |
| Penyetuju PO (Owner/atasan) | Menyetujui atau menolak PO sebelum dikirim ke pemasok |
| Staf Gudang | Menerima barang dari PO, mencatat barang keluar, menyiapkan kiriman, stock opname |
| Finance | Mencatat pembayaran, memantau piutang |
| Administrator Sistem | Kelola pengguna, pengaturan perusahaan |

## 5. Proses Bisnis

### 5.1 As-is
Pesanan via WA/telepon → admin tulis surat jalan di Word → gudang kirim barang, catat manual di Excel → admin buat invoice di Word (sering terlambat) → finance cek mutasi bank dan coret di Excel.

### 5.2 To-be

```
Purchase Order ──► Persetujuan ──► Penerimaan Barang (bertahap) ──┐
                                                  ▼
                 Barang masuk (tanpa PO) ──► Stok gudang ◄── Transfer / Opname
                     │
Pesanan ──► Surat Jalan (draft) ──► Posting (stok berkurang) ──► Terkirim
                                                                   │
                                          Invoice (dari ≥1 SJ) ◄───┘
                                                   │
                                     Pembayaran (penuh / cicilan) ──► Lunas
```

## 6. Kebutuhan Bisnis

| ID | Kebutuhan | Prioritas |
|---|---|---|
| BR-1 | Sistem mencatat setiap pergerakan stok beserta asal dokumennya | Wajib |
| BR-2 | Stok tidak boleh minus | Wajib |
| BR-3 | Stok dikelola per gudang (lebih dari satu gudang) | Wajib |
| BR-4 | Surat jalan mengurangi stok saat diposting | Wajib |
| BR-5 | Invoice dibuat dari surat jalan agar tidak ada kiriman tak tertagih atau tagihan ganda | Wajib |
| BR-6 | Perusahaan bisa mengaktifkan/menonaktifkan PPN, mengatur tarif, dan memilih harga termasuk/belum termasuk PPN | Wajib |
| BR-7 | Pembayaran bisa sebagian; status invoice otomatis | Wajib |
| BR-8 | Dokumen bisa dicetak / PDF dengan kop perusahaan | Wajib |
| BR-9 | Dokumen yang sudah diposting tidak bisa diedit/dihapus, hanya dibatalkan dengan alasan | Wajib |
| BR-10 | Hak akses berbeda per peran | Wajib |
| BR-11 | Peringatan stok minimum | Sebaiknya |
| BR-12 | Ekspor laporan ke Excel/CSV | Sebaiknya |
| BR-13 | Invoice tanpa surat jalan (jasa / biaya lain) | Sebaiknya |
| BR-14 | Satu barang punya beberapa satuan dengan konversi ke satuan dasar; transaksi boleh pakai satuan mana saja | Wajib |
| BR-15 | Harga khusus per pelanggan per barang per satuan | Wajib |
| BR-16 | Purchase Order ke pemasok dengan status penerimaan | Wajib |
| BR-17 | Penerimaan barang mengacu ke PO, boleh bertahap; sisa PO terpantau; tidak boleh melebihi qty PO | Wajib |
| BR-18 | PO wajib disetujui atasan sebelum dikirim ke pemasok | Wajib |
| BR-19 | Sistem dipakai banyak pengguna bersamaan tanpa data saling menimpa | Wajib |

## 7. Aturan Bisnis

- **AB-1** Format nomor: `PO/YYYY/MM/NNNN`, `GR/YYYY/MM/NNNN` (penerimaan), `SJ/YYYY/MM/NNNN`, `INV/YYYY/MM/NNNN`; urut per bulan, tidak boleh dobel.
- **AB-2** Satu baris surat jalan hanya boleh masuk ke satu invoice.
- **AB-3** Pembatalan surat jalan mengembalikan stok; hanya bisa jika belum masuk invoice aktif.
- **AB-4** Pembatalan invoice hanya bisa jika belum ada pembayaran.
- **AB-5** Total pembayaran tidak boleh melebihi sisa tagihan.
- **AB-6** Mata uang IDR; harga per baris boleh diubah dari harga default barang.
- **AB-7** Jatuh tempo = tanggal invoice + termin pelanggan (default 30 hari).
- **AB-8** Stok selalu disimpan dalam satuan dasar. Qty transaksi × faktor konversi = qty satuan dasar.
- **AB-9** Urutan harga default saat input baris jual: harga khusus pelanggan (barang + satuan) → harga jual satuan tersebut. Harga tetap bisa diubah manual dan tercatat di audit log.
- **AB-10** Pengaturan PPN (aktif, tarif, termasuk/belum termasuk) disalin ke invoice saat dibuat; perubahan pengaturan tidak mengubah invoice lama.
- **AB-11** Qty penerimaan tidak boleh melebihi sisa qty PO. PO berstatus selesai otomatis saat semua baris diterima penuh, atau ditutup manual dengan alasan.
- **AB-12** PO yang sudah ada penerimaan tidak bisa dibatalkan, hanya ditutup.
- **AB-13** Setiap PO wajib disetujui sebelum bisa dicetak final, dikirim ke pemasok, atau diterima barangnya. Nomor PO terbit saat disetujui.
- **AB-14** Pembuat PO tidak boleh menyetujui PO-nya sendiri. PO yang ditolak kembali ke draft dengan alasan penolakan.
- **AB-15** Faktor DPP diatur perusahaan sebagai pecahan (pembilang/penyebut, contoh 11/12 atau 1/1), bukan desimal, agar hasil hitung tidak meleset karena pembulatan.
- **AB-16** Banyak pengguna boleh bekerja bersamaan sesuai perannya. Satu pengguna boleh punya lebih dari satu peran. Bila dua pengguna mengubah draft yang sama, penyimpanan kedua ditolak dengan pesan agar memuat ulang.

## 8. Asumsi & Batasan

- Satu perusahaan, satu atau beberapa gudang.
- Pengguna mengakses via browser desktop; gudang bisa via tablet/HP.
- Data di-hosting di cloud dengan backup harian.

## 9. Risiko

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Saldo awal stok tidak akurat | Stok salah sejak hari pertama | Stock opname penuh sebelum go-live; fitur impor saldo awal |
| Pengguna tetap pakai Excel | Data ganda | Pelatihan; Excel dihentikan setelah 2 minggu paralel |
| Aturan pajak berubah | Invoice salah | Tarif PPN disimpan sebagai pengaturan, bukan hard-code |

## 10. Keputusan dari Pertanyaan Terbuka v0.1

| Pertanyaan | Jawaban | Dampak |
|---|---|---|
| Jumlah gudang | Lebih dari satu | Stok per gudang, transfer antar gudang (sudah di MVP) |
| PKP / PPN | Perusahaan bisa mengubah sendiri | Pengaturan PPN aktif/nonaktif, tarif, termasuk/belum termasuk (BR-6, AB-10) |
| Multi-satuan | Ya | Satuan dasar + konversi (BR-14, AB-8) |
| Harga khusus pelanggan | Ya | Tabel harga pelanggan (BR-15, AB-9) |
| Purchase Order | Masuk MVP | Modul pembelian (BR-16, BR-17, AB-11, AB-12) |
| Format dokumen | Belum ada, pakai rekomendasi | [FORMAT-DOKUMEN.md](FORMAT-DOKUMEN.md) |

## 11. Keputusan dari Pertanyaan Terbuka v0.2

| Pertanyaan | Jawaban | Dampak |
|---|---|---|
| Persetujuan PO | Ya | Alur persetujuan satu tingkat (BR-18, AB-13, AB-14) |
| Kirim melebihi qty PO | Tidak boleh | Ditolak sistem dan database (AB-11) |
| DPP 11/12 | Dibuat bisa diatur | Faktor DPP pecahan di Pengaturan Pajak (AB-15) |
| Pengguna bersamaan | Lebih dari satu, sesuai peran | Multi-peran per pengguna, penguncian draft (BR-19, AB-16) |

## 12. Pertanyaan Terbuka (v0.3)

Tidak ada. Teknologi disetujui: Next.js + PostgreSQL (detail di [PRD.md](PRD.md) §8).
