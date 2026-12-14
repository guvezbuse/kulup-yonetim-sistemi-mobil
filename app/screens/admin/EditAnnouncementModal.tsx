import React, { useState, useEffect } from "react";
import { View, Text, Modal, Alert, KeyboardAvoidingView } from "react-native";
import { Input } from "../../components/Input";
import { Button } from "../../components/Button";
import KeyboardAwareScrollView from "../../components/KeyboardAwareScrollView";
import AnnouncementAttachmentPicker from "../../components/AnnouncementAttachmentPicker";
import { announcementService, AnnouncementItem } from "../../services/announcementService";
import { useAnnouncementAttachments } from "../../hooks/useAnnouncementAttachments";
import { getErrorMessage } from "../../lib/errors";

interface EditAnnouncementModalProps {
  visible: boolean;
  announcement: AnnouncementItem | null;
  onClose: () => void;
  onSuccess: () => void;
}

export default function EditAnnouncementModal({
  visible,
  announcement,
  onClose,
  onSuccess,
}: EditAnnouncementModalProps) {
  const [baslik, setBaslik] = useState("");
  const [icerik, setIcerik] = useState("");
  const [loading, setLoading] = useState(false);
  const attachments = useAnnouncementAttachments(announcement);

  useEffect(() => {
    if (announcement) {
      setBaslik(announcement.baslik);
      setIcerik(announcement.icerik);
    }
  }, [announcement]);

  const handleUpdate = async () => {
    if (!announcement) return;
    if (!baslik.trim() || !icerik.trim()) {
      Alert.alert("Hata", "Lütfen başlık ve içerik alanlarını doldurun.");
      return;
    }

    setLoading(true);
    try {
      const ek = await attachments.buildAttachment();

      await announcementService.updateAnnouncement(
        announcement.id,
        baslik.trim(),
        icerik.trim(),
        ek,
      );

      Alert.alert("Başarılı", "Duyuru güncellendi.");
      onSuccess();
      onClose();
    } catch (err) {
      Alert.alert("Hata", getErrorMessage(err, "Duyuru güncellenemedi."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent={true} onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior="padding"
        className="flex-1 justify-center items-center bg-slate-950/80 px-4"
      >
        <View
          className="bg-slate-50 dark:bg-slate-900 border border-slate-900/10 dark:border-white/10 w-full rounded-2xl p-5 shadow-xl"
          style={{ maxHeight: "92%" }}
        >
          <KeyboardAwareScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            bottomOffset={24}
          >
            <Text className="text-xl font-bold text-slate-900 dark:text-white mb-4">
              Duyuruyu Düzenle
            </Text>

            <Input label="Duyuru Başlığı" value={baslik} onChangeText={setBaslik} />

            <Input label="Duyuru İçeriği" value={icerik} onChangeText={setIcerik} multiline />

            <AnnouncementAttachmentPicker
              imageUri={attachments.imagePreviewUri}
              pdfName={attachments.pdfPreviewName}
              pdfSize={attachments.pdfPreviewSize}
              onPickImage={attachments.pickImage}
              onPickPdf={attachments.pickPdf}
              onRemoveImage={attachments.removeImage}
              onRemovePdf={attachments.removePdf}
              disabled={loading}
            />

            <View className="flex-row justify-end gap-3 mt-4">
              <Button title="İptal" variant="secondary" onPress={onClose} className="flex-1" />
              <Button title="Kaydet" onPress={handleUpdate} loading={loading} className="flex-1" />
            </View>
          </KeyboardAwareScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
