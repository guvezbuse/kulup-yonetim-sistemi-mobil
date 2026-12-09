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
import { describeSanction } from "../lib/sanction";
import { SANCTION_TYPE, Sanction, SanctionType } from "../types";

export interface SanctionInput {
  clubId: string;
  userId: string;
  tur: SanctionType;
  /** tur === "sure" için zorunlu. */
  bitisTarihi?: Date;
  /** tur === "etkinlik" için zorunlu. */
  etkinlikSayisi?: number;
  sebep?: string;
}

// Belge kimliği deterministiktir: bir üyenin bir kulüpte tek aktif yaptırımı
// olur, yeni yaptırım öncekini değiştirir.
const sanctionDocId = (clubId: string, userId: string) => `${clubId}_${userId}`;

const toSanction = (id: string, data: Record<string, unknown>): Sanction | null => {
  const tur = data.tur;
  if (tur !== SANCTION_TYPE.SURE && tur !== SANCTION_TYPE.ETKINLIK) return null;

  return {
    id,
    club_id: String(data.club_id ?? ""),
    user_id: String(data.user_id ?? ""),
    tur,
    bitis_tarihi: data.bitis_tarihi as Sanction["bitis_tarihi"],
    etkinlik_sayisi:
      typeof data.etkinlik_sayisi === "number" ? data.etkinlik_sayisi : undefined,
    sebep: typeof data.sebep === "string" ? data.sebep : undefined,
    veren_id: String(data.veren_id ?? ""),
    createdAt: data.createdAt as Sanction["createdAt"],
  };
};

export const sanctionService = {
  // Kulübün tüm yaptırımları: user_id -> yaptırım.
  getClubSanctions: async (clubId: string): Promise<Record<string, Sanction>> => {
    const snapshot = await getDocs(
      query(collection(db, COLLECTIONS.yaptirimlar), where("club_id", "==", clubId)),
    );

    const result: Record<string, Sanction> = {};
    snapshot.docs.forEach((item) => {
      const sanction = toSanction(item.id, item.data());
      if (sanction) result[sanction.user_id] = sanction;
    });
    return result;
  },

  getSanction: async (clubId: string, userId: string): Promise<Sanction | null> => {
    const snap = await getDoc(doc(db, COLLECTIONS.yaptirimlar, sanctionDocId(clubId, userId)));
    if (!snap.exists()) return null;
    return toSanction(snap.id, snap.data());
  },

  apply: async (input: SanctionInput, verenId: string): Promise<void> => {
    if (input.tur === SANCTION_TYPE.SURE && !input.bitisTarihi) {
      throw new Error("Yaptırımın bitiş tarihi belirtilmedi.");
    }
    if (input.tur === SANCTION_TYPE.ETKINLIK && !input.etkinlikSayisi) {
      throw new Error("Yasaklanacak etkinlik sayısı belirtilmedi.");
    }

    const payload: Record<string, unknown> = {
      club_id: input.clubId,
      user_id: input.userId,
      tur: input.tur,
      veren_id: verenId,
      createdAt: serverTimestamp(),
    };

    if (input.tur === SANCTION_TYPE.SURE) {
      payload.bitis_tarihi = input.bitisTarihi;
    } else {
      payload.etkinlik_sayisi = input.etkinlikSayisi;
    }

    if (input.sebep?.trim()) {
      payload.sebep = input.sebep.trim();
    }

    await setDoc(doc(db, COLLECTIONS.yaptirimlar, sanctionDocId(input.clubId, input.userId)), payload);
  },

  clear: async (clubId: string, userId: string): Promise<void> => {
    await deleteDoc(doc(db, COLLECTIONS.yaptirimlar, sanctionDocId(clubId, userId)));
  },

  // Katılım engeli için: kullanıcının o kulüpteki aktif yaptırımını döndürür.
  getActiveSanction: async (
    clubId: string,
    userId: string,
    events: Array<{ tarih?: Sanction["bitis_tarihi"] }>,
  ) => {
    const sanction = await sanctionService.getSanction(clubId, userId);
    if (!sanction) return null;

    const state = describeSanction(sanction, events);
    return state.active ? { sanction, state } : null;
  },
};

export default sanctionService;
