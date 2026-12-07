import { describe, expect, it } from "vitest";
import { clockWithSuffix, withSuffix } from "./text";

describe("sayıya ek", () => {
  it("bulunma eki okunuşa göre: oba büyümesinin eşikleri", () => {
    expect([5, 10, 15, 25, 35, 50].map((n) => withSuffix(n, "de"))).toEqual(["5'te", "10'da", "15'te", "25'te", "35'te", "50'de"]);
  });

  it("ünlü uyumu ve sert ünsüz: birler, onlar, yüz, bin", () => {
    expect([0, 1, 2, 3, 4, 6, 7, 8, 9].map((n) => withSuffix(n, "de"))).toEqual(["0'da", "1'de", "2'de", "3'te", "4'te", "6'da", "7'de", "8'de", "9'da"]);
    expect([20, 30, 40, 60, 70, 80, 90].map((n) => withSuffix(n, "de"))).toEqual(["20'de", "30'da", "40'ta", "60'ta", "70'te", "80'de", "90'da"]);
    expect(withSuffix(100, "de")).toBe("100'de");
    expect(withSuffix(1000, "de")).toBe("1.000'de");
    expect(withSuffix(2_000_000, "de")).toBe("2.000.000'da");
  });

  it("ayrılma ve yönelme ekleri", () => {
    expect(withSuffix(5, "den")).toBe("5'ten");
    expect(withSuffix(10, "den")).toBe("10'dan");
    expect(withSuffix(3, "e")).toBe("3'e");
    expect(withSuffix(6, "e")).toBe("6'ya");
    expect(withSuffix(2, "e")).toBe("2'ye");
    expect(withSuffix(9, "e")).toBe("9'a");
  });
});

describe("saate ek", () => {
  it("dakika sıfırsa saat, değilse dakika okunur", () => {
    expect(["01:00", "07:30", "15:40", "21:05", "12:00", "06:00", "00:00", "18:15"].map((t) => clockWithSuffix(t, "de"))).toEqual([
      "01:00'de",
      "07:30'da",
      "15:40'ta",
      "21:05'te",
      "12:00'de",
      "06:00'da",
      "00:00'da",
      "18:15'te",
    ]);
    expect(clockWithSuffix("09:30", "e")).toBe("09:30'a");
  });
});
