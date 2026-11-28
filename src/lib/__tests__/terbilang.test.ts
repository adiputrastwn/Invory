import { describe, expect, it } from "vitest";
import { terbilang, terbilangRupiah } from "@/lib/terbilang";

describe("Terbilang Bahasa Indonesia (FORMAT-DOKUMEN §4 & §5)", () => {
  it("mengonversi angka dasar dan belasan/ratusan/ribuan khusus dengan benar", () => {
    expect(terbilang(0)).toBe("nol");
    expect(terbilang(11)).toBe("sebelas");
    expect(terbilang(100)).toBe("seratus");
    expect(terbilang(1000)).toBe("seribu");
    expect(terbilang(1150)).toBe("seribu seratus lima puluh");
  });

  it("memformat nominal rupiah untuk invoice dan kuitansi", () => {
    expect(terbilangRupiah(0)).toBe("Nol rupiah");
    expect(terbilangRupiah(1000000)).toBe("Satu juta rupiah");
    expect(terbilangRupiah(2270000)).toBe(
      "Dua juta dua ratus tujuh puluh ribu rupiah"
    );
    expect(terbilangRupiah(1500000000)).toBe(
      "Satu miliar lima ratus juta rupiah"
    );
  });
});
