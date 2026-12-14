import {
  collection,
  query,
  where,
  getDoc,
  getDocs,
  addDoc,
  arrayUnion,
  deleteDoc,
  updateDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  DocumentData,
  QueryDocumentSnapshot,
  Unsubscribe,
} from "firebase/firestore";
import { db } from "../lib/firebase";
import { COLLECTIONS } from "../lib/db";
import { endOfDayIso, nowMs } from "../lib/eventDate";
import { MAX_ATTACHMENT_BYTES, LocalAttachment } from "../lib/announcementFiles";
import { uploadFileToStorage } from "../lib/storageUpload";
import { notificationService } from "./notificationService";
import {
  ANNOUNCEMENT_SCOPE,
  Announcement,
  CLUB_STATUS,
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
export const isAnnouncementExpired = (value?: string | null): boolean => {
  if (!value) return false;
  const end = new Date(value).getTime();
  return Number.isFinite(end) && end < nowMs();
};

// Takvimden seçilen günün sonunu (23:59:59.999) ISO metnine çevirir.
export { endOfDayIso };

// Firestore duyuru belgesini ekranların kullandığı modele çevirir.
const mapAnnouncementDoc = (d: QueryDocumentSnapshot<DocumentData>): AnnouncementItem => {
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
    goruntulenme_uids: Array.isArray(data.goruntulenme_uids) ? data.goruntulenme_uids : [],
    tarih: createdAtIso || tarihIso || new Date().toISOString(),
  };
};

// Kullanıcı belgelerindeki yedek görüntüleme kayıtlarını duyuru bazında toplar.
// Duyuru belgesi güncellenemediğinde (kural yayınlanmadıysa) kayıt buraya yazılır.
const buildUserViewCounts = (
  docs: Array<{ id: string; data: DocumentData }>,
): Map<string, Set<string>> => {
  const counts = new Map<string, Set<string>>();

  docs.forEach(({ id: uid, data }) => {
    const viewed = data.goruntulenen_duyurular;
    if (!Array.isArray(viewed)) return;

    viewed.forEach((announcementId) => {
      if (typeof announcementId !== "string") return;
      if (!counts.has(announcementId)) counts.set(announcementId, new Set());
      counts.get(announcementId)?.add(uid);
    });
  });

  return counts;
};

// Tüm kullanıcıları okuyup duyuru bazlı görüntüleyen kümesini üretir.
const getUserViewCounts = async (): Promise<Map<string, Set<string>>> => {
  const snap = await getDocs(collection(db, COLLECTIONS.users));
  return buildUserViewCounts(snap.docs.map((d) => ({ id: d.id, data: d.data() })));
};

// Duyuru belgesindeki uid listesi ile kullanıcı belgelerindeki yedek kayıtları
// birleştirir. Böylece kural yayınlanmadan önce yapılan görüntülemeler de sayılır.
const mergeUserViewCounts = (
  items: AnnouncementItem[],
  counts: Map<string, Set<string>>,
): AnnouncementItem[] =>
  items.map((item) => {
    const fallback = counts.get(item.id);
    if (!fallback || fallback.size === 0) return item;

    return {
      ...item,
      goruntulenme_uids: Array.from(new Set([...(item.goruntulenme_uids ?? []), ...fallback])),
    };
  });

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
    includeViewCounts: boolean = false,
  ): Promise<AnnouncementItem[]> => {
    try {
      const q = query(collection(db, COLLECTIONS.announcements));
      const snap = await getDocs(q);

      const all: AnnouncementItem[] = snap.docs.map(mapAnnouncementDoc);
      const viewCounts = includeViewCounts ? await getUserViewCounts() : null;
      const withCounts = (items: AnnouncementItem[]) =>
        viewCounts ? mergeUserViewCounts(items, viewCounts) : items;

      if (isSuperAdmin) {
        return withCounts(all).sort(
          (a, b) => new Date(b.tarih).getTime() - new Date(a.tarih).getTime(),
        );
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

      // Pasif kulüpler yalnızca sistem yöneticisine görünür; duyuruları da gizlenir.
      // Kural listeyi "aktif" filtresiyle sınırladığı için kulüp durumları
      // kullanıcının üye olduğu kulüpler için tek tek okunur.
      const memberClubDocs = await Promise.all(
        Array.from(new Set(activeClubIds)).map((clubId) =>
          getDoc(doc(db, COLLECTIONS.clubs, clubId)),
        ),
      );
      const passiveClubIds = new Set(
        memberClubDocs
          .filter((clubDoc) => clubDoc.exists() && clubDoc.data().durum === CLUB_STATUS.PASSIVE)
          .map((clubDoc) => clubDoc.id),
      );

      const filtered = all.filter((item) => {
        if (item.club_id && passiveClubIds.has(item.club_id)) return false;

        // Süresi dolan duyurular üye akışında gösterilmez. Yönetici görünümü
        // (isSuperAdmin) arşivi görebilsin diye bu kontrol atlanır.
        if (!isSuperAdmin && isAnnouncementExpired(item.bitis_tarihi)) return false;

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

      return withCounts(filtered).sort(
        (a, b) => new Date(b.tarih).getTime() - new Date(a.tarih).getTime(),
      );
    } catch (error) {
      console.error("Duyuru çekme hatası:", error);
      throw error;
    }
  },

  // 4. Duyuru Görüntüleme Kaydı
  // Aynı kullanıcı aynı duyuruyu birden fazla açsa da listede bir kez yer alır.
  markAnnouncementViewed: async (announcementId: string, userId: string) => {
    try {
      await updateDoc(doc(db, COLLECTIONS.announcements, announcementId), {
        goruntulenme_uids: arrayUnion(userId),
      });
    } catch (announcementError) {
      try {
        await updateDoc(doc(db, COLLECTIONS.users, userId), {
          goruntulenen_duyurular: arrayUnion(announcementId),
        });
      } catch (userError) {
        console.log("Duyuru görüntüleme kaydı yazılamadı:", announcementError, userError);
        throw userError;
      }
    }
  },

  // 5. Kulüp Duyurularını Canlı Dinleme
  // Yönetici ekranı açıkken bir üye duyuruyu görüntülediğinde sayaç anında artar.
  subscribeToClubAnnouncements: (
    clubId: string,
    onData: (items: AnnouncementItem[]) => void,
    onError?: (error: unknown) => void,
  ): Unsubscribe => {
    let announcements: AnnouncementItem[] = [];
    let viewCounts = new Map<string, Set<string>>();

    const emit = () => {
      const merged = mergeUserViewCounts(announcements, viewCounts)
        .filter((item) => item.club_id === clubId)
        .sort((a, b) => new Date(b.tarih).getTime() - new Date(a.tarih).getTime());
      onData(merged);
    };

    const unsubscribeAnnouncements = onSnapshot(
      collection(db, COLLECTIONS.announcements),
      (snap) => {
        announcements = snap.docs.map(mapAnnouncementDoc);
        emit();
      },
      (error) => onError?.(error),
    );

    // Yedek görüntüleme kayıtları kullanıcı belgelerinde tutulduğu için
    // sayaçların canlı güncellenmesi adına bu koleksiyon da dinlenir.
    const unsubscribeUsers = onSnapshot(
      collection(db, COLLECTIONS.users),
      (snap) => {
        viewCounts = buildUserViewCounts(snap.docs.map((d) => ({ id: d.id, data: d.data() })));
        emit();
      },
      (error) => onError?.(error),
    );

    return () => {
      unsubscribeAnnouncements();
      unsubscribeUsers();
    };
  },

  // 6. Duyuru Güncelleme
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

  // 7. Duyuru Silme
  deleteAnnouncement: async (announcementId: string) => {
    await deleteDoc(doc(db, COLLECTIONS.announcements, announcementId));
  },
};
