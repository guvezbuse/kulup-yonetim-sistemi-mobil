import { useCallback, useEffect, useState } from "react";
import { Alert } from "react-native";
import {
  AnnouncementAttachment,
  AnnouncementItem,
  announcementService,
} from "../services/announcementService";
import {
  formatFileSize,
  LocalAttachment,
  MAX_ATTACHMENT_BYTES,
  pickAnnouncementImage,
  pickAnnouncementPdf,
} from "../lib/announcementFiles";
import { getErrorMessage } from "../lib/errors";

const validateAttachmentSize = (file: LocalAttachment): boolean => {
  if (file.size && file.size > MAX_ATTACHMENT_BYTES) {
    Alert.alert(
      "Dosya çok büyük",
      `Seçilen dosya ${formatFileSize(file.size)}. Duyuru ekleri en fazla 10 MB olabilir.`,
    );
    return false;
  }
  return true;
};

// Duyuru oluşturma ve düzenleme ekranlarında görsel/PDF eklerini yönetir.
// Yeni seçilen dosyalar kayıt sırasında Storage'a yüklenir; mevcut ekler korunur.
export const useAnnouncementAttachments = (announcement?: AnnouncementItem | null) => {
  const announcementId = announcement?.id ?? null;
  const existingImageUrl = announcement?.gorselUrl ?? null;
  const existingPdfUrl = announcement?.dosyaUrl ?? null;
  const existingPdfName = announcement?.dosya_ad ?? null;

  const [image, setImage] = useState<LocalAttachment | null>(null);
  const [pdf, setPdf] = useState<LocalAttachment | null>(null);
  const [imageRemoved, setImageRemoved] = useState(false);
  const [pdfRemoved, setPdfRemoved] = useState(false);

  useEffect(() => {
    setImage(null);
    setPdf(null);
    setImageRemoved(false);
    setPdfRemoved(false);
  }, [announcementId]);

  const reset = useCallback(() => {
    setImage(null);
    setPdf(null);
    setImageRemoved(false);
    setPdfRemoved(false);
  }, []);

  const pickImage = useCallback(async () => {
    try {
      const file = await pickAnnouncementImage();
      if (!file || !validateAttachmentSize(file)) return;
      setImage(file);
      setImageRemoved(false);
    } catch (error) {
      Alert.alert("Görsel seçilemedi", getErrorMessage(error, "Galeri açılamadı."));
    }
  }, []);

  const pickPdf = useCallback(async () => {
    try {
      const file = await pickAnnouncementPdf();
      if (!file || !validateAttachmentSize(file)) return;
      setPdf(file);
      setPdfRemoved(false);
    } catch (error) {
      Alert.alert("PDF seçilemedi", getErrorMessage(error, "Dosya seçici açılamadı."));
    }
  }, []);

  const removeImage = useCallback(() => {
    setImage(null);
    setImageRemoved(true);
  }, []);

  const removePdf = useCallback(() => {
    setPdf(null);
    setPdfRemoved(true);
  }, []);

  const imagePreviewUri = image?.uri ?? (imageRemoved ? null : existingImageUrl);
  const pdfPreviewName = pdf?.name ?? (pdfRemoved ? null : existingPdfName);
  const pdfPreviewSize = pdf?.size;

  const buildAttachment = useCallback(async (): Promise<AnnouncementAttachment> => {
    let gorselUrl = imageRemoved ? null : existingImageUrl;
    let dosyaUrl = pdfRemoved ? null : existingPdfUrl;
    let dosyaAd = pdfRemoved ? null : existingPdfName;

    if (image) {
      gorselUrl = await announcementService.uploadAnnouncementFile(image);
    }

    if (pdf) {
      dosyaUrl = await announcementService.uploadAnnouncementFile(pdf);
      dosyaAd = pdf.name;
    }

    return {
      gorselUrl,
      dosyaUrl,
      dosya_ad: dosyaAd,
      dosya_tipi: dosyaUrl ? "pdf" : null,
    };
  }, [image, pdf, imageRemoved, pdfRemoved, existingImageUrl, existingPdfUrl, existingPdfName]);

  return {
    imagePreviewUri,
    pdfPreviewName,
    pdfPreviewSize,
    pickImage,
    pickPdf,
    removeImage,
    removePdf,
    buildAttachment,
    reset,
  };
};
