import React, { useState } from "react";
import { Alert, Text, TextInput, TouchableOpacity, View } from "react-native";
import KeyboardAwareScrollView from "../components/KeyboardAwareScrollView";
import { AppIcon } from "../components/AppIcon";
import { Button } from "../components/Button";
import { getErrorCode, getErrorMessage } from "../lib/errors";
import { useAuthStore } from "../store/authStore";

interface ChangePasswordScreenProps {
  onBack: () => void;
}

interface PasswordFieldProps {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  visible: boolean;
  onToggleVisible: () => void;
}

const PasswordField = ({
  label,
  value,
  onChangeText,
  placeholder,
  visible,
  onToggleVisible,
}: PasswordFieldProps) => (
  <View className="mb-3">
    <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">{label}</Text>
    <View className="flex-row items-center bg-white dark:bg-slate-800 rounded-xl border border-slate-300 dark:border-slate-700 pr-3">
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#8496B4"
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
        textContentType="password"
        className="flex-1 text-slate-900 dark:text-white px-3.5 py-3 text-sm"
      />
      <TouchableOpacity
        onPress={onToggleVisible}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={visible ? "Şifreyi gizle" : "Şifreyi göster"}
        className="p-1"
      >
        <AppIcon name={visible ? "eye-off-outline" : "eye-outline"} size={18} tone="muted" />
      </TouchableOpacity>
    </View>
  </View>
);

export default function ChangePasswordScreen({ onBack }: ChangePasswordScreenProps) {
  const changePassword = useAuthStore((state) => state.changePassword);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!currentPassword) {
      Alert.alert("Eksik Bilgi", "Mevcut şifrenizi girmelisiniz.");
      return;
    }

    if (newPassword.length < 6) {
      Alert.alert("Hata", "Yeni şifre en az 6 karakter olmalıdır.");
      return;
    }

    if (newPassword !== confirmPassword) {
      Alert.alert("Hata", "Yeni şifreler birbiriyle eşleşmiyor.");
      return;
    }

    if (newPassword === currentPassword) {
      Alert.alert("Hata", "Yeni şifre mevcut şifrenizden farklı olmalıdır.");
      return;
    }

    setSaving(true);
    try {
      await changePassword(currentPassword, newPassword);
      Alert.alert("Başarılı", "Şifreniz güncellendi. Bir sonraki girişte yeni şifrenizi kullanın.");
      onBack();
    } catch (error) {
      const code = getErrorCode(error);
      const message =
        code === "auth/wrong-password" || code === "auth/invalid-credential"
          ? "Mevcut şifreniz hatalı. Lütfen kontrol edip tekrar deneyin."
          : code === "auth/weak-password"
            ? "Yeni şifre güvenli değil. Daha uzun bir şifre seçin."
            : code === "auth/too-many-requests"
              ? "Çok fazla deneme yapıldı. Lütfen bir süre sonra tekrar deneyin."
              : getErrorMessage(error, "Şifre değiştirilemedi.");
      Alert.alert("Şifre Değiştirilemedi", message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAwareScrollView
      className="flex-1 bg-slate-50 dark:bg-slate-900 px-4 pt-4"
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: 40 }}
      bottomOffset={24}
    >
      <View className="flex-row items-center justify-between mb-5">
        <Text className="text-slate-600 dark:text-slate-400 text-xs font-bold uppercase">
          Hesap Güvenliği
        </Text>
        <TouchableOpacity
          onPress={onBack}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Vazgeç"
          className="w-9 h-9 rounded-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 items-center justify-center"
        >
          <AppIcon name="close" size={18} tone="muted" />
        </TouchableOpacity>
      </View>

      <Text className="text-2xl font-bold text-slate-900 dark:text-white">Şifre Değiştir</Text>
      <Text className="text-slate-600 dark:text-slate-400 text-xs mt-1 mb-5">
        Güvenliğiniz için önce mevcut şifrenizi doğrulamanız gerekir.
      </Text>

      <View className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-300 dark:border-slate-700">
        <PasswordField
          label="Mevcut Şifre"
          value={currentPassword}
          onChangeText={setCurrentPassword}
          placeholder="Mevcut şifreniz"
          visible={showCurrent}
          onToggleVisible={() => setShowCurrent((previous) => !previous)}
        />
        <PasswordField
          label="Yeni Şifre"
          value={newPassword}
          onChangeText={setNewPassword}
          placeholder="En az 6 karakter"
          visible={showNew}
          onToggleVisible={() => setShowNew((previous) => !previous)}
        />
        <PasswordField
          label="Yeni Şifre (Tekrar)"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          placeholder="Yeni şifrenizi tekrar girin"
          visible={showConfirm}
          onToggleVisible={() => setShowConfirm((previous) => !previous)}
        />

        <View className="flex-row items-start mt-1 mb-4">
          <AppIcon name="shield-checkmark-outline" size={14} tone="muted" />
          <Text className="text-slate-600 dark:text-slate-500 text-[11px] ml-1.5 flex-1 leading-4">
            En az 6 karakter kullanın. Tahmin edilmesi zor bir şifre hesabınızı korur.
          </Text>
        </View>

        <Button title="Şifreyi Güncelle" onPress={handleSave} loading={saving} />
      </View>
    </KeyboardAwareScrollView>
  );
}
