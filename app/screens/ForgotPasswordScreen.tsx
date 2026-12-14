import React, { useState } from "react";
import { View, Text, Alert, KeyboardAvoidingView } from "react-native";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { Card } from "../components/Card";
import KeyboardAwareScrollView from "../components/KeyboardAwareScrollView";
import { useAuthStore } from "../store/authStore";
import { getErrorCode, getErrorMessage } from "../lib/errors";

export interface ForgotPasswordScreenProps {
  onNavigateToLogin: () => void;
}

export const ForgotPasswordScreen: React.FC<ForgotPasswordScreenProps> = ({
  onNavigateToLogin,
}) => {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const resetPassword = useAuthStore((state) => state.resetPassword);

  const handleBackToLogin = () => {
    onNavigateToLogin();
  };

  const handleResetPassword = async () => {
    if (!email.trim()) {
      Alert.alert("Uyarı", "Lütfen e-posta adresinizi girin.");
      return;
    }

    setLoading(true);
    try {
      // Gerçek Firebase şifre sıfırlama çağrısı
      await resetPassword(email.trim());
      Alert.alert(
        "E-posta Gönderildi",
        "Şifre sıfırlama bağlantısı e-posta adresinize gönderildi. Lütfen gelen kutunuzu (ve spam klasörünü) kontrol edin.",
        [{ text: "Tamam", onPress: handleBackToLogin }],
      );
    } catch (error) {
      const code = getErrorCode(error);
      let msg = "İşlem sırasında bir hata oluştu.";
      if (code === "auth/user-not-found") {
        msg = "Bu e-posta adresine ait bir hesap bulunamadı.";
      } else if (code === "auth/invalid-email") {
        msg = "Geçersiz e-posta adresi girdiniz.";
      } else {
        msg = getErrorMessage(error, msg);
      }
      Alert.alert("Hata", msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior="padding"
      className="flex-1 bg-slate-50 dark:bg-slate-900 justify-center px-4"
    >
      <KeyboardAwareScrollView
        contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        <Card className="p-6 bg-white/90 dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700">
          <Text className="text-slate-900 dark:text-white text-2xl font-bold text-center mb-1">
            Şifremi Unuttum
          </Text>
          <Text className="text-slate-600 dark:text-slate-400 text-sm text-center mb-6">
            Kayıtlı e-posta adresinize sıfırlama bağlantısı göndereceğiz.
          </Text>

          <View className="gap-4">
            <Input
              label="E-posta"
              placeholder="ornek@universite.edu.tr"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
            />

            <Button
              title={loading ? "Gönderiliyor..." : "Sıfırlama Bağlantısı Gönder"}
              variant="primary"
              onPress={handleResetPassword}
              disabled={loading}
              className="mt-2"
            />
          </View>
        </Card>
      </KeyboardAwareScrollView>
    </KeyboardAvoidingView>
  );
};
