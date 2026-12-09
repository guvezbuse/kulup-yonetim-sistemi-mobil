import { FirestoreDate, SANCTION_TYPE, Sanction } from "../types";
import { toMillis } from "./eventDate";

const GUN_MS = 24 * 60 * 60 * 1000;

export interface SanctionState {
  active: boolean;
  /** Süreli yasakta kalan gün sayısı. */
  kalanGun?: number;
  /** Etkinlik yasağında kalan etkinlik sayısı. */
  kalanEtkinlik?: number;
  /** Listede gösterilen kısa etiket: "YASAKLI · 3 gün" */
  etiket: string;
  /** Detay panelinde gösterilen açıklama. */
  detay: string;
}

const bosDurum: SanctionState = { active: false, etiket: "", detay: "" };

// "Dönem sonu" = içinde bulunulan takvim yılının 31 Aralık 23:59'u.
// Yıl sonu geçtiyse bir sonraki yılın sonu alınır; böylece tarih sabit
// kalmaz ve yaptırım hiçbir zaman geçmişte kalmaz.
export const donemSonu = (now: Date = new Date()): Date => {
  const end = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999);
  if (end.getTime() <= now.getTime()) {
    end.setFullYear(end.getFullYear() + 1);
  }
  return end;
};

const tarihYaz = (ms: number): string =>
  new Date(ms).toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

// Yaptırımın bugün itibarıyla geçerli olup olmadığını hesaplar.
// Etkinlik yasağında yaptırımın oluşturulmasından sonra TARİHİ GEÇMİŞ
// etkinlikler düşülür; kalan sayı ayrıca saklanmaz.
export const describeSanction = (
  sanction?: Sanction | null,
  events: Array<{ tarih?: FirestoreDate }> = [],
  now: number = Date.now(),
): SanctionState => {
  if (!sanction) return bosDurum;

  if (sanction.tur === SANCTION_TYPE.SURE) {
    const end = toMillis(sanction.bitis_tarihi);
    if (!end || end <= now) return bosDurum;

    const kalanGun = Math.max(1, Math.ceil((end - now) / GUN_MS));
    return {
      active: true,
      kalanGun,
      etiket: `YASAKLI · ${kalanGun} gün`,
      detay: `Etkinlik katılım yasağı · ${tarihYaz(end)} tarihine kadar`,
    };
  }

  const hedef = sanction.etkinlik_sayisi ?? 0;
  if (hedef <= 0) return bosDurum;

  const baslangic = toMillis(sanction.createdAt);
  const gecen = events.filter((event) => {
    const tarih = toMillis(event.tarih);
    return tarih > baslangic && tarih <= now;
  }).length;

  const kalanEtkinlik = Math.max(0, hedef - gecen);
  if (kalanEtkinlik === 0) return bosDurum;

  return {
    active: true,
    kalanEtkinlik,
    etiket: `YASAKLI · ${kalanEtkinlik} etkinlik`,
    detay: `Etkinlik katılım yasağı · ${kalanEtkinlik} etkinlik kaldı`,
  };
};
