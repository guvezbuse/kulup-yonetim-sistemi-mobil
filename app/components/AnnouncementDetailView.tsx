import React from "react";
import { Alert, Image, Linking, ScrollView, Text, TouchableOpacity, View } from "react-native";
import LinkifiedText from "./LinkifiedText";
import { AppIcon, AppIconName } from "./AppIcon";
import { AnnouncementItem, isAnnouncementExpired } from "../services/announcementService";
import { ANNOUNCEMENT_SCOPE, TARGET_AUDIENCE, TargetAudience } from "../types";

interface AnnouncementDetailViewProps {
  announcement: AnnouncementItem;
  onBack: () => void;
  /** Yönetici görünümünde "kaç kişi görüntüledi" bilgisi gösterilir. */
  showViewCount?: boolean;
}

const formatShortDate = (value?: string | null): string => {
  if (!value) return "";
  const date = new Date(value);
  if (isNaN(date.getTime())) return "";
  return date.toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
};

const formatDateTime = (value?: string | null): string => {
  if (!value) return "";
  const date = new Date(value);
  if (isNaN(date.getTime())) return "";
  return date.toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const systemScopeMeta = (target: TargetAudience): { icon: AppIconName; label: string } => {
  if (target === TARGET_AUDIENCE.ALL_MANAGERS)
    return { icon: "shield-checkmark-outline", label: "Yöneticiler" };
  if (target === TARGET_AUDIENCE.ALL_ADMINS) return { icon: "key-outline", label: "Adminler" };
  return { icon: "megaphone-outline", label: "Üyeler" };
};

export default function AnnouncementDetailView({
  announcement,
  onBack,
  showViewCount = false,
}: AnnouncementDetailViewProps) {
  const isClubAnnouncement = announcement.kapsam === ANNOUNCEMENT_SCOPE.CLUB;
  const isExpired = isAnnouncementExpired(announcement.bitis_tarihi);
  const viewerCount = announcement.goruntulenme_uids?.length ?? 0;

  const openAttachment = async (url: string) => {
    try {
      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        Alert.alert("Dosya açılamadı", url);
        return;
      }
      await Linking.openURL(url);
    } catch {
      Alert.alert("Dosya açılamadı", url);
    }
  };

  return (
    <View className="flex-1 bg-slate-50 dark:bg-slate-900">
      {/* ÜST BAR */}
      <View className="flex-row items-center px-4 pt-4 pb-3">
        <TouchableOpacity
          onPress={onBack}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Geri dön"
          className="w-9 h-9 rounded-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 items-center justify-center"
        >
          <AppIcon name="chevron-back" size={20} tone="default" />
        </TouchableOpacity>

        <Text className="flex-1 text-center text-slate-900 dark:text-white font-bold text-base">
          Duyuru
        </Text>

        <View className="w-9" />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
      >
        <View className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-300/60 dark:border-slate-700/60">
          <View className="flex-row flex-wrap items-center gap-2 mb-2">
            {isClubAnnouncement ? (
              <View
                className={`px-2 py-0.5 rounded ${
                  isExpired ? "bg-slate-500/20" : "bg-emerald-500/20"
                }`}
              >
                <Text
                  className={`text-[10px] font-bold ${
                    isExpired
                      ? "text-slate-700 dark:text-slate-300"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {isExpired ? "Yayın Dışı" : "Yayında"}
                </Text>
              </View>
            ) : (
              <View className="bg-indigo-500/20 px-2 py-0.5 rounded border border-indigo-500/30 flex-row items-center gap-1">
                <AppIcon
                  name={systemScopeMeta(announcement.hedef_kitle).icon}
                  size={11}
                  tone="muted"
                />
                <Text className="text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                  {systemScopeMeta(announcement.hedef_kitle).label}
                </Text>
              </View>
            )}

            {isClubAnnouncement && !!announcement.bitis_tarihi && (
              <Text className="text-slate-600 dark:text-slate-400 text-[10px] font-semibold">
                Son yayınlanma: {formatShortDate(announcement.bitis_tarihi)}
              </Text>
            )}
          </View>

          <Text className="text-slate-900 dark:text-white font-bold text-lg">
            {announcement.baslik}
          </Text>

          <Text className="text-slate-600 dark:text-slate-500 text-[10px] mt-1">
            {announcement.yayinlayan_ad} · {formatDateTime(announcement.tarih)}
          </Text>

          {!!announcement.gorselUrl && (
            <Image
              source={{ uri: announcement.gorselUrl }}
              className="w-full h-48 rounded-xl bg-slate-200 dark:bg-slate-700 mt-3"
              resizeMode="cover"
            />
          )}

          <LinkifiedText
            text={announcement.icerik}
            className="text-slate-700 dark:text-slate-300 text-sm leading-6 mt-3"
          />

          {!!announcement.dosyaUrl && (
            <TouchableOpacity
              onPress={() => openAttachment(announcement.dosyaUrl as string)}
              activeOpacity={0.8}
              className="flex-row items-center bg-slate-200/40 dark:bg-slate-700/40 border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 mt-3"
            >
              <View className="mr-2">
                <AppIcon name="document-outline" size={16} tone="muted" />
              </View>
              <Text
                className="text-slate-800 dark:text-slate-200 text-[11px] flex-1 mr-2"
                numberOfLines={1}
              >
                {announcement.dosya_ad || "Duyuru dosyası (PDF)"}
              </Text>
              <View className="flex-row items-center">
                <Text className="text-indigo-700 dark:text-indigo-300 text-[11px] font-bold">
                  Aç / İndir
                </Text>
                <AppIcon name="chevron-forward" size={16} tone="muted" />
              </View>
            </TouchableOpacity>
          )}

          {isClubAnnouncement && showViewCount && (
            <View className="flex-row items-center justify-between gap-2 mt-3 pt-3 border-t border-slate-300/60 dark:border-slate-700/60">
              <View className="flex-row items-center flex-1">
                <AppIcon name="eye-outline" size={14} tone="muted" />
                <Text className="text-slate-600 dark:text-slate-400 text-[11px] ml-1">
                  {viewerCount > 0 ? `${viewerCount} kişi görüntüledi` : "Henüz görüntülenmedi"}
                </Text>
              </View>
              {!!announcement.tarih && (
                <Text className="text-slate-600 dark:text-slate-500 text-[10px]">
                  Yayınlandı: {formatDateTime(announcement.tarih)}
                </Text>
              )}
            </View>
          )}

          {isClubAnnouncement && !showViewCount && !!announcement.tarih && (
            <Text className="text-slate-600 dark:text-slate-500 text-[10px] mt-3 text-right">
              Yayınlandı: {formatDateTime(announcement.tarih)}
            </Text>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
