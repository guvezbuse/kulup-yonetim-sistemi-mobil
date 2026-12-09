// Arama karşılaştırmalarında Türkçe "I/İ" ve "ı/i" ayrımı yüzünden
// sonuç kaçmaması için sorgu ve metin aynı yerel ayarla küçültülür.
export const normalizeText = (value?: string | null): string =>
  (value || "").toLocaleLowerCase("tr-TR");
