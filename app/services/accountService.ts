import {
  arrayRemove,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { auth, db, storage } from "../lib/firebase";
import { COLLECTIONS } from "../lib/db";
import { membershipService } from "./membershipService";

// Hesap silme iki adımda yürür:
// 1) Firestore'daki kişisel kayıtlar temizlenir — kullanıcı hâlâ oturum açık
//    olmalıdır, çünkü kurallar request.auth.uid üzerinden çalışır.
// 2) Firebase Auth kaydı silinir (authStore.deleteAccount). Bu adım geri
//    alınamaz, bu yüzden en sonda yapılır.
//
// Kulüp arşivine ait kayıtlar (attendance, devamsizlik, yaptirimlar) bilinçli
// olarak silinmez: yoklama ve devamsızlık diğer üyelerin geçmişini de ilgilendirir
// ve kurallarda yalnızca sistem adminine açıktır.

export interface AccountCleanupSummary {
  memberships: number;
  joinRequests: number;
  notifications: number;
  invitations: number;
  eventParticipations: number;
  avatarDeleted: boolean;
}

// Kullanıcıya ait belgeleri koleksiyon + alan üzerinden siler.
// Sorgu koleksiyonun tamamını değil yalnızca eşleşen belgeleri çeker.
const deleteOwnedDocuments = async (
  collectionName: string,
  field: string,
  value: string,
): Promise<number> => {
  const snapshot = await getDocs(query(collection(db, collectionName), where(field, "==", value)));

  for (const item of snapshot.docs) {
    await deleteDoc(item.ref);
  }

  return snapshot.size;
};

// Etkinlik belgelerindeki RSVP dizisinden kullanıcıyı çıkarır.
// Üyelik silmek bu diziyi temizlemediği için ayrıca işlenir; kural, üyenin
// yalnızca kendi kaydını çıkarmasına izin verir (isSelfParticipationChange).
const leaveEvents = async (uid: string): Promise<number> => {
  const snapshot = await getDocs(
    query(collection(db, COLLECTIONS.events), where("katilimcilar", "array-contains", uid)),
  );

  for (const item of snapshot.docs) {
    await updateDoc(item.ref, { katilimcilar: arrayRemove(uid) });
  }

  return snapshot.size;
};

// Profil fotoğrafı Storage'da ayrı durur; Firestore belgesi silinince
// kendiliğinden silinmez. Dosya yolu indirme adresinin içinden çıkarılır.
const deleteAvatarFile = async (avatarUrl?: string | null): Promise<boolean> => {
  if (!avatarUrl) return false;

  const match = avatarUrl.match(/\/o\/([^?]+)/);
  const bucket = storage.app.options.storageBucket;
  const currentUser = auth.currentUser;
  if (!match || !bucket || !currentUser) return false;

  try {
    const filePath = decodeURIComponent(match[1]);
    const idToken = await currentUser.getIdToken();
    const response = await fetch(
      `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o/` +
        encodeURIComponent(filePath),
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${idToken}` },
      },
    );

    return response.ok;
  } catch {
    // Fotoğraf silinemezse hesap silme durdurulmaz; dosya yetim kalır.
    return false;
  }
};

export const accountService = {
  // Hesap silinmeden önce çalıştırılan kontroller.
  // Aktif kulüp yöneticisi olan hesap silinirse kulüp yöneticisiz kalır.
  assertDeletable: async (uid: string) => {
    if (await membershipService.isManagerOfAnyClub(uid)) {
      throw new Error(
        "Aktif yöneticisi olduğunuz kulüpler var. Hesabınızı silmeden önce yöneticiliği başka bir üyeye devretmelisiniz.",
      );
    }
  },

  deleteAccountData: async (
    uid: string,
    email: string,
    avatarUrl?: string | null,
  ): Promise<AccountCleanupSummary> => {
    const memberships = await deleteOwnedDocuments(COLLECTIONS.memberships, "user_id", uid);
    const joinRequests = await deleteOwnedDocuments(COLLECTIONS.joinRequests, "user_id", uid);
    const notifications = await deleteOwnedDocuments(COLLECTIONS.notifications, "user_id", uid);
    // Davetlerde user_id yok; kişiye e-posta adresi üzerinden bağlanır.
    const invitations = email
      ? await deleteOwnedDocuments(COLLECTIONS.invitations, "email", email)
      : 0;
    const eventParticipations = await leaveEvents(uid);
    const avatarDeleted = await deleteAvatarFile(avatarUrl);

    // Profil belgesi en son silinir: kurallardaki isSuperAdmin() kontrolü
    // users/{uid} belgesine bakar, erken silinirse sonraki adımlar etkilenir.
    await deleteDoc(doc(db, COLLECTIONS.users, uid));

    return {
      memberships,
      joinRequests,
      notifications,
      invitations,
      eventParticipations,
      avatarDeleted,
    };
  },
};
