import React, { useState } from "react";
import { ActivityIndicator, Alert, Text, TextInput, TouchableOpacity, View } from "react-native";
import KeyboardAwareScrollView from "../components/KeyboardAwareScrollView";
import { AppIcon } from "../components/AppIcon";
import { getErrorMessage } from "../lib/errors";
import { useAuthStore } from "../store/authStore";

interface EditProfileScreenProps {
  onBack: () => void;
}

interface FieldProps {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  keyboardType?: "default" | "email-address" | "phone-pad" | "numeric";
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
  editable?: boolean;
}

const Field = ({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType = "default",
  autoCapitalize = "sentences",
  editable = true,
}: FieldProps) => (
  <View className="mb-3">
    <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">{label}</Text>
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor="#8496B4"
      keyboardType={keyboardType}
      autoCapitalize={autoCapitalize}
      editable={editable}
      className={`bg-white dark:bg-slate-800 text-slate-900 dark:text-white px-3.5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 text-sm ${
        editable ? "" : "opacity-50"
      }`}
    />
  </View>
);

export default function EditProfileScreen({ onBack }: EditProfileScreenProps) {
  const profile = useAuthStore((state) => state.profile);
  const updateProfile = useAuthStore((state) => state.updateProfile);

  const isAdmin = profile?.is_admin === true;

  const [ad, setAd] = useState(profile?.ad || "");
  const [soyad, setSoyad] = useState(profile?.soyad || "");
  const [telefon, setTelefon] = useState(profile?.telefon || "");
  const [studentNo, setStudentNo] = useState(profile?.student_no || "");
  const [bolum, setBolum] = useState(profile?.bolum || "");
  const [saving, setSaving] = useState(false);

  // E-posta giriş adresi olduğu için buradan değiştirilmez; yalnızca gösterilir.
  const email = profile?.email || "";

  const handleSave = async () => {
    if (!ad.trim() || !soyad.trim()) {
      Alert.alert("Hata", "Ad ve soyad alanları zorunludur.");
      return;
    }

    setSaving(true);
    try {
      await updateProfile({
        ad: ad.trim(),
        soyad: soyad.trim(),
        telefon: telefon.trim(),
        ...(isAdmin
          ? {}
          : {
              student_no: studentNo.trim(),
              bolum: bolum.trim(),
            }),
      });

      Alert.alert("Başarılı", "Profil bilgileriniz güncellendi.");
      onBack();
    } catch (error) {
      Alert.alert("Güncelleme Hatası", getErrorMessage(error, "Profil güncellenemedi."));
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
          Hesap Ayarları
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

      <Text className="text-2xl font-bold text-slate-900 dark:text-white">
        Profil Bilgilerini Düzenle
      </Text>
      <Text className="text-slate-600 dark:text-slate-400 text-xs mt-1 mb-5">
        Bilgileriniz tüm cihazlarınızda hesabınıza bağlı olarak güncellenir.
      </Text>

      <View className="bg-white/70 dark:bg-slate-800/70 border border-slate-300 dark:border-slate-700 p-4 rounded-2xl mb-4">
        <Field label="Ad *" value={ad} onChangeText={setAd} placeholder="Adınız" />
        <Field label="Soyad *" value={soyad} onChangeText={setSoyad} placeholder="Soyadınız" />
        <View className="mb-3">
          <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">
            E-posta
          </Text>
          <View className="bg-slate-100/60 dark:bg-slate-900/60 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-3">
            <Text className="text-slate-600 dark:text-slate-400 text-sm">{email || "-"}</Text>
          </View>
          <Text className="text-slate-600 dark:text-slate-500 text-[10px] mt-1.5">
            Giriş adresiniz olduğu için buradan değiştirilemez.
          </Text>
        </View>
        <Field
          label="Telefon"
          value={telefon}
          onChangeText={setTelefon}
          placeholder="05XX XXX XX XX"
          keyboardType="phone-pad"
        />

        {!isAdmin && (
          <>
            <Field
              label="Öğrenci No"
              value={studentNo}
              onChangeText={setStudentNo}
              placeholder="Öğrenci numaranız"
              keyboardType="numeric"
            />
            <Field
              label="Bölüm"
              value={bolum}
              onChangeText={setBolum}
              placeholder="Bölümünüz"
              autoCapitalize="words"
            />
          </>
        )}

        <View className="bg-amber-500/10 border border-amber-500/25 rounded-xl p-3 mt-1">
          <Text className="text-amber-300 text-[11px] font-semibold">Güvenlik notu</Text>
          <Text className="text-slate-600 dark:text-slate-400 text-[11px] mt-1 leading-4">
            E-posta adresiniz giriş adresiniz olarak kullanıldığı için profil düzenleme ekranından
            değiştirilemez. Değişiklik gerekiyorsa sistem yöneticisiyle iletişime geçin.
          </Text>
        </View>
      </View>

      <TouchableOpacity
        onPress={handleSave}
        disabled={saving}
        className="bg-indigo-600 py-3.5 rounded-xl items-center shadow-lg active:opacity-90"
      >
        {saving ? (
          <ActivityIndicator color="#ffffff" size="small" />
        ) : (
          <Text className="text-white font-bold text-sm">Değişiklikleri Kaydet</Text>
        )}
      </TouchableOpacity>
    </KeyboardAwareScrollView>
  );
}
