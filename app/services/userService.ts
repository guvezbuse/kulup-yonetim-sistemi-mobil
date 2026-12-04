import { db } from "../lib/firebase";
import { COLLECTIONS } from "../lib/db";
import { collection, getDocs, doc, updateDoc, query, where } from "firebase/firestore";
import { User } from "../types";

// Firestore "in" filtresi tek sorguda en fazla 30 değer kabul eder.
const FIRESTORE_IN_LIMIT = 30;

export type UserProfileUpdate = Partial<
  Pick<User, "ad" | "soyad" | "email" | "telefon" | "student_no" | "bolum" | "avatarUrl">
>;

export const userService = {
  // Tüm kullanıcıları çek
  getAllUsers: async (): Promise<User[]> => {
    const querySnapshot = await getDocs(collection(db, COLLECTIONS.users));
    const users: User[] = [];
    querySnapshot.forEach((docSnap) => {
      users.push({ ...docSnap.data(), uid: docSnap.id } as User);
    });
    return users;
  },

  // Verilen kimliklerin profilini getirir.
  // Tüm kullanıcı koleksiyonunu indirmek yerine yalnızca istenen kayıtlar
  // okunur; 30'luk parçalar hâlinde "in" sorgusu kullanılır.
  getUsersByIds: async (userIds: string[]): Promise<Map<string, User>> => {
    const uniqueIds = [...new Set(userIds.filter((id) => typeof id === "string" && id))];
    const users = new Map<string, User>();

    for (let index = 0; index < uniqueIds.length; index += FIRESTORE_IN_LIMIT) {
      const chunk = uniqueIds.slice(index, index + FIRESTORE_IN_LIMIT);
      const snapshot = await getDocs(
        query(
          collection(db, COLLECTIONS.users),
          // __name__ karşılaştırması belge referansı ister; düz kimlik metni eşleşmez.
          where(
            "__name__",
            "in",
            chunk.map((id) => doc(db, COLLECTIONS.users, id)),
          ),
        ),
      );

      snapshot.forEach((docSnap) => {
        users.set(docSnap.id, { ...docSnap.data(), uid: docSnap.id } as User);
      });
    }

    return users;
  },

  // Kullanıcının sistem adminliğini güncelle
  updateUserAdmin: async (userId: string, isAdmin: boolean) => {
    const userRef = doc(db, COLLECTIONS.users, userId);
    await updateDoc(userRef, { is_admin: isAdmin });
  },

  // Profil alanlarını tek noktadan güncelle
  updateUserProfile: async (userId: string, data: UserProfileUpdate) => {
    const payload = Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined),
    );

    if (Object.keys(payload).length === 0) return;

    await updateDoc(doc(db, COLLECTIONS.users, userId), payload);
  },
};
