import { create } from "zustand";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signOut,
  sendPasswordResetEmail,
  onAuthStateChanged,
  updateEmail,
  updatePassword as updateAuthPassword,
  updateProfile as updateAuthDisplayName,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  User as FirebaseUser,
} from "firebase/auth";
import { doc, setDoc, getDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "../lib/firebase";
import { getErrorMessage } from "../lib/errors";
import { accountService } from "../services/accountService";
import { userService, UserProfileUpdate } from "../services/userService";
import { User } from "../types";

interface AuthState {
  user: FirebaseUser | null;
  profile: User | null;
  loading: boolean;
  error: string | null;
  initializeAuthListener: () => () => void;
  fetchProfile: (uid: string) => Promise<User | null>;
  login: (email: string, pass: string) => Promise<User | null>;
  register: (data: {
    ad: string;
    soyad: string;
    email: string;
    pass: string;
    telefon?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshEmailVerification: () => Promise<boolean>;
  updateProfile: (data: UserProfileUpdate) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  deleteAccount: (password: string) => Promise<void>;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  profile: null,
  loading: true,
  error: null,

  clearError: () => set({ error: null }),

  // Firestore'dan kullanıcı profilini çeken yardımcı fonksiyon
  fetchProfile: async (uid: string): Promise<User | null> => {
    try {
      const userDoc = await getDoc(doc(db, "users", uid));
      if (userDoc.exists()) {
        const rawData = userDoc.data();
        const profileData: User = {
          uid,
          email: rawData.email || "",
          ad: rawData.ad || "",
          soyad: rawData.soyad || "",
          telefon: rawData.telefon || "",
          student_no: rawData.student_no || "",
          bolum: rawData.bolum || "",
          avatarUrl: rawData.avatarUrl || "",
          is_admin: rawData.is_admin === true,
          // Alan hiç yoksa eski hesap: doğrulama istenmez (undefined kalır).
          email_dogrulandi:
            rawData.email_dogrulandi === false
              ? false
              : rawData.email_dogrulandi === true
                ? true
                : undefined,
          createdAt: rawData.createdAt || null,
        };
        set({ profile: profileData });
        return profileData;
      } else {
        const fallbackProfile: User = {
          uid,
          email: auth.currentUser?.email || "",
          ad: "",
          soyad: "",
          is_admin: false,
        };
        set({ profile: fallbackProfile });
        return fallbackProfile;
      }
    } catch (e) {
      console.log("Profil verisi çekilemedi:", e);
      return null;
    }
  },

  // Uygulama açılışında oturum durumunu takip eden dinleyici
  initializeAuthListener: () => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        set({ user: firebaseUser });
        await get().fetchProfile(firebaseUser.uid);
        set({ loading: false });
      } else {
        set({ user: null, profile: null, loading: false });
      }
    });
    return unsubscribe;
  },

  // Giriş yapma fonksiyonu: Giriş biter bitmez Firestore profilini garantiye alır
  login: async (email: string, pass: string) => {
    set({ loading: true, error: null });
    try {
      const userCredential = await signInWithEmailAndPassword(auth, email.trim(), pass);
      const firebaseUser = userCredential.user;
      set({ user: firebaseUser });

      // Firestore profilini anında yükle ve döndür
      const userProfile = await get().fetchProfile(firebaseUser.uid);
      set({ loading: false });
      return userProfile;
    } catch (err) {
      set({ error: getErrorMessage(err, "İşlem başarısız."), loading: false });
      throw err;
    }
  },

  // Kayıt olma fonksiyonu
  register: async ({ ad, soyad, email, pass, telefon = "" }) => {
    set({ loading: true, error: null });
    try {
      const res = await createUserWithEmailAndPassword(auth, email.trim(), pass);
      const uid = res.user.uid;

      const profileData: User = {
        uid,
        email: email.trim(),
        ad,
        soyad,
        telefon,
        student_no: "",
        is_admin: false,
        email_dogrulandi: false,
      };

      await setDoc(doc(db, "users", uid), {
        ...profileData,
        createdAt: serverTimestamp(),
      });

      // Doğrulama e-postasında %DISPLAY_NAME% dolu görünsün diye Auth
      // tarafındaki görünen ad da yazılır; başarısız olursa kayıt sürer.
      try {
        await updateAuthDisplayName(res.user, { displayName: `${ad} ${soyad}`.trim() });
      } catch (nameErr) {
        console.log("Görünen ad yazılamadı:", nameErr);
      }

      // Doğrulama e-postası gönderilemezse kayıt yine de tamamlanır;
      // kullanıcı doğrulama ekranından tekrar gönderebilir.
      try {
        await sendEmailVerification(res.user);
      } catch (mailErr) {
        console.log("Doğrulama e-postası gönderilemedi:", mailErr);
      }

      set({ user: res.user, profile: profileData, loading: false });
    } catch (err) {
      set({ error: getErrorMessage(err, "İşlem başarısız."), loading: false });
      throw err;
    }
  },

  // Çıkış yapma fonksiyonu
  logout: async () => {
    set({ loading: true, error: null });
    try {
      await signOut(auth);
      set({ user: null, profile: null, loading: false });
    } catch (err) {
      set({ error: getErrorMessage(err, "İşlem başarısız."), loading: false });
      throw err;
    }
  },

  // Şifre sıfırlama fonksiyonu
  resetPassword: async (email: string) => {
    set({ loading: true, error: null });
    try {
      await sendPasswordResetEmail(auth, email.trim());
      set({ loading: false });
    } catch (err) {
      set({ error: getErrorMessage(err, "İşlem başarısız."), loading: false });
      throw err;
    }
  },

  // Doğrulama e-postasını yeniden gönder
  resendVerificationEmail: async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error("Oturum bulunamadı.");
    }
    await sendEmailVerification(currentUser);
  },

  // Kullanıcı e-postadaki bağlantıya tıkladıktan sonra durumu tazele.
  // Doğrulandıysa profil alanı true yapılır ve uygulama kapısı açılır.
  refreshEmailVerification: async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) return false;

    await currentUser.reload();
    const refreshedUser = auth.currentUser;
    if (!refreshedUser?.emailVerified) return false;

    await updateDoc(doc(db, "users", refreshedUser.uid), { email_dogrulandi: true });

    const currentProfile = get().profile;
    set({
      user: refreshedUser,
      profile: currentProfile ? { ...currentProfile, email_dogrulandi: true } : currentProfile,
    });
    return true;
  },

  // Profil alanlarını Firestore ve Auth tarafında tek akışta güncelle
  updateProfile: async (data: UserProfileUpdate) => {
    const currentProfile = get().profile;
    if (!currentProfile) {
      throw new Error("Profil bilgileri yüklenemedi.");
    }

    const nextEmail = data.email?.trim();
    const emailChanged = !!nextEmail && nextEmail !== currentProfile.email;

    if (emailChanged && auth.currentUser) {
      // Giriş adresi Auth tarafında da güncellenmezse sonraki giriş başarısız olur.
      await updateEmail(auth.currentUser, nextEmail);
    }

    await userService.updateUserProfile(currentProfile.uid, {
      ...data,
      ...(nextEmail ? { email: nextEmail } : {}),
    });

    set({
      profile: {
        ...currentProfile,
        ...data,
        ...(nextEmail ? { email: nextEmail } : {}),
      },
      error: null,
    });
  },

  // Giriş yapmış kullanıcının şifresini değiştirir. Firebase yakın zamanda
  // giriş yapılmış olmayı istediği için önce mevcut şifreyle yeniden kimlik
  // doğrulama yapılır; hatalar ekrana olduğu gibi iletilir.
  changePassword: async (currentPassword: string, newPassword: string) => {
    const currentUser = auth.currentUser;
    if (!currentUser?.email) {
      throw new Error("Oturum bulunamadı. Lütfen tekrar giriş yapın.");
    }

    if (!currentPassword) {
      throw new Error("Mevcut şifrenizi girin.");
    }

    if (newPassword.length < 6) {
      throw new Error("Yeni şifre en az 6 karakter olmalıdır.");
    }

    const credential = EmailAuthProvider.credential(currentUser.email, currentPassword);
    await reauthenticateWithCredential(currentUser, credential);
    await updateAuthPassword(currentUser, newPassword);
  },

  // Hesabı kalıcı olarak siler.
  // Firebase, hesap silme için yakın zamanda yapılmış bir giriş ister; bu yüzden
  // önce şifreyle yeniden kimlik doğrulama yapılır, sonra Firestore temizliği,
  // en son Auth kaydı silinir. Adımlardan biri başarısız olursa hata çağırana
  // iletilir ve oturum açık kalır (kullanıcı tekrar deneyebilir).
  deleteAccount: async (password: string) => {
    const currentUser = auth.currentUser;
    if (!currentUser?.email) {
      throw new Error("Oturum bulunamadı. Lütfen tekrar giriş yapın.");
    }

    if (!password) {
      throw new Error("Devam etmek için şifrenizi girin.");
    }

    // Sistem admini hesabı bu ekrandan silinmez; aksi hâlde platform
    // yöneticisiz kalabilir.
    if (get().profile?.is_admin) {
      throw new Error("Sistem yöneticisi hesabı bu ekrandan silinemez.");
    }

    await accountService.assertDeletable(currentUser.uid);

    const credential = EmailAuthProvider.credential(currentUser.email, password);
    await reauthenticateWithCredential(currentUser, credential);

    await accountService.deleteAccountData(
      currentUser.uid,
      currentUser.email,
      get().profile?.avatarUrl,
    );
    await deleteUser(currentUser);

    set({ user: null, profile: null, error: null, loading: false });
  },
}));
