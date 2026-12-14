import React, { useState } from "react";
import { View, Text, TouchableOpacity, Alert, KeyboardAvoidingView } from "react-native";
import { Input } from "../components/Input";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { AppIcon } from "../components/AppIcon";
import KeyboardAwareScrollView from "../components/KeyboardAwareScrollView";
import { invitationService, InvitationItem } from "../services/invitationService";
import { getErrorMessage } from "../lib/errors";
import { auth } from "../lib/firebase";
import { useAuthStore } from "../store/authStore";
import * as Clipboard from "expo-clipboard";

interface InviteAcceptScreenProps {
  initialToken?: string;
  onSuccess: () => void;
  onCancel: () => void;
}

export function InviteAcceptScreen({
  initialToken = "",
  onSuccess,
  onCancel,
}: InviteAcceptScreenProps) {
  const [token, setToken] = useState(initialToken);
  const [verifiedInvite, setVerifiedInvite] = useState<InvitationItem | null>(null);
  const [checking, setChecking] = useState(false);

  // Kayıt formu state'leri
  const [name, setName] = useState("");
  const [surname, setSurname] = useState("");
  const [studentNo, setStudentNo] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Panodan yapıştırma
  const handlePasteFromClipboard = async () => {
    try {
      const clipboardContent = await Clipboard.getStringAsync();
      if (!clipboardContent) {
        Alert.alert("Bilgi", "Panoda herhangi bir metin bulunamadı.");
        return;
      }

      let parsed = clipboardContent.trim();
      if (parsed.includes("token=")) {
        parsed = parsed.split("token=")[1]?.split("&")[0] || parsed;
      } else if (parsed.includes("en=")) {
        parsed = parsed.split("en=")[1]?.split("&")[0] || parsed;
      }
      setToken(parsed.trim());
    } catch {
      Alert.alert("Hata", "Panodan veri okunamadı.");
    }
  };

  // 1. Kodu Ayıkla ve Doğrula
  const handleVerify = async () => {
    let cleanToken = token.trim();

    if (cleanToken.includes("token=")) {
      cleanToken = cleanToken.split("token=")[1]?.split("&")[0] || cleanToken;
    } else if (cleanToken.includes("en=")) {
      cleanToken = cleanToken.split("en=")[1]?.split("&")[0] || cleanToken;
    } else if (cleanToken.includes("/")) {
      cleanToken = cleanToken.split("/").pop() || cleanToken;
    }

    cleanToken = cleanToken.trim();

    if (!cleanToken) {
      Alert.alert("Hata", "Lütfen bir davet kodu veya bağlantısı girin.");
      return;
    }

    setChecking(true);
    try {
      const invite = await invitationService.verifyToken(cleanToken);
      setVerifiedInvite(invite);
      Alert.alert(
        "Davet Bulundu! 🎉",
        `Hoş geldiniz! ${invite.email} adresi için davet doğrulandı.`,
      );
    } catch (err) {
      Alert.alert("Geçersiz Davet", getErrorMessage(err, "Geçersiz davet kodu veya bağlantısı!"));
      setVerifiedInvite(null);
    } finally {
      setChecking(false);
    }
  };

  // 2. Hesabı Aç ve Kulübe Katıl
  const handleCompleteRegistration = async () => {
    if (!name.trim() || !surname.trim() || !password) {
      Alert.alert("Hata", "Lütfen ad, soyad ve şifre alanlarını doldurun.");
      return;
    }

    if (password.length < 6) {
      Alert.alert("Hata", "Şifre en az 6 karakter olmalıdır.");
      return;
    }

    if (password !== passwordConfirm) {
      Alert.alert("Hata", "Şifreler uyuşmuyor!");
      return;
    }

    if (!verifiedInvite) return;

    setSubmitting(true);
    try {
      await invitationService.acceptInvitation({
        invite: verifiedInvite,
        ad: name.trim(),
        soyad: surname.trim(),
        password,
        student_no: studentNo.trim(),
      });

      // Profil, kullanıcı belgesi yazıldıktan sonra tekrar okunur; aksi hâlde
      // oturum dinleyicisi doğrulama alanını görmeden eski profil ile kalabilir.
      const currentUid = auth.currentUser?.uid;
      if (currentUid) {
        await useAuthStore.getState().fetchProfile(currentUid);
      }

      Alert.alert(
        "Kayıt Tamamlandı 🚀",
        "Hesabınız oluşturuldu ve kulübe dahil edildiniz. E-posta adresinize gönderilen doğrulama bağlantısına tıkladıktan sonra uygulamayı kullanabilirsiniz.",
        [{ text: "Tamam", onPress: onSuccess }],
      );
    } catch (err) {
      Alert.alert("Kayıt Hatası", getErrorMessage(err, "İşlem sırasında bir hata oluştu."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior="padding" className="flex-1 bg-slate-50 dark:bg-slate-900">
      <KeyboardAwareScrollView
        className="flex-1 px-4 pt-8"
        contentContainerStyle={{ paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        <Text className="text-2xl font-bold text-slate-900 dark:text-white mb-1">
          Kulüp Daveti Kabulü
        </Text>
        <Text className="text-slate-600 dark:text-slate-400 text-xs mb-6">
          Size iletilen davet kodu veya bağlantısı ile doğrudan kulübe kayıt olun.
        </Text>

        {!verifiedInvite ? (
          <Card className="mb-6">
            <Input
              label="Davet Kodu veya Bağlantısı"
              placeholder="Kod veya kulupyonetim://join?token=..."
              value={token}
              onChangeText={setToken}
              autoCapitalize="none"
            />

            <TouchableOpacity
              onPress={handlePasteFromClipboard}
              activeOpacity={0.7}
              className="py-1.5 self-start mb-2"
            >
              <View className="flex-row items-center">
                <AppIcon name="clipboard-outline" size={14} tone="default" />
                <Text className="text-amber-600 dark:text-amber-400 text-xs font-semibold ml-1.5">
                  Panodan Yapıştır
                </Text>
              </View>
            </TouchableOpacity>

            <Button
              title="Daveti Sorgula & Doğrula"
              onPress={handleVerify}
              loading={checking}
              className="mt-2"
            />
          </Card>
        ) : (
          <Card className="mb-8 border border-emerald-500/40">
            <View className="bg-emerald-950/40 p-3 rounded-xl mb-4 border border-emerald-500/30 flex-row justify-between items-center">
              <View className="flex-1 mr-2">
                <View className="flex-row items-center">
                  <AppIcon name="checkmark-circle-outline" size={14} tone="success" />
                  <Text className="text-emerald-600 dark:text-emerald-400 text-xs font-bold ml-1.5">
                    Davet Onaylandı
                  </Text>
                </View>
                <Text className="text-slate-800 dark:text-slate-200 text-xs mt-1">
                  E-Posta: {verifiedInvite.email}
                </Text>
                <Text className="text-slate-700 dark:text-slate-300 text-[11px]">
                  Rol: {verifiedInvite.role.toUpperCase()}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setVerifiedInvite(null)}
                className="bg-white dark:bg-slate-800 px-2 py-1 rounded border border-slate-300 dark:border-slate-700"
              >
                <Text className="text-slate-600 dark:text-slate-400 text-[10px]">Değiştir</Text>
              </TouchableOpacity>
            </View>

            <Input label="Adınız" placeholder="Adınız" value={name} onChangeText={setName} />
            <Input
              label="Soyadınız"
              placeholder="Soyadınız"
              value={surname}
              onChangeText={setSurname}
            />
            <Input
              label="Öğrenci Numarası (Opsiyonel)"
              placeholder="Örn: 2164..."
              value={studentNo}
              onChangeText={setStudentNo}
              keyboardType="number-pad"
            />
            <Input
              label="Yeni Şifre"
              placeholder="En az 6 karakter"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
            />
            <Input
              label="Şifre Tekrar"
              placeholder="Şifreyi onaylayın"
              value={passwordConfirm}
              onChangeText={setPasswordConfirm}
              secureTextEntry
            />

            <Button
              title="Hesabı Oluştur ve Kulübe Katıl"
              onPress={handleCompleteRegistration}
              loading={submitting}
              className="mt-3 bg-emerald-600 active:bg-emerald-700"
            />
          </Card>
        )}
      </KeyboardAwareScrollView>
    </KeyboardAvoidingView>
  );
}

export default InviteAcceptScreen;
