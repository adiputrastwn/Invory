# Format Dokumen — Invory

| | |
|---|---|
| Versi | 1.0 (disetujui) |
| Tanggal | 28 November 2026 |
| Acuan | [PRD.md](PRD.md) §3.3–3.8 |

## 1. Aturan Umum

- **Kertas:** A4 portrait. Surat jalan boleh A5 landscape (setengah A4) agar hemat kertas.
- **Kop:** logo (kiri), nama perusahaan, alamat, telepon, email, NPWP (hanya jika PPN aktif). Diambil dari Pengaturan Perusahaan.
- **Judul dokumen** besar di kanan atas, di bawahnya nomor dan tanggal.
- **Angka:** `1.234.567`; uang tanpa desimal, prefiks `Rp` hanya di baris total. Qty sampai 4 desimal, nol di belakang dihilangkan.
- **Tanggal:** `28/11/2026`.
- **Status bukan final** (draft, batal) dicetak dengan watermark diagonal `DRAFT` / `BATAL`.
- **Footer:** `Dicetak oleh <user> pada <tanggal jam> · Halaman x dari y`.
- Tabel baris berulang di halaman berikutnya dengan header kolom diulang; blok total dan tanda tangan hanya di halaman terakhir.

## 2. Purchase Order

```
┌────────────────────────────────────────────────────────────────────┐
│ [LOGO] PT CONTOH JAYA                          PURCHASE ORDER      │
│        Jl. Contoh No. 1, Jakarta               No : PO/2026/11/0012│
│        021-555-1234 · info@contoh.co.id        Tgl: 28/11/2026     │
│        NPWP 01.234.567.8-901.000                                   │
├────────────────────────────────┬───────────────────────────────────┤
│ Kepada (Pemasok):              │ Kirim ke:                         │
│ CV Sumber Makmur               │ Gudang Utama                      │
│ Jl. Pemasok No. 9, Bekasi      │ Jl. Gudang No. 3, Jakarta         │
│ Up. Bpk. Andi · 0812-xxxx      │ Perkiraan datang: 05/12/2026      │
│                                │ Termin: 30 hari                   │
├────┬──────────┬──────────────┬──────┬────────┬────────┬─────┬──────┤
│ No │ SKU      │ Nama Barang  │ Qty  │ Satuan │ Harga  │Disc%│Jumlah│
├────┼──────────┼──────────────┼──────┼────────┼────────┼─────┼──────┤
│ 1  │ BRG-001  │ Sabun Cair   │ 10   │ Karton │ 720.000│  0  │7.200.│
│ 2  │ BRG-002  │ Tisu Gulung  │ 25   │ Dus    │  48.000│  5  │1.140.│
├────┴──────────┴──────────────┴──────┴────────┴────────┴─────┴──────┤
│ Catatan: ...                               Subtotal     8.340.000  │
│                                            Diskon               0  │
│                                            DPP          7.645.000  │ ← hanya jika PPN aktif
│                                            PPN 12%        917.400  │ ← hanya jika PPN aktif
│                                            TOTAL     Rp 9.257.400  │
├────────────────────────────────────────────────────────────────────┤
│ Syarat: Barang dikirim sesuai PO. Cantumkan nomor PO di surat      │
│ jalan dan invoice pemasok.                                         │
│                                                                    │
│   Dibuat oleh,                         Disetujui,                  │
│                                        28/11/2026 10:15 (sistem)   │
│   ( Rina      )                        ( Bpk. Hadi    )            │
└────────────────────────────────────────────────────────────────────┘
```

PO final hanya bisa dicetak setelah disetujui. Nama pembuat, nama penyetuju, dan waktu persetujuan diisi otomatis dari sistem; kolom tanda tangan tetap ada untuk tanda tangan basah bila diperlukan pemasok.

## 3. Surat Jalan

Tanpa harga. Dicetak 3 lembar dengan label di pojok kanan atas: **Lembar 1 – Pelanggan**, **Lembar 2 – Kembali ke Admin (bukti terima)**, **Lembar 3 – Gudang**.

```
┌────────────────────────────────────────────────────────────────────┐
│ [LOGO] PT CONTOH JAYA                        SURAT JALAN           │
│        Jl. Contoh No. 1, Jakarta             No : SJ/2026/11/0045  │
│        021-555-1234                          Tgl: 28/11/2026       │
│                                              Lembar 1 – Pelanggan  │
├────────────────────────────────┬───────────────────────────────────┤
│ Kepada:                        │ Dari gudang : Gudang Utama        │
│ Toko Berkah                    │ Sopir       : Budi                │
│ Jl. Pelanggan No. 7, Depok     │ Kendaraan   : B 1234 XYZ          │
│ Up. Ibu Sari · 0813-xxxx       │ Ref. PO Plg.: (opsional)          │
├────┬──────────┬────────────────────────────┬────────┬──────────────┤
│ No │ SKU      │ Nama Barang                │ Qty    │ Satuan       │
├────┼──────────┼────────────────────────────┼────────┼──────────────┤
│ 1  │ BRG-001  │ Sabun Cair 500ml           │ 2      │ Karton       │
│ 2  │ BRG-002  │ Tisu Gulung                │ 5      │ Dus          │
├────┴──────────┴────────────────────────────┴────────┴──────────────┤
│ Total: 2 baris barang                                              │
│ Catatan: Barang yang sudah diterima dalam kondisi baik.            │
│ Keluhan maksimal 1×24 jam setelah barang diterima.                 │
│                                                                    │
│  Hormat kami,        Pengirim / Sopir,       Diterima oleh,        │
│                                              Tgl: ___/___/______   │
│                                                                    │
│  ( __________ )      ( __________ )          ( __________ )        │
│  Admin               Nama jelas              Nama jelas & stempel  │
└────────────────────────────────────────────────────────────────────┘
```

## 4. Invoice

Judul `INVOICE`. Jika PPN aktif dan pelanggan punya NPWP, tampilkan NPWP pelanggan. Faktur pajak resmi tetap diterbitkan lewat sistem DJP (di luar MVP).

```
┌────────────────────────────────────────────────────────────────────┐
│ [LOGO] PT CONTOH JAYA                           INVOICE            │
│        Jl. Contoh No. 1, Jakarta                No : INV/2026/11/0031│
│        021-555-1234 · info@contoh.co.id         Tgl: 28/11/2026    │
│        NPWP 01.234.567.8-901.000                Jatuh tempo:       │
│                                                 28/12/2026         │
├────────────────────────────────┬───────────────────────────────────┤
│ Ditagihkan kepada:             │ Ref. Surat Jalan:                 │
│ Toko Berkah                    │ SJ/2026/11/0045 (28/11/2026)      │
│ Jl. Tagihan No. 7, Depok       │ SJ/2026/11/0049 (29/11/2026)      │
│ NPWP 02.xxx.xxx.x-xxx.000      │ Termin: 30 hari                   │
├────┬──────────────────────┬──────┬────────┬─────────┬─────┬────────┤
│ No │ Deskripsi            │ Qty  │ Satuan │ Harga   │Disc%│ Jumlah │
├────┼──────────────────────┼──────┼────────┼─────────┼─────┼────────┤
│ 1  │ Sabun Cair 500ml     │ 2    │ Karton │ 850.000 │  0  │1.700.000│
│ 2  │ Tisu Gulung          │ 5    │ Dus    │  60.000 │  0  │  300.000│
│ 3  │ Ongkos kirim         │ 1    │ Ls     │  50.000 │  0  │   50.000│ ← baris non-stok, tidak kena PPN
├────┴──────────────────────┴──────┴────────┴─────────┴─────┴────────┤
│ Terbilang:                                 Subtotal     2.050.000  │
│ Dua juta dua ratus tujuh puluh             Diskon               0  │
│ ribu rupiah                                DPP          1.833.333  │ ← hanya jika PPN aktif
│                                            PPN 12%        220.000  │ ← hanya jika PPN aktif
│                                            TOTAL     Rp 2.270.000  │
│                                            Dibayar              0  │ ← hanya jika ada pembayaran
│                                            SISA      Rp 2.270.000  │
├────────────────────────────────────────────────────────────────────┤
│ Pembayaran ke:                                                     │
│ BCA 123-456-7890 a.n. PT Contoh Jaya                               │
│ Cantumkan nomor invoice pada berita transfer.                      │
│                                                 Hormat kami,       │
│                                                                    │
│                                                 ( ____________ )   │
│                                                 Finance            │
└────────────────────────────────────────────────────────────────────┘
```

Contoh angka di atas ilustrasi tata letak; nilai sebenarnya dihitung oleh fungsi pajak di PRD §3.6. "Terbilang" mengikuti nilai TOTAL.

## 5. Kuitansi Pembayaran

A5 landscape.

```
┌────────────────────────────────────────────────────────────────────┐
│ [LOGO] PT CONTOH JAYA                  KUITANSI                    │
│                                        No : KW/2026/11/0018        │
├────────────────────────────────────────────────────────────────────┤
│ Telah terima dari : Toko Berkah                                    │
│ Uang sejumlah     : Satu juta rupiah                               │
│ Untuk pembayaran  : INV/2026/11/0031 (cicilan ke-1)                │
│ Metode            : Transfer BCA · Ref 2811xxxx                    │
│                                                                    │
│ Rp 1.000.000                          Jakarta, 30/11/2026          │
│ Sisa tagihan: Rp 1.270.000                                         │
│                                       ( ____________ )             │
│                                       Finance                      │
└────────────────────────────────────────────────────────────────────┘
```

## 6. Penomoran

| Dokumen | Format | Contoh |
|---|---|---|
| Purchase Order | `PO/YYYY/MM/NNNN` | PO/2026/11/0012 |
| Penerimaan Barang | `GR/YYYY/MM/NNNN` | GR/2026/11/0007 |
| Barang Masuk (tanpa PO) | `BM/YYYY/MM/NNNN` | BM/2026/11/0003 |
| Transfer | `TR/YYYY/MM/NNNN` | TR/2026/11/0002 |
| Penyesuaian / Opname | `ADJ/YYYY/MM/NNNN` | ADJ/2026/11/0001 |
| Surat Jalan | `SJ/YYYY/MM/NNNN` | SJ/2026/11/0045 |
| Invoice | `INV/YYYY/MM/NNNN` | INV/2026/11/0031 |
| Kuitansi | `KW/YYYY/MM/NNNN` | KW/2026/11/0018 |

Nomor reset tiap bulan, terbit saat posting (draft belum bernomor), mengikuti tanggal dokumen dalam zona Asia/Jakarta.
