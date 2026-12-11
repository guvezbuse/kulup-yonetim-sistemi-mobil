import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import { db } from "../lib/firebase";
import { COLLECTIONS } from "../lib/db";
import { getClubEvents } from "./eventService";
import { nowMs } from "../lib/eventDate";
import { userService } from "./userService";
import {
  ABSENCE_TYPE,
  Absence,
  AbsenceType,
  CLUB_ROLE,
  ClubRole,
  Event,
  FirestoreDate,
  MEMBERSHIP_STATUS,
  MembershipStatus,
} from "../types";

// Etkinlik başladıktan sonra yoklama için tanınan süre. Bu süre dolmadan
// kimse devamsız sayılmaz; etkinlik sırasında liste açıldığında üyelerin
// yanlışlıkla "gelmedi" görünmesini engeller.
const YOKLAMA_TOLERANS_MS = 6 * 60 * 60 * 1000;

// Firestore "in" sorgusu tek seferde en fazla 30 değer kabul eder.
const IN_CHUNK_SIZE = 30;

export interface DisciplineRow {
  membership_id: string;
  user_id: string;
  ad: string;
  email: string;
  role: ClubRole;
  status: MembershipStatus;
  /** Yoklamada kaydı bulunan etkinlik sayısı */
  katildi: number;
  /** Katılacağını bildirip gelmediği etkinlik sayısı (mazeretsiz) */
  gelmedi: number;
  /** Devamsızlığı mazeretli işaretlenen etkinlik sayısı */
  mazeretli: number;
  /** Katılım oranı (0-100). Mazeretli devamsızlık orana dahil edilmez. */
  oran: number;
  son_devamsizlik?: FirestoreDate;
}

export interface DisciplineSummary {
  rows: DisciplineRow[];
  etkinlikSayisi: number;
  uyeSayisi: number;
  gelmediToplam: number;
  mazeretliToplam: number;
  /** Elle girilen kayıtlar okunamadıysa true (kural yayınlanmamış olabilir). */
  manuelOkunamadi: boolean;
}

export interface AbsenceDetail {
  event_id: string;
  event_baslik: string;
  tarih: FirestoreDate;
  tur: AbsenceType;
  aciklama?: string;
  /** true: yönetici elle yazdı, false: RSVP + yoklama karşılaştırmasından türetildi */
  elle: boolean;
}

const toMillis = (value: FirestoreDate | undefined): number => {
  if (!value) return 0;
  if (typeof value === "string") return new Date(value).getTime() || 0;
  if (typeof value === "object" && typeof value.seconds === "number") {
    return value.seconds * 1000;
  }
  return 0;
};

const pairKey = (userId: string, eventId: string) => `${userId}|${eventId}`;

const isEnded = (event: Event): boolean => {
  const millis = toMillis(event.tarih);
  if (!millis) return false;
  return millis + YOKLAMA_TOLERANS_MS < nowMs();
};

const chunk = <T>(items: T[], size: number): T[][] => {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }
  return result;
};

const toAbsence = (id: string, data: Record<string, unknown>): Absence | null => {
  const tur = data.tur;
  if (
    typeof data.club_id !== "string" ||
    typeof data.user_id !== "string" ||
    typeof data.event_id !== "string" ||
    (tur !== ABSENCE_TYPE.MAZERETLI && tur !== ABSENCE_TYPE.MAZERETSIZ)
  ) {
    return null;
  }

  return {
    id,
    club_id: data.club_id,
    user_id: data.user_id,
    event_id: data.event_id,
    tur: tur as AbsenceType,
    aciklama: typeof data.aciklama === "string" ? data.aciklama : undefined,
    kaydeden_id: typeof data.kaydeden_id === "string" ? data.kaydeden_id : "",
    createdAt: (data.createdAt as FirestoreDate | undefined) ?? undefined,
  };
};

// Kulübün sona ermiş etkinlikleri için yoklama kayıtlarını toplar.
const fetchAttendanceKeys = async (eventIds: string[]): Promise<Set<string>> => {
  const keys = new Set<string>();
  if (eventIds.length === 0) return keys;

  for (const group of chunk(eventIds, IN_CHUNK_SIZE)) {
    const snapshot = await getDocs(
      query(collection(db, COLLECTIONS.attendance), where("event_id", "in", group)),
    );

    snapshot.docs.forEach((attendanceDoc) => {
      const data = attendanceDoc.data();
      if (typeof data.user_id === "string" && typeof data.event_id === "string") {
        keys.add(pairKey(data.user_id, data.event_id));
      }
    });
  }

  return keys;
};

interface ClubDisciplineData {
  events: Event[];
  attendedKeys: Set<string>;
  missed: Map<string, AbsenceDetail>;
  excused: Map<string, AbsenceDetail>;
  manualReadFailed: boolean;
}

// Türetilmiş devamsızlık (RSVP var, yoklama yok) ile yöneticinin elle
// eklediği kayıtları tek bir kümede birleştirir. Aynı üye-etkinlik ikilisi
// iki kez sayılmaz; elle girilen mazeret, türetilmiş kaydı geçersiz kılar.
const loadClubDiscipline = async (clubId: string): Promise<ClubDisciplineData> => {
  const allEvents = await getClubEvents(clubId);
  const events = allEvents.filter(isEnded);
  const eventById = new Map(allEvents.map((event) => [event.id, event]));

  // Elle girilen kayıtlar ayrı bir koleksiyonda tutulduğu için kuralı henüz
  // yayınlanmamış bir ortamda okuma reddedilebilir. Bu durumda türetilmiş
  // devamsızlık yine gösterilir; ekran yalnızca uyarı bandı çıkarır.
  let manualDocs: Array<{ id: string; data: Record<string, unknown> }> = [];
  let manualReadFailed = false;

  try {
    const snapshot = await getDocs(
      query(collection(db, COLLECTIONS.devamsizlik), where("club_id", "==", clubId)),
    );
    manualDocs = snapshot.docs.map((absenceDoc) => ({
      id: absenceDoc.id,
      data: absenceDoc.data(),
    }));
  } catch (error) {
    manualReadFailed = true;
    console.log("Elle girilen devamsızlık kayıtları okunamadı:", error);
  }

  const attendedKeys = await fetchAttendanceKeys(events.map((event) => event.id));

  const missed = new Map<string, AbsenceDetail>();
  const excused = new Map<string, AbsenceDetail>();

  // 1) Katılacağını bildirip yoklamada görünmeyenler.
  events.forEach((event) => {
    event.katilimcilar.forEach((userId) => {
      const key = pairKey(userId, event.id);
      if (attendedKeys.has(key)) return;

      missed.set(key, {
        event_id: event.id,
        event_baslik: event.baslik,
        tarih: event.tarih,
        tur: ABSENCE_TYPE.MAZERETSIZ,
        elle: false,
      });
    });
  });

  // 2) Yöneticinin elle girdiği kayıtlar ve mazeret işaretleri.
  manualDocs
    .map((item) => toAbsence(item.id, item.data))
    .filter((absence): absence is Absence => absence !== null)
    .forEach((absence) => {
      const key = pairKey(absence.user_id, absence.event_id);
      const event = eventById.get(absence.event_id);

      const detail: AbsenceDetail = {
        event_id: absence.event_id,
        event_baslik: event?.baslik || "Etkinlik kaydı bulunamadı",
        tarih: event?.tarih || absence.createdAt || "",
        tur: absence.tur,
        aciklama: absence.aciklama,
        elle: true,
      };

      if (absence.tur === ABSENCE_TYPE.MAZERETLI) {
        excused.set(key, detail);
        missed.delete(key);
        return;
      }

      // Yoklamada kaydı olan bir üyeyi elle devamsız yazmak çelişki yaratır;
      // yoklama kaydı esas alınır.
      if (attendedKeys.has(key)) return;

      missed.set(key, detail);
      excused.delete(key);
    });

  return { events, attendedKeys, missed, excused, manualReadFailed };
};

const buildRows = async (clubId: string, data: ClubDisciplineData) => {
  const memberSnapshot = await getDocs(
    query(collection(db, COLLECTIONS.memberships), where("club_id", "==", clubId)),
  );

  // Aynı üyenin birden fazla üyelik belgesi olabilir; ilk geçerli kayıt alınır.
  const membershipByUser = new Map<
    string,
    { membership_id: string; role: ClubRole; status: MembershipStatus }
  >();

  memberSnapshot.docs.forEach((memberDoc) => {
    const memberData = memberDoc.data();
    const userId = memberData.user_id;
    if (typeof userId !== "string") return;
    if (membershipByUser.has(userId)) return;

    const status = (memberData.status || MEMBERSHIP_STATUS.PENDING) as MembershipStatus;
    if (status !== MEMBERSHIP_STATUS.ACTIVE && status !== MEMBERSHIP_STATUS.PASSIVE) return;

    membershipByUser.set(userId, {
      membership_id: memberDoc.id,
      role: (memberData.role || CLUB_ROLE.MEMBER) as ClubRole,
      status,
    });
  });

  const userIds = [...membershipByUser.keys()];
  const profiles = await userService.getUsersByIds(userIds);

  const rows: DisciplineRow[] = userIds.map((userId) => {
    const membership = membershipByUser.get(userId)!;
    const profile = profiles.get(userId);

    const katildi = data.events.reduce(
      (total, event) => (data.attendedKeys.has(pairKey(userId, event.id)) ? total + 1 : total),
      0,
    );

    const missedDetails = [...data.missed.entries()]
      .filter(([key]) => key.startsWith(`${userId}|`))
      .map(([, detail]) => detail);

    const excusedDetails = [...data.excused.entries()]
      .filter(([key]) => key.startsWith(`${userId}|`))
      .map(([, detail]) => detail);

    const gelmedi = missedDetails.length;
    const mazeretli = excusedDetails.length;
    const toplam = katildi + gelmedi + mazeretli;

    const sonDevamsizlik = [...missedDetails, ...excusedDetails].reduce<FirestoreDate | undefined>(
      (latest, detail) => {
        if (!latest) return detail.tarih;
        return toMillis(detail.tarih) > toMillis(latest) ? detail.tarih : latest;
      },
      undefined,
    );

    return {
      membership_id: membership.membership_id,
      user_id: userId,
      ad: profile ? `${profile.ad || ""} ${profile.soyad || ""}`.trim() : "",
      email: profile?.email || "",
      role: membership.role,
      status: membership.status,
      katildi,
      gelmedi,
      mazeretli,
      oran: toplam > 0 ? Math.round((katildi / toplam) * 100) : 0,
      son_devamsizlik: sonDevamsizlik,
    };
  });

  rows.sort((a, b) => {
    if (b.gelmedi !== a.gelmedi) return b.gelmedi - a.gelmedi;
    return (a.ad || a.email).localeCompare(b.ad || b.email, "tr");
  });

  return rows;
};

export const disciplineService = {
  // Kulübün tüm üyeleri için katılım/devamsızlık özeti.
  getClubDiscipline: async (clubId: string): Promise<DisciplineSummary> => {
    const data = await loadClubDiscipline(clubId);
    const rows = await buildRows(clubId, data);

    return {
      rows,
      etkinlikSayisi: data.events.length,
      uyeSayisi: rows.length,
      gelmediToplam: rows.reduce((total, row) => total + row.gelmedi, 0),
      mazeretliToplam: rows.reduce((total, row) => total + row.mazeretli, 0),
      manuelOkunamadi: data.manualReadFailed,
    };
  },

  // Tek üyenin devamsızlık dökümü (mazeretli + mazeretsiz).
  getMemberAbsences: async (clubId: string, userId: string): Promise<AbsenceDetail[]> => {
    const data = await loadClubDiscipline(clubId);

    return [...data.missed.entries(), ...data.excused.entries()]
      .filter(([key]) => key.startsWith(`${userId}|`))
      .map(([, detail]) => detail)
      .sort((a, b) => toMillis(b.tarih) - toMillis(a.tarih));
  },

  // Elle devamsızlık kaydı. Belge kimliği deterministik olduğu için aynı
  // üye-etkinlik için ikinci kayıt oluşmaz; tekrar yazmak türü günceller.
  addManualAbsence: async (
    {
      clubId,
      eventId,
      userId,
      tur = ABSENCE_TYPE.MAZERETSIZ,
      aciklama = "",
    }: {
      clubId: string;
      eventId: string;
      userId: string;
      tur?: AbsenceType;
      aciklama?: string;
    },
    kaydedenId: string,
  ): Promise<void> => {
    const eventSnap = await getDoc(doc(db, COLLECTIONS.events, eventId));
    if (!eventSnap.exists()) {
      throw new Error("Etkinlik bulunamadı.");
    }

    if (eventSnap.data().club_id !== clubId) {
      throw new Error("Etkinlik bu kulübe ait değil.");
    }

    await setDoc(
      doc(db, COLLECTIONS.devamsizlik, `${clubId}_${userId}_${eventId}`),
      {
        club_id: clubId,
        user_id: userId,
        event_id: eventId,
        tur,
        aciklama: aciklama.trim(),
        kaydeden_id: kaydedenId,
        createdAt: serverTimestamp(),
      },
      { merge: true },
    );
  },

  // Elle girilen kaydı siler. Türetilmiş devamsızlık silinemez; kaynağı
  // etkinliğin katılım listesi ve yoklama kaydıdır.
  removeManualAbsence: async (clubId: string, userId: string, eventId: string): Promise<void> => {
    await deleteDoc(doc(db, COLLECTIONS.devamsizlik, `${clubId}_${userId}_${eventId}`));
  },
};

export default disciplineService;
