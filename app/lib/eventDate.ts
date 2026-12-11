import { FirestoreDate } from "../types";

export const toDate = (value?: FirestoreDate | null): Date | null => {
  if (!value) return null;

  if (typeof value === "string") {
    const date = new Date(value.replace(" ", "T"));
    return isNaN(date.getTime()) ? null : date;
  }

  if (typeof value === "object" && typeof value.seconds === "number") {
    const date = new Date(value.seconds * 1000);
    return isNaN(date.getTime()) ? null : date;
  }

  return null;
};

export const toMillis = (value?: FirestoreDate | null): number => toDate(value)?.getTime() ?? 0;

// Uygulamanın "şimdi" değeri. Demo/rapor görüntüleri için
// EXPO_PUBLIC_DEMO_TODAY tanımlıysa o günün 12:00'si esas alınır; böylece
// listedeki süzgeçler ekranda gösterilen tarihle tutarlı çalışır.
export const nowMs = (): number => {
  const demoDate = process.env.EXPO_PUBLIC_DEMO_TODAY;
  if (demoDate) {
    const ms = new Date(`${demoDate}T12:00:00`).getTime();
    if (Number.isFinite(ms)) return ms;
  }
  return Date.now();
};

// Etkinliğin son yayın tarihi geçmiş mi? Boşsa etkinlik süresiz yayındadır.
// Süresi dolan etkinlik yalnızca kullanıcı listelerinden kalkar; yoklama ve
// devamsızlık kayıtları yönetim ekranlarında korunmaya devam eder.
export const isEventExpired = (value?: string | null): boolean => {
  if (!value) return false;
  const end = new Date(value).getTime();
  return Number.isFinite(end) && end < nowMs();
};

// Takvimden seçilen günün sonunu (23:59:59.999) ISO metnine çevirir.
export const endOfDayIso = (ms: number): string => {
  const date = new Date(ms);
  date.setHours(23, 59, 59, 999);
  return date.toISOString();
};

export const formatEventDate = (value?: FirestoreDate | null): string => {
  const date = toDate(value);
  if (!date) return "Tarih belirtilmedi";

  return date.toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export const formatShortDateTime = (value?: FirestoreDate | null): string => {
  const date = toDate(value);
  if (!date) return "";

  const pad = (num: number) => num.toString().padStart(2, "0");
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
};
