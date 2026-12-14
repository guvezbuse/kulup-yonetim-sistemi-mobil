import React, { useState } from "react";
import { Alert, Modal, Text, View, KeyboardAvoidingView } from "react-native";
import { Input } from "./Input";
import { Button } from "./Button";
import FormScrollView from "./KeyboardAwareScrollView";
import { getErrorCode, getErrorMessage } from "../lib/errors";
import { useAuthStore } from "../store/authStore";

interface DeleteAccountModalProps {
  visible: boolean;
  onClose: () => void;
}

// Geri alınamayan işlem olduğu için modal; önce nelerin silineceğini yazar,
// ardından Firebase'in istediği yeniden kimlik doğrulaması için şifre ister.
export default function DeleteAccountModal({ visible, onClose }: DeleteAccountModalProps) {
  const deleteAccount = useAuthStore((state) => state.deleteAccount);

  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleClose = () => {
    if (loading) return;
    setPassword("");
    onClose();
  };

  const handleDelete = async () => {
    if (!password.trim()) return;

    setLoading(true);
    try {
      await deleteAccount(password);
      setPassword("");
      onClose();
      Alert.alert("Hesabınız silindi", "Hesabınıza ait kişisel veriler kaldırıldı.");
    } catch (error) {
      const code = getErrorCode(error);
      const message =
        code === "auth/wrong-password" || code === "auth/invalid-credential"
          ? "Şifre hatalı. Hesabınızı silmek için mevcut şifrenizi girin."
          : code === "auth/too-many-requests"
            ? "Çok fazla başarısız deneme yapıldı. Lütfen bir süre sonra tekrar deneyin."
            : getErrorMessage(error, "Hesap silinemedi.");
      Alert.alert("Hesap Silinemedi", message);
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
        <View className="bg-slate-50 dark:bg-slate-900 border border-slate-900/10 dark:border-white/10 w-full rounded-2xl p-5 shadow-xl">
          <FormScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 4 }}
            bottomOffset={24}
          >
            <Text className="text-xl font-bold text-slate-900 dark:text-white">Hesabımı Sil</Text>

            <View className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-3 mt-3">
              <Text className="text-rose-700 dark:text-rose-300 text-xs font-bold mb-1">
                Bu işlem geri alınamaz
              </Text>
              <Text className="text-slate-700 dark:text-slate-300 text-[11px] leading-4">
                Profil bilgileriniz, kulüp üyelikleriniz, katılım talepleriniz, size gönderilmiş
                davetler, etkinlik katılımlarınız, bildirimleriniz ve profil fotoğrafınız kalıcı
                olarak silinir. Aynı e-posta adresiyle yeni bir hesap açabilirsiniz, ancak eski
                kayıtlarınıza erişemezsiniz.
              </Text>
            </View>

            <Text className="text-slate-600 dark:text-slate-400 text-[11px] leading-4 mt-3">
              Yoklama, devamsızlık ve yaptırım kayıtları kulüp arşivinin parçası olduğu için
              silinmez; bu kayıtlar yönetici tarafından görüntülenmeye devam eder.
            </Text>

            <Text className="text-amber-300/90 text-[11px] leading-4 mt-2">
              Bir kulübün yöneticisiyseniz hesabınızı silmeden önce yöneticiliği başka bir üyeye
              devretmeniz gerekir.
            </Text>

            <View className="mt-4">
              <Input
                label="Şifreniz"
                placeholder="Mevcut şifreniz"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                editable={!loading}
              />
            </View>

            <View className="flex-row justify-end gap-3">
              <Button
                title="Vazgeç"
                variant="secondary"
                onPress={handleClose}
                disabled={loading}
                className="flex-1"
              />
              <Button
                title="Hesabımı Sil"
                variant="danger"
                onPress={handleDelete}
                loading={loading}
                disabled={!password.trim()}
                className="flex-1"
              />
            </View>
          </FormScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
