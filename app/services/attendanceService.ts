import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from "firebase/firestore";
import { db } from "../lib/firebase";
import { COLLECTIONS } from "../lib/db";
import { userService } from "./userService";
import { Attendance, FirestoreDate } from "../types";

export interface AttendanceRecord extends Attendance {
  user_ad: string;
  user_email: string;
}

export interface CheckInResult {
  status: "basarili" | "mukerrer";
  /** Kullanıcı etkinliğe "katılacağım" işaretlemiş miydi? */
  kayitli: boolean;
  /** Katılım listesi kontenjanı doldurmuş muydu? (kapıda katılım uyarısı) */
  kontenjanDolu: boolean;
  user_ad: string;
  user_email: string;
}

// Katılım listesi ile yoklama kayıtlarının birleştirilmiş satırı.
export interface RosterEntry {
  user_id: string;
  ad: string;
  email: string;
  /** Etkinliğe "katılacağım" işaretlemiş miydi? */
  kayitli: boolean;
  /** QR okutup yoklama vermiş miydi? */
  geldi: boolean;
  zaman_damgasi?: FirestoreDate;
}

export interface EventRoster {
  kontenjan: number | null;
  kayitliSayisi: number;
  gelenSayisi: number;
  gelmeyenSayisi: number;
  kayitsizGelenSayisi: number;
  entries: RosterEntry[];
}

const toMillis = (value: FirestoreDate | undefined): number => {
  if (!value) return 0;
  if (typeof value === "string") return new Date(value).getTime() || 0;
  if (typeof value === "object" && typeof value.seconds === "number") {
    return value.seconds * 1000;
  }
  return 0;
};

const getUserDisplay = (data: Record<string, unknown> | undefined, fallbackEmail = "") => {
  if (!data) {
    return { ad: "Bilinmeyen kullanıcı", email: fallbackEmail };
  }

  const ad = typeof data.ad === "string" ? data.ad : "";
  const soyad = typeof data.soyad === "string" ? data.soyad : "";
  const email = typeof data.email === "string" ? data.email : fallbackEmail;

  return {
    ad: `${ad} ${soyad}`.trim() || email || "Bilinmeyen kullanıcı",
    email,
  };
};

export const attendanceService = {
  // Aynı etkinlik + kullanıcı için doküman kimliği deterministiktir.
  // Böylece hızlı iki tarama bile ikinci bir kayıt oluşturamaz.
  checkIn: async (
    eventId: string,
    userId: string,
    adminId: string,
  ): Promise<CheckInResult> => {
    const userSnap = await getDoc(doc(db, COLLECTIONS.users, userId));
    if (!userSnap.exists()) {
      throw new Error("Bu QR koda ait kullanıcı bulunamadı.");
    }

    const userData = userSnap.data();
    const display = getUserDisplay(userData);
    const attendanceRef = doc(db, COLLECTIONS.attendance, `${eventId}_${userId}`);
    const eventRef = doc(db, COLLECTIONS.events, eventId);

    const result = await runTransaction(db, async (transaction) => {
      const eventSnap = await transaction.get(eventRef);
      if (!eventSnap.exists()) {
        throw new Error("Etkinlik bulunamadı.");
      }

      const eventData = eventSnap.data();
      const katilimcilar: string[] = Array.isArray(eventData.katilimcilar)
        ? (eventData.katilimcilar as string[])
        : [];
      const kontenjan = typeof eventData.kontenjan === "number" ? eventData.kontenjan : null;
      const kayitli = katilimcilar.includes(userId);
      const kontenjanDolu = kontenjan !== null && katilimcilar.length >= kontenjan;

      const attendanceSnap = await transaction.get(attendanceRef);
      if (attendanceSnap.exists()) {
        return { status: "mukerrer" as const, kayitli, kontenjanDolu };
      }

      transaction.set(attendanceRef, {
        event_id: eventId,
        user_id: userId,
        alan_yonetici_id: adminId,
        zaman_damgasi: serverTimestamp(),
      });

      // Yoklama, etkinliğin katılım (RSVP) listesini değiştirmez.
      // Böylece "katılacağım" diyenler ile kapıda gelenler ayrı ayrı izlenebilir.
      return { status: "basarili" as const, kayitli, kontenjanDolu };
    });

    return {
      ...result,
      user_ad: display.ad,
      user_email: display.email,
    };
  },

  // Etkinliğin katılım listesi (RSVP) ile yoklama kayıtlarını karşılaştırır.
  // Yönetici; kimin katılacağını bildirdiğini, kimin geldiğini ve kimin gelmediğini görür.
  getEventRoster: async (eventId: string): Promise<EventRoster> => {
    const [eventSnap, attendanceSnap] = await Promise.all([
      getDoc(doc(db, COLLECTIONS.events, eventId)),
      getDocs(query(collection(db, COLLECTIONS.attendance), where("event_id", "==", eventId))),
    ]);

    if (!eventSnap.exists()) {
      throw new Error("Etkinlik bulunamadı.");
    }

    const eventData = eventSnap.data();
    const kayitlilar: string[] = Array.isArray(eventData.katilimcilar)
      ? (eventData.katilimcilar as string[])
      : [];
    const kontenjan = typeof eventData.kontenjan === "number" ? eventData.kontenjan : null;

    const geldiMap = new Map<string, FirestoreDate>();
    attendanceSnap.docs.forEach((attendanceDoc) => {
      const data = attendanceDoc.data();
      if (typeof data.user_id === "string") {
        geldiMap.set(data.user_id, data.zaman_damgasi as FirestoreDate);
      }
    });

    const userIds = new Set<string>([...kayitlilar, ...geldiMap.keys()]);

    // Tüm kullanıcı koleksiyonu indirilmez; yalnızca listede geçen profiller okunur.
    const profiles = await userService.getUsersByIds([...userIds]);
    const users = new Map(
      [...profiles.entries()].map(([id, profile]) => [
        id,
        getUserDisplay(profile as unknown as Record<string, unknown>, profile.email),
      ]),
    );

    const entries: RosterEntry[] = [...userIds]
      .map((userId) => {
        const user = users.get(userId);
        return {
          user_id: userId,
          ad: user?.ad || "Bilinmeyen kullanıcı",
          email: user?.email || "",
          kayitli: kayitlilar.includes(userId),
          geldi: geldiMap.has(userId),
          zaman_damgasi: geldiMap.get(userId),
        };
      })
      .sort((a, b) => {
        // Önce gelmeyenler, sonra gelen kayıtlılar, en sonda kapıda gelenler.
        const group = (entry: RosterEntry) => (entry.geldi ? (entry.kayitli ? 1 : 2) : 0);
        const diff = group(a) - group(b);
        return diff !== 0 ? diff : a.ad.localeCompare(b.ad);
      });

    const gelenSayisi = entries.filter((entry) => entry.geldi).length;

    return {
      kontenjan,
      kayitliSayisi: kayitlilar.length,
      gelenSayisi,
      gelmeyenSayisi: entries.length - gelenSayisi,
      kayitsizGelenSayisi: entries.filter((entry) => entry.geldi && !entry.kayitli).length,
      entries,
    };
  },

  getEventAttendance: async (eventId: string): Promise<AttendanceRecord[]> => {
    const snapshot = await getDocs(
      query(collection(db, COLLECTIONS.attendance), where("event_id", "==", eventId)),
    );

    if (snapshot.empty) return [];

    const profiles = await userService.getUsersByIds(
      snapshot.docs.map((attendanceDoc) => attendanceDoc.data().user_id as string),
    );
    const users = new Map(
      [...profiles.entries()].map(([id, profile]) => [
        id,
        getUserDisplay(profile as unknown as Record<string, unknown>, profile.email),
      ]),
    );

    return snapshot.docs
      .map((attendanceDoc) => {
        const data = attendanceDoc.data() as Omit<AttendanceRecord, "id">;
        const user = users.get(data.user_id);

        return {
          id: attendanceDoc.id,
          ...data,
          user_ad: user?.ad || "Bilinmeyen kullanıcı",
          user_email: user?.email || "",
        };
      })
      .sort((a, b) => toMillis(b.zaman_damgasi) - toMillis(a.zaman_damgasi));
  },

  getUserAttendance: async (userId: string): Promise<Attendance[]> => {
    const snapshot = await getDocs(
      query(collection(db, COLLECTIONS.attendance), where("user_id", "==", userId)),
    );

    return snapshot.docs
      .map((attendanceDoc) => ({
        id: attendanceDoc.id,
        ...(attendanceDoc.data() as Omit<Attendance, "id">),
      }))
      .sort((a, b) => toMillis(b.zaman_damgasi) - toMillis(a.zaman_damgasi));
  },
};

export default attendanceService;
