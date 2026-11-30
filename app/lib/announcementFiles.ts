import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";

// Duyuru eklerinde üst sınır: mobil veri ve depolama maliyetini dengede tutar.
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export interface LocalAttachment {
  uri: string;
  name: string;
  mimeType: string;
  kind: "image" | "pdf";
  size?: number;
  // Dosya içeriği seçim anında okunur. Expo Go / Android önbellek dosyasını
  // sonradan sildiğinde yükleme sırasında "isn't readable" hatası oluşmaz.
  base64?: string;
}

const ensureExtension = (name: string, fallbackExtension: string): string =>
  /\.[a-z0-9]+$/i.test(name) ? name : `${name}.${fallbackExtension}`;

// Base64 metninden yaklaşık dosya boyutu (padding hariç).
const estimateBase64Bytes = (base64: string): number =>
  Math.floor((base64.replace(/=+$/, "").length * 3) / 4);

const readAttachmentBase64 = async (uri: string): Promise<string> => {
  try {
    // Android'de seçilen belge content:// adresiyle gelir. Bu adres Expo Go'nun
    // scoped izin kontrolünün dışında kalan genel önbelleğe kopyalanabildiği için
    // içerik doğrudan (yeni File API'siyle) okunur.
    if (uri.startsWith("content://")) {
      return await new File(uri).base64();
    }

    return await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
  } catch {
    // Dosya seçildikten hemen sonra okunamıyorsa kullanıcıyı erkenden uyar.
    throw new Error("Dosya okunamadı. Lütfen dosyayı yeniden seçin.");
  }
};

export const pickAnnouncementImage = async (): Promise<LocalAttachment | null> => {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: false,
    quality: 0.8,
  });

  if (result.canceled || !result.assets?.length) return null;

  const asset = result.assets[0];
  const base64 =
    asset.fileSize && asset.fileSize > MAX_ATTACHMENT_BYTES
      ? undefined
      : await readAttachmentBase64(asset.uri);

  return {
    uri: asset.uri,
    name: ensureExtension(asset.fileName || `duyuru-gorsel-${Date.now()}.jpg`, "jpg"),
    mimeType: asset.mimeType || "image/jpeg",
    kind: "image",
    size: asset.fileSize ?? (base64 ? estimateBase64Bytes(base64) : undefined),
    base64,
  };
};

export const pickAnnouncementPdf = async (): Promise<LocalAttachment | null> => {
  const result = await DocumentPicker.getDocumentAsync({
    type: "application/pdf",
    // Android'de kopyalama Expo Go'nun okunamayan genel önbelleğine gider;
    // content:// adresini doğrudan okuyoruz. iOS'ta kopya scoped dizine alınır.
    copyToCacheDirectory: Platform.OS !== "android",
    multiple: false,
  });

  if (result.canceled || !result.assets?.length) return null;

  const asset = result.assets[0];
  const base64 =
    asset.size && asset.size > MAX_ATTACHMENT_BYTES
      ? undefined
      : await readAttachmentBase64(asset.uri);

  return {
    uri: asset.uri,
    name: ensureExtension(asset.name || `duyuru-${Date.now()}.pdf`, "pdf"),
    mimeType: asset.mimeType || "application/pdf",
    kind: "pdf",
    size: asset.size ?? (base64 ? estimateBase64Bytes(base64) : undefined),
    base64,
  };
};

export const formatFileSize = (bytes?: number): string => {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};
