import React, { useEffect, useState } from "react";
import { View, Text, Modal, Alert, TouchableOpacity, KeyboardAvoidingView } from "react-native";
import * as Clipboard from "expo-clipboard";
import { Input } from "../../components/Input";
import { AppIcon } from "../../components/AppIcon";
import { Button } from "../../components/Button";
import KeyboardAwareScrollView from "../../components/KeyboardAwareScrollView";
import { clubService } from "../../services/clubService";
import { invitationService } from "../../services/invitationService";
import { useAuthStore } from "../../store/authStore";
import { getErrorMessage } from "../../lib/errors";
import { CLUB_ROLE } from "../../types";

interface CreateClubModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

// Basit biçim kontrolü; asıl doğrulama davet servisinde yapılıyor.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function CreateClubModal({ visible, onClose, onSuccess }: CreateClubModalProps) {
  const user = useAuthStore((state) => state.user);

  const [clubName, setClubName] = useState("");
  const [clubDesc, setClubDesc] = useState("");
  const [clubImage, setClubImage] = useState("");
  const [managerEmail, setManagerEmail] = useState("");
  const [creating, setCreating] = useState(false);

  // İlk yönetici kayıtlı değilse davet linki üretilir; link modal içinde gösterilir.
  const [createdLink, setCreatedLink] = useState<string | null>(null);
  const [createdClubName, setCreatedClubName] = useState("");

  // Modal her açıldığında önceki oturumdan kalan link temizlenir.
  useEffect(() => {
    if (visible) {
      setCreatedLink(null);
      setCreatedClubName("");
    }
  }, [visible]);

  const resetForm = () => {
    setClubName("");
    setClubDesc("");
    setClubImage("");
    setManagerEmail("");
  };

  const handleCreateClub = async () => {
    const name = clubName.trim();
    const email = managerEmail.trim().toLowerCase();

    if (!name) {
      Alert.alert("Hata", "Lütfen bir kulüp adı girin.");
      return;
    }

    if (!EMAIL_PATTERN.test(email)) {
      Alert.alert("Hata", "İlk yönetici için geçerli bir e-posta adresi girin.");
      return;
    }

    // Kendi e-postası ile yönetici atanamaz: kural, kullanıcının kendi
    // üyeliğini doğrudan "yönetici/aktif" olarak yazmasını engelliyor.
    if (user?.email && email === user.email.trim().toLowerCase()) {
      Alert.alert(
        "Hata",
        "Kendi e-posta adresinizi ilk yönetici olarak atayamazsınız. Kulübü devredeceğiniz farklı bir kullanıcı girin.",
      );
      return;
    }

    setCreating(true);
    let clubId: string | null = null;

    try {
      clubId = await clubService.createClub(
        name,
        clubDesc.trim(),
        user?.uid || "",
        clubImage.trim(),
      );
      const result = await invitationService.inviteUserToClub(clubId, email, CLUB_ROLE.MANAGER);

      resetForm();
      onSuccess();

      // Kayıtlı olmayan e-posta: 72 saatlik davet linki gösterilir.
      if (result.type === "invitation_created" && result.inviteLink) {
        setCreatedClubName(name);
        setCreatedLink(result.inviteLink);
        return;
      }

      Alert.alert("Başarılı", `"${name}" kulübü oluşturuldu ve ${email} yönetici olarak atandı.`);
      onClose();
    } catch (err) {
      // Kulüp açıldı ama yönetici atanamadıysa kulüp yöneticisiz kalmasın:
      // oluşturulan kayıt geri alınır, böylece yarım bir kulüp oluşmaz.
      if (clubId) {
        try {
          await clubService.deleteClub(clubId);
        } catch (rollbackErr) {
          console.log("Kulüp geri alınamadı:", rollbackErr);
        }
        Alert.alert(
          "Kulüp Oluşturulamadı",
          `İlk yönetici atanamadığı için işlem geri alındı.\n\n${getErrorMessage(err, "")}`,
        );
      } else {
        Alert.alert("Hata", getErrorMessage(err, "Kulüp oluşturulamadı."));
      }
    } finally {
      setCreating(false);
    }
  };

  const handleCopyLink = async () => {
    if (!createdLink) return;
    await Clipboard.setStringAsync(createdLink);
    Alert.alert("Kopyalandı! 📋", "Davet bağlantısı panoya kopyalandı.");
  };

  const handleClose = () => {
    setCreatedLink(null);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent={true}>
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
              Yeni Kulüp Oluştur
            </Text>

            {createdLink ? (
              <View>
                <Text className="text-slate-800 dark:text-slate-200 text-sm font-semibold mb-1">
                  “{createdClubName}” kulübü oluşturuldu.
                </Text>
                <Text className="text-slate-600 dark:text-slate-400 text-xs mb-3">
                  E-posta sistemde kayıtlı olmadığı için ilk yönetici henüz atanmadı. Aşağıdaki
                  bağlantıyı ilettiğinizde kayıt sırasında yönetici olarak eklenecek.
                </Text>

                <View className="bg-amber-950/40 border border-amber-500/50 rounded-xl p-3">
                  <View className="flex-row items-center mb-2">
                    <AppIcon name="link-outline" size={14} tone="warning" />
                    <Text className="text-amber-600 dark:text-amber-400 font-bold text-xs ml-1.5">
                      İlk Yönetici Davet Linki (72 Saat Geçerli)
                    </Text>
                  </View>
                  <View className="bg-slate-100/90 dark:bg-slate-900/90 p-2.5 rounded-lg border border-slate-300 dark:border-slate-700">
                    <Text className="text-slate-700 dark:text-slate-300 text-[11px] font-mono">
                      {createdLink}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={handleCopyLink}
                    className="bg-amber-600/80 py-2.5 rounded-lg items-center flex-row justify-center mt-2.5"
                  >
                    <AppIcon name="clipboard-outline" size={14} tone="inverse" />
                    <Text className="text-white text-xs font-bold ml-1.5">
                      Bağlantıyı Panoya Kopyala
                    </Text>
                  </TouchableOpacity>
                </View>

                <Button title="Kapat" variant="secondary" onPress={handleClose} className="mt-4" />
              </View>
            ) : (
              <View>
                <Input
                  label="Kulüp Adı"
                  placeholder="Örn: Yazılım ve Teknoloji Kulübü"
                  value={clubName}
                  onChangeText={setClubName}
                />

                <Input
                  label="Açıklama"
                  placeholder="Kulübün amacını ve faaliyetlerini kısaca anlatın..."
                  value={clubDesc}
                  onChangeText={setClubDesc}
                  multiline
                />

                <Input
                  label="Kapak Görseli URL (İsteğe bağlı)"
                  placeholder="https://..."
                  value={clubImage}
                  onChangeText={setClubImage}
                />

                <Input
                  label="İlk Yönetici E-postası"
                  placeholder="yonetici@universite.edu.tr"
                  value={managerEmail}
                  onChangeText={setManagerEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <Text className="text-slate-600 dark:text-slate-500 text-[11px] -mt-2 mb-3">
                  Kulüp oluşturulduğunda bu kişi yönetici olarak atanır. E-posta kayıtlı değilse 72
                  saatlik davet bağlantısı oluşturulur.
                </Text>

                <View className="flex-row justify-end gap-3 mt-1">
                  <Button title="İptal" variant="secondary" onPress={onClose} className="flex-1" />
                  <Button
                    title="Oluştur"
                    onPress={handleCreateClub}
                    loading={creating}
                    className="flex-1"
                  />
                </View>
              </View>
            )}
          </KeyboardAwareScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
