import React, { useState } from "react";
import { View, Text, Modal, Alert, TouchableOpacity, KeyboardAvoidingView } from "react-native";
import { Input } from "../../components/Input";
import { AppIcon } from "../../components/AppIcon";
import { Button } from "../../components/Button";
import KeyboardAwareScrollView from "../../components/KeyboardAwareScrollView";
import AnnouncementAttachmentPicker from "../../components/AnnouncementAttachmentPicker";
import DateRangePickerModal from "../../components/DateRangePickerModal";
import { announcementService, endOfDayIso } from "../../services/announcementService";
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
  const [bitisTarihi, setBitisTarihi] = useState<number | null>(null);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const attachments = useAnnouncementAttachments();

  const bitisEtiketi = bitisTarihi
    ? new Date(bitisTarihi).toLocaleDateString("tr-TR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : "Süresiz (bitiş tarihi yok)";

  // Vazgeç / geri tuşu: form ve seçilen ekler atılır.
  const handleClose = () => {
    setBaslik("");
    setIcerik("");
    setBitisTarihi(null);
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
        bitisTarihi ? endOfDayIso(bitisTarihi) : null,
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
    <Modal visible={visible} animationType="slide" transparent={true} onRequestClose={handleClose}>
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
              {clubName} - Yeni Duyuru
            </Text>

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

            <View className="mb-4">
              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-2">
                Yayın Bitiş Tarihi (opsiyonel)
              </Text>
              <View className="flex-row items-center gap-2">
                <TouchableOpacity
                  onPress={() => setDatePickerOpen(true)}
                  activeOpacity={0.8}
                  className="flex-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5 flex-row items-center justify-between"
                >
                  <Text
                    className={`text-xs ${
                      bitisTarihi
                        ? "text-slate-900 dark:text-white font-semibold"
                        : "text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    {bitisEtiketi}
                  </Text>
                  <AppIcon name="calendar-outline" size={16} tone="muted" />
                </TouchableOpacity>

                {bitisTarihi != null && (
                  <TouchableOpacity
                    onPress={() => setBitisTarihi(null)}
                    activeOpacity={0.8}
                    className="px-3 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  >
                    <Text className="text-rose-600 dark:text-rose-400 text-[11px] font-bold">
                      Temizle
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
              <Text className="text-slate-600 dark:text-slate-500 text-[10px] mt-1.5">
                Boş bırakılırsa duyuru süresiz yayında kalır.
              </Text>
            </View>

            <View className="flex-row justify-end gap-3 mt-4">
              <Button title="İptal" variant="secondary" onPress={handleClose} className="flex-1" />
              <Button title="Yayınla" onPress={handleCreate} loading={loading} className="flex-1" />
            </View>
          </KeyboardAwareScrollView>
        </View>

        <DateRangePickerModal
          visible={datePickerOpen}
          mode="single"
          initialStart={bitisTarihi}
          initialEnd={bitisTarihi}
          onClose={() => setDatePickerOpen(false)}
          onApply={(start) => {
            setBitisTarihi(start);
            setDatePickerOpen(false);
          }}
          onClear={() => setBitisTarihi(null)}
        />
      </KeyboardAvoidingView>
    </Modal>
  );
}
