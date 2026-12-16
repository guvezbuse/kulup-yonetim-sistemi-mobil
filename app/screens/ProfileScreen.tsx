import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Image,
  Linking,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import { getErrorCode, getErrorMessage } from "../lib/errors";
import { avatarService } from "../services/avatarService";
import { useAuthStore } from "../store/authStore";
import { useThemeStore, ThemeMode } from "../store/themeStore";
import DeleteAccountModal from "../components/DeleteAccountModal";
import { AppIcon, AppIconName } from "../components/AppIcon";
import {
  notificationService,
  NotificationPermissionStatus,
} from "../services/notificationService";

const THEME_OPTIONS: Array<{
  value: ThemeMode;
  label: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
}> = [
  { value: "system", label: "Sistem", icon: "phone-portrait-outline" },
  { value: "light", label: "Açık", icon: "sunny-outline" },
  { value: "dark", label: "Koyu", icon: "moon-outline" },
];

interface ProfileScreenProps {
  onEditProfile?: () => void;
  onChangePassword?: () => void;
  onOpenEventHistory?: () => void;
  onLogout?: () => void;
}

interface MenuRowProps {
  icon: AppIconName;
  label: string;
  description: string;
  onPress: () => void;
  tone?: "default" | "warning";
}

interface InfoRowProps {
  icon: AppIconName;
  label: string;
  value: string;
}

const InfoRow = ({ icon, label, value }: InfoRowProps) => (
  <View className="flex-row items-center py-2.5 border-b border-slate-300/50 dark:border-slate-700/50 last:border-b-0">
    <View className="w-8">
      <AppIcon name={icon} size={18} tone="muted" />
    </View>
    <View className="flex-1">
      <Text className="text-slate-600 dark:text-slate-500 text-[10px] font-semibold uppercase">
        {label}
      </Text>
      <Text className="text-slate-800 dark:text-slate-200 text-sm mt-0.5">{value}</Text>
    </View>
  </View>
);

const MenuRow = ({ icon, label, description, onPress, tone = "default" }: MenuRowProps) => {
  const isWarning = tone === "warning";

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      className="flex-row items-center py-3 border-b border-slate-300/50 dark:border-slate-700/50 last:border-b-0"
    >
      <View className="w-8">
        <AppIcon name={icon} size={18} tone={isWarning ? "warning" : "muted"} />
      </View>
      <View className="flex-1">
        <Text
          className={`font-semibold text-sm ${
            isWarning
              ? "text-amber-700 dark:text-amber-300"
              : "text-slate-800 dark:text-slate-200"
          }`}
        >
          {label}
        </Text>
        <Text className="text-slate-600 dark:text-slate-500 text-[11px] mt-0.5">
          {description}
        </Text>
      </View>
      <AppIcon name="chevron-forward" size={16} tone="muted" />
    </TouchableOpacity>
  );
};

export default function ProfileScreen({
  onEditProfile,
  onChangePassword,
  onOpenEventHistory,
  onLogout,
}: ProfileScreenProps) {
  const user = useAuthStore((state) => state.user);
  const profile = useAuthStore((state) => state.profile);
  const updateProfile = useAuthStore((state) => state.updateProfile);
  const themeMode = useThemeStore((state) => state.mode);
  const setThemeMode = useThemeStore((state) => state.setMode);

  const { colorScheme } = useColorScheme();
  const isDark = colorScheme !== "light";

  const [avatarUri, setAvatarUri] = useState<string | null>(profile?.avatarUrl || null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermissionStatus | null>(null);

  useEffect(() => {
    setAvatarUri(profile?.avatarUrl || null);
  }, [profile?.avatarUrl]);

  // Bildirim izni durumunu oku; kullanıcı sistem ayarlarından dönünce tazele.
  const refreshNotificationPermission = useCallback(async () => {
    setNotificationPermission(await notificationService.getNotificationPermissionStatus());
  }, []);

  useEffect(() => {
    refreshNotificationPermission();

    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refreshNotificationPermission();
    });

    return () => subscription.remove();
  }, [refreshNotificationPermission]);

  const handleEnableNotifications = async () => {
    if (notificationPermission === "undetermined") {
      const next = await notificationService.requestNotificationPermission();
      setNotificationPermission(next);

      if (next === "granted") {
        if (user?.uid) {
          await notificationService.registerForPushNotificationsAsync(user.uid);
        }
        Alert.alert("Bildirimler Açıldı", "Duyuru ve etkinlik bildirimlerini almaya başlayacaksınız.");
        return;
      }
    }

    // Kalıcı olarak reddedilmişse yalnızca sistem ayarlarından açılabilir.
    await Linking.openSettings();
  };

  const isSystemAdmin = profile?.is_admin === true;
  const roleText = isSystemAdmin ? "Admin" : "Üye";
  const fullName = `${profile?.ad || ""} ${profile?.soyad || ""}`.trim();
  const displayName = fullName || user?.email?.split("@")[0] || "Kullanıcı";
  const avatarFallback = (displayName[0] || "U").toUpperCase();
  const phone = profile?.telefon?.trim() || "Belirtilmedi";
  const email = profile?.email || user?.email || "Belirtilmedi";
  const studentNo = profile?.student_no?.trim() || "Belirtilmedi";

  const pickImage = async () => {
    if (!user || uploadingAvatar) return;

    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          "İzin Gerekli",
          "Profil fotoğrafı seçebilmek için galeri erişim izni vermeniz gerekiyor.",
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (result.canceled || !result.assets[0]?.uri) return;

      setUploadingAvatar(true);
      const localPreview = result.assets[0].uri;
      setAvatarUri(localPreview);

      const avatarUrl = await avatarService.uploadAvatar(user.uid, localPreview);
      await updateProfile({ avatarUrl });
      setAvatarUri(avatarUrl);
      Alert.alert("Başarılı", "Profil fotoğrafınız güncellendi.");
    } catch (error) {
      setAvatarUri(profile?.avatarUrl || null);
      const code = getErrorCode(error);
      const message =
        code === "storage/unauthorized"
          ? "Firebase Storage yazma izni reddedildi. Storage kurallarını kontrol edin."
          : code === "storage/retry-limit-exceeded"
            ? "Yükleme zaman aşımına uğradı. İnternet bağlantınızı kontrol edip tekrar deneyin."
            : getErrorMessage(error, "Profil fotoğrafı yüklenemedi.");
      Alert.alert("Hata", message);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const removeAvatar = () => {
    Alert.alert("Fotoğrafı Kaldır", "Profil fotoğrafınız kaldırılacak. Emin misiniz?", [
      { text: "Vazgeç", style: "cancel" },
      {
        text: "Kaldır",
        style: "destructive",
        onPress: async () => {
          try {
            await updateProfile({ avatarUrl: "" });
            setAvatarUri(null);
          } catch (error) {
            Alert.alert("Hata", getErrorMessage(error, "Fotoğraf kaldırılamadı."));
          }
        },
      },
    ]);
  };

  return (
    <ScrollView
      className="flex-1 bg-slate-50 dark:bg-slate-900 px-4 pt-4"
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingBottom: 40 }}
    >
      <View className="mb-5">
        <Text className="text-2xl font-bold text-slate-900 dark:text-white">Profilim</Text>
        <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5">
          Hesap bilgilerinizi görüntüleyin ve yönetin
        </Text>
      </View>

      <View className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-300 dark:border-slate-700 mb-4">
        <View className="flex-row items-center gap-4">
          <TouchableOpacity onPress={pickImage} activeOpacity={0.8} className="relative">
            <View className="w-20 h-20 rounded-full bg-indigo-600/30 border-2 border-indigo-500/40 items-center justify-center overflow-hidden">
              {avatarUri ? (
                <Image source={{ uri: avatarUri }} className="w-full h-full" resizeMode="cover" />
              ) : (
                <Text className="text-indigo-700 dark:text-indigo-300 font-bold text-2xl">
                  {avatarFallback}
                </Text>
              )}
              {uploadingAvatar && (
                <View className="absolute inset-0 bg-slate-950/70 items-center justify-center">
                  <ActivityIndicator size="small" color="#8FB4E8" />
                </View>
              )}
            </View>
            <View className="absolute bottom-0 right-0 bg-indigo-600 w-7 h-7 rounded-full items-center justify-center border-2 border-slate-900/10 dark:border-white/10">
              <AppIcon name="camera-outline" size={14} tone="inverse" />
            </View>
          </TouchableOpacity>

          <View className="flex-1">
            <View className="flex-row items-center gap-2 mb-1">
              <Text
                className="text-slate-900 dark:text-white font-bold text-lg flex-shrink"
                numberOfLines={1}
              >
                {displayName}
              </Text>
              <View
                className={`px-2 py-0.5 rounded-md ${
                  isSystemAdmin
                    ? "bg-rose-500/20 border border-rose-500/30"
                    : "bg-indigo-500/20 border border-indigo-500/30"
                }`}
              >
                <Text
                  className={`text-[10px] font-bold ${
                    isSystemAdmin
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-indigo-600 dark:text-indigo-400"
                  }`}
                >
                  {roleText}
                </Text>
              </View>
            </View>
            <Text className="text-slate-600 dark:text-slate-400 text-xs" numberOfLines={1}>
              {email}
            </Text>
            {!isSystemAdmin && (
              <Text className="text-slate-600 dark:text-slate-500 text-[11px] mt-1">
                Öğrenci No: {studentNo}
              </Text>
            )}
            {avatarUri && (
              <TouchableOpacity onPress={removeAvatar} className="mt-2 self-start">
                <Text className="text-rose-600 dark:text-rose-400 text-[11px] font-semibold">
                  Fotoğrafı kaldır
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        <TouchableOpacity
          onPress={onEditProfile}
          activeOpacity={0.8}
          className="mt-4 bg-slate-200/70 dark:bg-slate-700/70 border border-slate-300/60 dark:border-slate-600/60 py-2.5 rounded-xl items-center justify-center"
        >
          <View className="flex-row items-center justify-center">
            <AppIcon name="create-outline" size={14} />
            <Text className="text-slate-900 dark:text-slate-100 font-semibold text-xs ml-1.5">
              Profil Bilgilerini Düzenle
            </Text>
          </View>
        </TouchableOpacity>
      </View>

      {notificationPermission !== null &&
        notificationPermission !== "granted" &&
        notificationPermission !== "unavailable" && (
          <View className="bg-amber-500/10 border border-amber-500/35 rounded-2xl p-4 mb-4">
            <View className="flex-row items-center">
              <AppIcon name="notifications-off-outline" size={16} tone="warning" />
              <Text className="text-amber-700 dark:text-amber-300 font-bold text-xs ml-1.5">
                Bildirimler kapalı
              </Text>
            </View>
            <Text className="text-slate-700 dark:text-slate-300 text-[11px] mt-1.5 leading-4">
              Duyuru, etkinlik ve başvuru bildirimlerini almak için bildirim izni vermeniz gerekiyor.
            </Text>
            <TouchableOpacity
              onPress={handleEnableNotifications}
              activeOpacity={0.8}
              className="mt-3 bg-amber-500/20 border border-amber-500/40 py-2.5 rounded-xl items-center"
            >
              <Text className="text-amber-700 dark:text-amber-300 font-bold text-xs">
                {notificationPermission === "undetermined" ? "İzin Ver" : "Ayarları Aç"}
              </Text>
            </TouchableOpacity>
          </View>
        )}

      <View className="bg-white dark:bg-slate-800 px-4 py-1 rounded-2xl border border-slate-300 dark:border-slate-700 mb-4">
        <InfoRow icon="person-outline" label="Ad Soyad" value={fullName || "Belirtilmedi"} />
        <InfoRow icon="mail-outline" label="E-posta" value={email} />
        <InfoRow icon="call-outline" label="Telefon" value={phone} />
        {!isSystemAdmin && <InfoRow icon="school-outline" label="Öğrenci No" value={studentNo} />}
        {!isSystemAdmin && profile?.bolum ? (
          <InfoRow icon="school-outline" label="Bölüm" value={profile.bolum} />
        ) : null}
      </View>

      <View className="bg-white dark:bg-slate-800 px-4 py-1 rounded-2xl border border-slate-300 dark:border-slate-700 mb-4">
        <Text className="text-slate-600 dark:text-slate-500 text-[10px] font-semibold uppercase py-2">
          Hesap
        </Text>
        {onOpenEventHistory && (
          <MenuRow
            icon="time-outline"
            label="Etkinlik Geçmişim"
            description="Katıldığınız etkinlikler ve yoklama kayıtlarınız"
            onPress={onOpenEventHistory}
          />
        )}
        {onChangePassword && (
          <MenuRow
            icon="lock-closed-outline"
            label="Şifre Değiştir"
            description="Hesabınızın giriş şifresini güncelleyin"
            onPress={onChangePassword}
          />
        )}
        <MenuRow
          icon={
            notificationPermission === "granted"
              ? "notifications-outline"
              : "notifications-off-outline"
          }
          label="Bildirimler"
          description={
            notificationPermission === "granted"
              ? "Açık — sistem ayarlarından yönetin"
              : notificationPermission === "unavailable"
                ? "Bu cihazda kullanılamıyor"
                : "Kapalı — bildirim almak için izin verin"
          }
          onPress={handleEnableNotifications}
          tone={notificationPermission === "granted" ? "default" : "warning"}
        />
      </View>

      <View className="bg-white dark:bg-slate-800 px-4 py-4 rounded-2xl border border-slate-300 dark:border-slate-700 mb-4">
        <Text className="text-slate-600 dark:text-slate-500 text-[10px] font-semibold uppercase">
          Görünüm
        </Text>
        <Text className="text-slate-600 dark:text-slate-400 text-[11px] mt-1 leading-4">
          Uygulamanın açık ya da koyu temayla görünmesini seçin. Sistem seçildiğinde cihazın ayarı
          izlenir.
        </Text>
        <View className="flex-row gap-2 mt-3">
          {THEME_OPTIONS.map((option) => {
            const active = themeMode === option.value;
            return (
              <TouchableOpacity
                key={option.value}
                onPress={() => setThemeMode(option.value)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                className={`flex-1 py-2 rounded-xl border items-center ${
                  active
                    ? "bg-indigo-600 border-indigo-500"
                    : "bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                }`}
              >
                <Ionicons
                  name={option.icon}
                  size={16}
                  color={active ? "#FFFFFF" : isDark ? "#B9C6DC" : "#274E92"}
                />
                <Text
                  className={`text-[11px] font-semibold mt-0.5 ${
                    active ? "text-white" : "text-slate-700 dark:text-slate-300"
                  }`}
                >
                  {option.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {onLogout && (
        <TouchableOpacity
          onPress={onLogout}
          activeOpacity={0.8}
          className="bg-rose-500/10 border border-rose-500/40 py-3 rounded-2xl items-center mt-1"
        >
          <View className="flex-row items-center">
            <AppIcon name="log-out-outline" size={16} tone="danger" />
            <Text className="text-rose-600 dark:text-rose-400 font-bold text-sm ml-1.5">
              Çıkış Yap
            </Text>
          </View>
        </TouchableOpacity>
      )}

      {/* Hesap silme yalnızca normal kullanıcıya gösterilir; sistem admini
          hesabı bu ekrandan silinemez. */}
      {onLogout && !isSystemAdmin && (
        <View className="mt-4 bg-white dark:bg-slate-800 border border-rose-500/25 rounded-2xl p-4">
          <Text className="text-rose-700 dark:text-rose-300 text-xs font-bold">Hesap Yönetimi</Text>
          <Text className="text-slate-600 dark:text-slate-400 text-[11px] mt-1 leading-4">
            Hesabınızı sildiğinizde profil bilgileriniz ve kulüp üyelikleriniz kalıcı olarak
            kaldırılır. Bu işlem geri alınamaz.
          </Text>
          <TouchableOpacity
            onPress={() => setDeleteModalOpen(true)}
            activeOpacity={0.8}
            className="mt-3 border border-rose-500/40 bg-rose-500/10 py-2.5 rounded-xl items-center"
          >
            <View className="flex-row items-center">
              <AppIcon name="trash-outline" size={14} tone="danger" />
              <Text className="text-rose-600 dark:text-rose-400 font-bold text-xs ml-1.5">
                Hesabımı Sil
              </Text>
            </View>
          </TouchableOpacity>
        </View>
      )}

      <DeleteAccountModal visible={deleteModalOpen} onClose={() => setDeleteModalOpen(false)} />
    </ScrollView>
  );
}
