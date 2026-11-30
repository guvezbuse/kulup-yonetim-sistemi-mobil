import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { auth } from "../lib/firebase";
import { storageError, uploadBase64ToStorage } from "../lib/storageUpload";

const AVATAR_WIDTH = 512;
const AVATAR_QUALITY = 0.65;
const UPLOAD_TIMEOUT_MS = 45_000;

const renderAvatar = async (uri: string) => {
  const context = ImageManipulator.manipulate(uri, { maxWidth: AVATAR_WIDTH });
  context.resize({ width: AVATAR_WIDTH, height: null });
  const image = await context.renderAsync();

  return image.saveAsync({
    base64: true,
    compress: AVATAR_QUALITY,
    format: SaveFormat.JPEG,
  });
};

// Firebase JS SDK'nın uploadBytes/uploadString yolu React Native'de çalışmadığı
// için dosya Storage REST API'sine doğrudan gönderilir (lib/storageUpload).
const uploadAvatarRequest = async (uid: string, uri: string): Promise<string> => {
  if (!auth.currentUser) {
    throw storageError("auth/oturum-yok", "Oturum bulunamadı. Lütfen tekrar giriş yapın.");
  }

  const image = await renderAvatar(uri);
  if (!image.base64) {
    throw storageError("storage/gorsel-islenemedi", "Profil fotoğrafı işlenemedi.");
  }

  return uploadBase64ToStorage({
    base64: image.base64,
    filePath: `avatars/${uid}/profil-${Date.now()}.jpg`,
    contentType: "image/jpeg",
    timeoutMs: UPLOAD_TIMEOUT_MS,
    fallbackMessage: "Profil fotoğrafı yüklenemedi.",
  });
};

// Profil fotoğrafı Firebase Storage'a yüklenir. Firestore'da yalnızca
// indirme URL'si saklanır; görsel verisinin kendisi veritabanına yazılmaz.
export const avatarService = {
  uploadAvatar: async (uid: string, uri: string): Promise<string> => {
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(
        () =>
          reject(
            storageError(
              "storage/retry-limit-exceeded",
              "Yükleme zaman aşımına uğradı. Lütfen tekrar deneyin.",
            ),
          ),
        UPLOAD_TIMEOUT_MS + 5_000,
      );
    });

    try {
      return await Promise.race([uploadAvatarRequest(uid, uri), timeoutPromise]);
    } finally {
      if (timeoutHandle) clearTimeout(timeoutHandle);
    }
  },
};
