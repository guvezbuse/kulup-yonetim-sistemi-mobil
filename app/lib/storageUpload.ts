import * as FileSystem from "expo-file-system/legacy";
import { auth, storage } from "./firebase";

const DEFAULT_TIMEOUT_MS = 60_000;

const BASE64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

type CodedError = Error & { code?: string };

export const storageError = (code: string, message: string): CodedError => {
  const error = new Error(message) as CodedError;
  error.code = code;
  return error;
};

// React Native'de `atob` her ortamda bulunmadığı için base64'ü kendimiz çözüyoruz.
export const base64ToBytes = (input: string): Uint8Array => {
  const clean = input.replace(/=+$/, "").replace(/[^A-Za-z0-9+/]/g, "");
  const bytes = new Uint8Array(Math.floor((clean.length * 6) / 8));

  let byteIndex = 0;
  let buffer = 0;
  let bitCount = 0;

  for (let i = 0; i < clean.length; i += 1) {
    const value = BASE64_CHARS.indexOf(clean[i]);
    if (value === -1) continue;

    buffer = ((buffer << 6) | value) & 0xffffff;
    bitCount += 6;

    if (bitCount >= 8) {
      bitCount -= 8;
      bytes[byteIndex] = (buffer >> bitCount) & 0xff;
      byteIndex += 1;
    }
  }

  return bytes.length === byteIndex ? bytes : bytes.slice(0, byteIndex);
};

const parseStorageError = (status: number, body: string, fallbackMessage: string): CodedError => {
  if (status === 401 || status === 403) {
    return storageError(
      "storage/unauthorized",
      "Firebase Storage yazma izni reddedildi. Storage kurallarının yayınlandığını kontrol edin.",
    );
  }

  if (status === 404) {
    return storageError(
      "storage/bucket-not-found",
      "Storage bucket bulunamadı. Firebase yapılandırmasını kontrol edin.",
    );
  }

  let apiMessage = "";
  try {
    apiMessage = (JSON.parse(body) as { error?: { message?: string } }).error?.message || "";
  } catch {
    // Gövde JSON değilse varsayılan mesaja düşeriz.
  }

  return storageError(
    "storage/unknown",
    apiMessage || `${fallbackMessage} (HTTP ${status}).`,
  );
};

export interface UploadBase64Options {
  base64: string;
  filePath: string;
  contentType: string;
  maxBytes?: number;
  timeoutMs?: number;
  fallbackMessage?: string;
}

// Firebase JS SDK'nın uploadBytes/uploadString yolu React Native'de multipart
// gövde için Blob üretmeye çalışır ve "Creating blobs from 'ArrayBuffer'..."
// hatası verir. Bu yüzden dosyayı Storage REST API'sine doğrudan gönderiyoruz.
export const uploadBase64ToStorage = async ({
  base64,
  filePath,
  contentType,
  maxBytes,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fallbackMessage = "Dosya yüklenemedi.",
}: UploadBase64Options): Promise<string> => {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw storageError("auth/oturum-yok", "Oturum bulunamadı. Lütfen tekrar giriş yapın.");
  }

  const bucket = storage.app.options.storageBucket;
  if (!bucket) {
    throw storageError("storage/bucket-yok", "Storage bucket tanımlı değil.");
  }

  const bytes = base64ToBytes(base64);
  if (bytes.length === 0) {
    throw storageError("storage/dosya-bos", "Dosya okunamadı veya boş görünüyor.");
  }

  if (maxBytes && bytes.length > maxBytes) {
    throw storageError(
      "storage/dosya-cok-buyuk",
      `Dosya boyutu sınırı aşıyor. En fazla ${Math.round(maxBytes / (1024 * 1024))} MB yükleyebilirsiniz.`,
    );
  }

  const idToken = await currentUser.getIdToken();

  const uploadUrl =
    `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o` +
    `?uploadType=media&name=${encodeURIComponent(filePath)}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(uploadUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${idToken}`,
        "Content-Type": contentType,
      },
      body: bytes.buffer as ArrayBuffer,
      signal: controller.signal,
    });
  } catch (error) {
    if ((error as { name?: string }).name === "AbortError") {
      throw storageError(
        "storage/retry-limit-exceeded",
        "Yükleme zaman aşımına uğradı. İnternet bağlantınızı kontrol edip tekrar deneyin.",
      );
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }

  const body = await response.text();

  if (!response.ok) {
    throw parseStorageError(response.status, body, fallbackMessage);
  }

  let downloadTokens = "";
  try {
    downloadTokens = (JSON.parse(body) as { downloadTokens?: string }).downloadTokens || "";
  } catch {
    // Token okunamazsa aşağıda hata fırlatılır.
  }

  if (!downloadTokens) {
    throw storageError("storage/token-yok", "Yüklenen dosyanın indirme adresi alınamadı.");
  }

  const token = downloadTokens.split(",")[0];

  return (
    `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o/` +
    `${encodeURIComponent(filePath)}?alt=media&token=${token}`
  );
};

export interface UploadFileOptions {
  uri: string;
  // Seçim anında okunmuş içerik. Verilirse dosya tekrar okunmaz; Android'de
  // önbellek dosyası silinse bile yükleme çalışır.
  base64?: string;
  filePath: string;
  contentType: string;
  maxBytes?: number;
  timeoutMs?: number;
  fallbackMessage?: string;
}

// Cihazdaki dosyayı (görsel veya PDF) okuyup Storage'a yükler.
export const uploadFileToStorage = async ({
  uri,
  base64,
  ...options
}: UploadFileOptions): Promise<string> => {
  let data = base64;

  if (!data) {
    try {
      data = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
    } catch {
      throw storageError(
        "storage/dosya-okunamadi",
        "Dosya okunamadı. Lütfen dosyayı yeniden seçin.",
      );
    }
  }

  return uploadBase64ToStorage({ base64: data, ...options });
};
