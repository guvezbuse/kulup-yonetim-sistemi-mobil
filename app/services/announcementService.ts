import {
  collection,
  query,
  where,
  getDocs,
  addDoc,
  deleteDoc,
  updateDoc,
  doc,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../lib/firebase";
import { COLLECTIONS } from "../lib/db";
import { MAX_ATTACHMENT_BYTES, LocalAttachment } from "../lib/announcementFiles";
import { uploadFileToStorage } from "../lib/storageUpload";
import { notificationService } from "./notificationService";
import {
  ANNOUNCEMENT_SCOPE,
  Announcement,
  MEMBERSHIP_STATUS,
  TARGET_AUDIENCE,
  TargetAudience,
  isClubManagerRole,
} from "../types";

export type AnnouncementItem = Announcement;

// Duyuruya eklenen görsel ve PDF bilgileri.
// Görsel ve PDF aynı duyuruda birlikte bulunabilir.
export interface AnnouncementAttachment {
  gorselUrl?: string | null;
  dosyaUrl?: string | null;
  dosya_ad?: string | null;
  dosya_tipi?: "pdf" | null;
}

const emptyAttachment: AnnouncementAttachment = {
  gorselUrl: null,
  dosyaUrl: null,
  dosya_ad: null,
  dosya_tipi: null,
};

// Dosya adını Storage'da güvenli olacak şekilde sadeleştirir.
const sanitizeFileName = (name: string): string => {
  const turkishMap: Record<string, string> = {
    ç: "c",
    ğ: "g",
    ı: "i",
    ö: "o",
    ş: "s",
    ü: "u",
  };

  const normalized = name
    .toLocaleLowerCase("tr-TR")
    .replace(/[çğıöşü]/g, (char) => turkishMap[char] ?? char)
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  return normalized || `dosya-${Date.now()}`;
};

// Firestore'da tarih alanı Timestamp, ISO metin veya boş olabilir.
// Tek bir ISO metnine indirgeyerek ekranların tutarlı çalışmasını sağlar.
const toIsoString = (value: unknown): string | null => {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null && "toDate" in value) {
    const date = (value as { toDate: () => Date }).toDate();
    return isNaN(date.getTime()) ? null : date.toISOString();
  }
  return null;
};

// İsteğe bağlı yayın bitiş tarihi geçmiş mi?
// bitis_tarihi, seçilen günün 23:59'una ayarlanarak kaydedilir; yani duyuru
// bitiş günü boyunca yayında kalır, ertesi gün akıştan düşer.
const isExpired = (value?: string | null): boolean => {
  if (!value) return false;
  const end = new Date(value).getTime();
  return Number.isFinite(end) && end < Date.now();
};

// Takvimden seçilen günün sonunu (23:59:59.999) ISO metnine çevirir.
export const endOfDayIso = (ms: number): string => {
  const date = new Date(ms);
  date.setHours(23, 59, 59, 999);
  return date.toISOString();
};

export const announcementService = {
  // 0. Duyuru Ekini Firebase Storage'a Yükleme
  // Not: Firebase JS SDK'nın uploadString yolu React Native'de Blob üretemediği
  // için dosya Storage REST API'sine doğrudan gönderilir.
  uploadAnnouncementFile: async (file: LocalAttachment): Promise<string> => {
    const path = `duyurular/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${sanitizeFileName(file.name)}`;

    return uploadFileToStorage({
      uri: file.uri,
      base64: file.base64,
      filePath: path,
      contentType: file.mimeType,
      maxBytes: MAX_ATTACHMENT_BYTES,
      fallbackMessage: "Duyuru eki yüklenemedi.",
    });
  },

  // 1. Sistem Geneli Duyuru Oluşturma (Admin)
  createSystemAnnouncement: async (
    baslik: string,
    icerik: string,
    adminId: string,
    adminName: string,
    hedefKitle: TargetAudience,
    ek: AnnouncementAttachment = emptyAttachment,
    bitisTarihi?: string | null,
  ) => {
    if (!baslik.trim() || !icerik.trim()) {
      throw new Error("Başlık ve içerik boş bırakılamaz.");
    }

    const docRef = await addDoc(collection(db, COLLECTIONS.announcements), {
      baslik: baslik.trim(),
      icerik: icerik.trim(),
      yayinlayan_id: adminId,
      yayinlayan_ad: adminName,
      kapsam: ANNOUNCEMENT_SCOPE.SYSTEM,
      hedef_kitle: hedefKitle,
      club_id: null,
      club_ad: null,
      gorselUrl: ek.gorselUrl ?? null,
      dosyaUrl: ek.dosyaUrl ?? null,
      dosya_ad: ek.dosya_ad ?? null,
      dosya_tipi: ek.dosya_tipi ?? null,
      tarih: new Date().toISOString(),
      // Yayın bitiş tarihi isteğe bağlıdır; boşsa duyuru süresiz yayında kalır.
      bitis_tarihi: bitisTarihi ?? null,
      createdAt: serverTimestamp(),
    });

    try {
      await notificationService.notifyAnnouncement(
        ANNOUNCEMENT_SCOPE.SYSTEM,
        hedefKitle,
        null,
        baslik.trim(),
        icerik.trim(),
        { announcementId: docRef.id },
      );
    } catch (pushErr) {
      console.log("Sistem duyurusu push bildirimi gönderilemedi:", pushErr);
    }

    return docRef.id;
  },

  // 2. Kulüp Duyurusu Oluşturma
  createClubAnnouncement: async (
    clubId: string,
    clubName: string,
    baslik: string,
    icerik: string,
    managerId: string,
    managerName: string,
    ek: AnnouncementAttachment = emptyAttachment,
    bitisTarihi?: string | null,
  ) => {
    if (!baslik.trim() || !icerik.trim()) {
      throw new Error("Başlık ve içerik boş bırakılamaz.");
    }

    const docRef = await addDoc(collection(db, COLLECTIONS.announcements), {
      baslik: baslik.trim(),
      icerik: icerik.trim(),
      yayinlayan_id: managerId,
      yayinlayan_ad: managerName,
      kapsam: ANNOUNCEMENT_SCOPE.CLUB,
      hedef_kitle: TARGET_AUDIENCE.CLUB_MEMBERS,
      club_id: clubId,
      club_ad: clubName,
      gorselUrl: ek.gorselUrl ?? null,
      dosyaUrl: ek.dosyaUrl ?? null,
      dosya_ad: ek.dosya_ad ?? null,
      dosya_tipi: ek.dosya_tipi ?? null,
      tarih: new Date().toISOString(),
      // Yayın bitiş tarihi isteğe bağlıdır; boşsa duyuru süresiz yayında kalır.
      bitis_tarihi: bitisTarihi ?? null,
      createdAt: serverTimestamp(),
    });

    try {
      await notificationService.notifyAnnouncement(
        ANNOUNCEMENT_SCOPE.CLUB,
        TARGET_AUDIENCE.CLUB_MEMBERS,
        clubId,
        baslik.trim(),
        icerik.trim(),
        { announcementId: docRef.id, clubName },
      );
    } catch (pushErr) {
      console.log("Kulüp duyurusu push bildirimi gönderilemedi:", pushErr);
    }

    return docRef.id;
  },

  // 3. Kullanıcıya Özel Duyuru Akışını Getirme
  getAnnouncementsForUser: async (
    userId: string,
    isSuperAdmin: boolean = false,
  ): Promise<AnnouncementItem[]> => {
    try {
      const q = query(collection(db, COLLECTIONS.announcements));
      const snap = await getDocs(q);

      const all: AnnouncementItem[] = snap.docs.map((d) => {
        const data = d.data();
        // Oluşturulma tarihi için önce createdAt, yoksa eski kayıtlardaki tarih alanı kullanılır.
        const createdAtIso = toIsoString(data.createdAt);
        const tarihIso = toIsoString(data.tarih);

        return {
          id: d.id,
          baslik: data.baslik || "",
          icerik: data.icerik || "",
          yayinlayan_id: data.yayinlayan_id || "",
          yayinlayan_ad: data.yayinlayan_ad || "Yönetici",
          kapsam: (data.kapsam || ANNOUNCEMENT_SCOPE.CLUB) as AnnouncementItem["kapsam"],
          hedef_kitle: (data.hedef_kitle || TARGET_AUDIENCE.ALL_MEMBERS) as TargetAudience,
          club_id: data.club_id || null,
          club_ad: data.club_ad || null,
          gorselUrl: data.gorselUrl || null,
          dosyaUrl: data.dosyaUrl || null,
          dosya_ad: data.dosya_ad || null,
          dosya_tipi: data.dosya_tipi === "pdf" ? "pdf" : null,
          bitis_tarihi: toIsoString(data.bitis_tarihi),
          tarih: createdAtIso || tarihIso || new Date().toISOString(),
        };
      });

      if (isSuperAdmin) {
        return all.sort((a, b) => new Date(b.tarih).getTime() - new Date(a.tarih).getTime());
      }

      const mQuery = query(
        collection(db, COLLECTIONS.memberships),
        where("user_id", "==", userId),
        where("status", "==", MEMBERSHIP_STATUS.ACTIVE),
      );
      const mSnap = await getDocs(mQuery);

      const activeClubIds: string[] = [];
      let isManagerInAnyClub = false;

      mSnap.forEach((docSnap) => {
        const data = docSnap.data();
        if (data.club_id) {
          activeClubIds.push(data.club_id);
        }
        const role = data.role || "";
        if (isClubManagerRole(role)) {
          isManagerInAnyClub = true;
        }
      });

      const filtered = all.filter((item) => {
        // Süresi dolan duyurular üye akışında gösterilmez. Yönetici görünümü
        // (isSuperAdmin) arşivi görebilsin diye bu kontrol atlanır.
        if (!isSuperAdmin && isExpired(item.bitis_tarihi)) return false;

        if (item.kapsam === ANNOUNCEMENT_SCOPE.SYSTEM) {
          if (
            item.hedef_kitle === TARGET_AUDIENCE.ALL_MEMBERS ||
            item.hedef_kitle === TARGET_AUDIENCE.EVERYONE
          )
            return true;
          if (item.hedef_kitle === TARGET_AUDIENCE.ALL_MANAGERS && isManagerInAnyClub) return true;
          if (item.hedef_kitle === TARGET_AUDIENCE.ALL_ADMINS && isSuperAdmin) return true;
          return false;
        }

        if (item.kapsam === ANNOUNCEMENT_SCOPE.CLUB && item.club_id) {
          return activeClubIds.includes(item.club_id);
        }

        return false;
      });

      return filtered.sort((a, b) => new Date(b.tarih).getTime() - new Date(a.tarih).getTime());
    } catch (error) {
      console.error("Duyuru çekme hatası:", error);
      throw error;
    }
  },

  // 4. Duyuru Güncelleme
  updateAnnouncement: async (
    announcementId: string,
    baslik: string,
    icerik: string,
    ek?: AnnouncementAttachment,
  ) => {
    if (!baslik.trim() || !icerik.trim()) {
      throw new Error("Başlık ve içerik boş bırakılamaz.");
    }

    const payload: Record<string, unknown> = {
      baslik: baslik.trim(),
      icerik: icerik.trim(),
      updatedAt: serverTimestamp(),
    };

    // Ekler yalnızca düzenleme ekranından gönderildiyse güncellenir.
    if (ek) {
      payload.gorselUrl = ek.gorselUrl ?? null;
      payload.dosyaUrl = ek.dosyaUrl ?? null;
      payload.dosya_ad = ek.dosya_ad ?? null;
      payload.dosya_tipi = ek.dosya_tipi ?? null;
    }

    await updateDoc(doc(db, COLLECTIONS.announcements, announcementId), payload);
  },

  // 5. Duyuru Silme
  deleteAnnouncement: async (announcementId: string) => {
    await deleteDoc(doc(db, COLLECTIONS.announcements, announcementId));
  },
};
