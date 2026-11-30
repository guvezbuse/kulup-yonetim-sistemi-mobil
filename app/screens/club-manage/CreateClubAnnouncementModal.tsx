import React, { useState } from "react";
import { View, Text, Modal, Alert, ScrollView } from "react-native";
import { Input } from "../../components/Input";
import { Button } from "../../components/Button";
import AnnouncementAttachmentPicker from "../../components/AnnouncementAttachmentPicker";
import { announcementService } from "../../services/announcementService";
import { useAnnouncementAttachments } from "../../hooks/useAnnouncementAttachments";
import { useAuthStore } from "../../store/authStore";
import { getErrorMessage } from "../../lib/errors";

interface CreateClubAnnouncementModalProps {
  visible: boolean;
  clubId: string;
  clubName: string;
  onClose: () => void;
  onSuccess?: () => void;
}

export default function CreateClubAnnouncementModal({
  visible,
  clubId,
  clubName,
  onClose,
  onSuccess,
}: CreateClubAnnouncementModalProps) {
  const profile = useAuthStore((state) => state.profile);
  const user = useAuthStore((state) => state.user);

  const [baslik, setBaslik] = useState("");
  const [icerik, setIcerik] = useState("");
  const [loading, setLoading] = useState(false);
  const attachments = useAnnouncementAttachments();

  // Vazgeç / geri tuşu: form ve seçilen ekler atılır.
  const handleClose = () => {
    setBaslik("");
    setIcerik("");
    attachments.reset();
    onClose();
  };

  const handleCreate = async () => {
    if (!baslik.trim() || !icerik.trim()) {
      Alert.alert("Hata", "Lütfen başlık ve içerik alanlarını doldurun.");
      return;
    }

    setLoading(true);
    try {
      const managerName = profile?.ad
        ? `${profile.ad} ${profile.soyad || ""}`.trim()
        : user?.email || "Kulüp Yöneticisi";

      const ek = await attachments.buildAttachment();

      await announcementService.createClubAnnouncement(
        clubId,
        clubName,
        baslik.trim(),
        icerik.trim(),
        user?.uid || "manager",
        managerName,
        ek,
      );

      Alert.alert("Başarılı", "Kulüp duyurusu yayınlandı.");
      handleClose();
      if (onSuccess) onSuccess();
    } catch (err) {
      Alert.alert("Hata", getErrorMessage(err, "Duyuru oluşturulamadı."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={handleClose}
    >
      <View className="flex-1 justify-center items-center bg-slate-950/80 px-4">
        <View
          className="bg-slate-900 border border-slate-800 w-full rounded-2xl p-5 shadow-xl"
          style={{ maxHeight: "92%" }}
        >
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Text className="text-xl font-bold text-white mb-4">{clubName} - Yeni Duyuru</Text>

            <Input
              label="Duyuru Başlığı"
              placeholder="Örn: Toplantı Hk."
              value={baslik}
              onChangeText={setBaslik}
            />

            <Input
              label="Duyuru İçeriği"
              placeholder="Duyuru detaylarını yazın..."
              value={icerik}
              onChangeText={setIcerik}
              multiline
            />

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
              <Button title="İptal" onPress={handleClose} className="bg-slate-700 flex-1" />
              <Button
                title="Yayınla"
                onPress={handleCreate}
                loading={loading}
                className="bg-indigo-600 flex-1"
              />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
