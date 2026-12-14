import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AppState, Text, View } from "react-native";
import { Button } from "../components/Button";
import { AppIcon } from "../components/AppIcon";
import { getErrorMessage } from "../lib/errors";
import { useAuthStore } from "../store/authStore";

// Yeni kayıtlarda e-posta doğrulaması tamamlanana kadar uygulamanın
// geri kalanı açılmaz. Eski hesaplarda `email_dogrulandi` alanı hiç
// yazılmadığı için bu ekran onlara hiç gösterilmez.
export default function EmailVerificationScreen() {
  const user = useAuthStore((state) => state.user);
  const profile = useAuthStore((state) => state.profile);
  const resendVerificationEmail = useAuthStore((state) => state.resendVerificationEmail);
  const refreshEmailVerification = useAuthStore((state) => state.refreshEmailVerification);
  const logout = useAuthStore((state) => state.logout);

  const [checking, setChecking] = useState(false);
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const cooldownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const email = profile?.email || user?.email || "";

  const checkVerification = useCallback(
    async (silent = false) => {
      if (checking) return;
      setChecking(true);
      try {
        const verified = await refreshEmailVerification();
        if (!verified && !silent) {
          Alert.alert(
            "Henüz doğrulanmadı",
            "E-postadaki bağlantıya tıkladıktan sonra tekrar deneyin. Bağlantı gelmediyse spam klasörünü kontrol edin.",
          );
        }
      } catch (error) {
        if (!silent) {
          Alert.alert("Hata", getErrorMessage(error, "Doğrulama durumu kontrol edilemedi."));
        }
      } finally {
        setChecking(false);
      }
    },
    [checking, refreshEmailVerification],
  );

  // Uygulama öne geldiğinde sessizce kontrol et: kullanıcı bağlantıya
  // tarayıcıda tıklayıp uygulamaya döndüğünde ekstra butona gerek kalmasın.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void checkVerification(true);
      }
    });
    return () => subscription.remove();
  }, [checkVerification]);

  useEffect(() => {
    return () => {
      if (cooldownRef.current) clearInterval(cooldownRef.current);
    };
  }, []);

  const startCooldown = () => {
    setCooldown(60);
    if (cooldownRef.current) clearInterval(cooldownRef.current);
    cooldownRef.current = setInterval(() => {
      setCooldown((value) => {
        if (value <= 1) {
          if (cooldownRef.current) clearInterval(cooldownRef.current);
          return 0;
        }
        return value - 1;
      });
    }, 1000);
  };

  const handleResend = async () => {
    if (cooldown > 0 || sending) return;
    setSending(true);
    try {
      await resendVerificationEmail();
      startCooldown();
      Alert.alert(
        "E-posta gönderildi",
        `${email} adresine yeni bir doğrulama bağlantısı gönderildi.`,
      );
    } catch (error) {
      Alert.alert("Gönderilemedi", getErrorMessage(error, "Doğrulama e-postası gönderilemedi."));
    } finally {
      setSending(false);
    }
  };

  const handleLogout = () => {
    Alert.alert("Çıkış Yap", "Hesabınızdan çıkış yapmak istediğinize emin misiniz?", [
      { text: "Vazgeç", style: "cancel" },
      {
        text: "Çıkış Yap",
        style: "destructive",
        onPress: () => {
          void logout();
        },
      },
    ]);
  };

  return (
    <View className="flex-1 bg-slate-50 dark:bg-slate-900 px-6 justify-center">
      <View className="items-center mb-6">
        <View className="mb-3">
          <AppIcon name="mail-outline" size={48} tone="default" />
        </View>
        <Text className="text-2xl font-bold text-slate-900 dark:text-white text-center">
          E-postanızı Doğrulayın
        </Text>
      </View>

      <View className="bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-2xl p-5">
        <Text className="text-slate-700 dark:text-slate-300 text-sm leading-6">
          Kaydınızı tamamlamak için{" "}
          <Text className="text-indigo-700 dark:text-indigo-300 font-semibold">{email}</Text>{" "}
          adresine bir doğrulama bağlantısı gönderdik. Bağlantıya tıkladıktan sonra bu ekrana dönün;
          hesabınız otomatik olarak etkinleşecektir.
        </Text>

        <Text className="text-slate-600 dark:text-slate-500 text-xs mt-3 leading-5">
          E-posta gelmediyse spam/gereksiz klasörünü kontrol edin. Bağlantının süresi dolduysa
          aşağıdan yenisini gönderebilirsiniz.
        </Text>

        <View className="mt-5">
          <Button
            title="E-postayı Doğruladım"
            onPress={() => void checkVerification(false)}
            loading={checking}
          />
        </View>

        <View className="mt-3">
          <Button
            title={
              cooldown > 0
                ? `Tekrar Gönder (${cooldown} sn)`
                : "Doğrulama E-postasını Tekrar Gönder"
            }
            variant="secondary"
            onPress={() => void handleResend()}
            loading={sending}
            disabled={cooldown > 0}
          />
        </View>
      </View>

      <View className="mt-6">
        <Button title="Farklı Hesapla Giriş Yap" variant="outline" onPress={handleLogout} />
      </View>
    </View>
  );
}
