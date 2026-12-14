import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  SectionList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { notificationService } from "../services/notificationService";
import {
  NOTIFICATION_TYPE,
  NotificationItem,
  NotificationTargetScreen,
  NotificationType,
} from "../types";
import { useAuthStore } from "../store/authStore";
import { formatShortDateTime, toDate } from "../lib/eventDate";
import { getErrorCode } from "../lib/errors";
import { AppIcon, AppIconName } from "../components/AppIcon";

interface NotificationsScreenProps {
  onBack?: () => void;
  onOpenTarget?: (target: NotificationTargetScreen, item: NotificationItem) => void;
}

type FilterKey = "all" | "unread";

const TYPE_META: Record<
  NotificationType,
  { icon: AppIconName; label: string; accent: string; bg: string }
> = {
  [NOTIFICATION_TYPE.SYSTEM]: {
    icon: "notifications-outline",
    label: "Sistem",
    accent: "text-slate-700 dark:text-slate-300",
    bg: "bg-slate-200/60 dark:bg-slate-700/60",
  },
  [NOTIFICATION_TYPE.ANNOUNCEMENT]: {
    icon: "megaphone-outline",
    label: "Duyuru",
    accent: "text-emerald-700 dark:text-emerald-300",
    bg: "bg-emerald-500/15",
  },
  [NOTIFICATION_TYPE.EVENT]: {
    icon: "calendar-outline",
    label: "Etkinlik",
    accent: "text-indigo-700 dark:text-indigo-300",
    bg: "bg-indigo-500/15",
  },
  [NOTIFICATION_TYPE.APPLICATION]: {
    icon: "clipboard-outline",
    label: "Başvuru",
    accent: "text-amber-300",
    bg: "bg-amber-500/15",
  },
  [NOTIFICATION_TYPE.DECISION]: {
    icon: "checkmark-circle-outline",
    label: "Karar",
    accent: "text-indigo-700 dark:text-indigo-300",
    bg: "bg-indigo-500/15",
  },
  [NOTIFICATION_TYPE.INVITATION]: {
    icon: "mail-outline",
    label: "Davet",
    accent: "text-indigo-700 dark:text-indigo-300",
    bg: "bg-indigo-500/15",
  },
  [NOTIFICATION_TYPE.ATTENDANCE]: {
    icon: "location-outline",
    label: "Yoklama",
    accent: "text-rose-700 dark:text-rose-300",
    bg: "bg-rose-500/15",
  },
};

// Eski bildirimlerde tip alanı yok; başlıktan çıkarılır.
const inferTip = (item: NotificationItem): NotificationType => {
  if (item.tip) return item.tip;

  const title = item.title.toLocaleLowerCase("tr-TR");
  if (title.includes("duyuru")) return NOTIFICATION_TYPE.ANNOUNCEMENT;
  if (title.includes("etkinlik")) return NOTIFICATION_TYPE.EVENT;
  if (title.includes("başvuru")) return NOTIFICATION_TYPE.APPLICATION;
  if (title.includes("davet") || title.includes("rol")) return NOTIFICATION_TYPE.INVITATION;
  return NOTIFICATION_TYPE.SYSTEM;
};

const resolveTarget = (item: NotificationItem): NotificationTargetScreen | null => {
  if (item.hedef_ekran) return item.hedef_ekran;

  const tip = inferTip(item);
  if (tip === NOTIFICATION_TYPE.ANNOUNCEMENT) return "announcements";
  if (tip === NOTIFICATION_TYPE.EVENT) return "events";
  if (
    tip === NOTIFICATION_TYPE.APPLICATION ||
    tip === NOTIFICATION_TYPE.DECISION ||
    tip === NOTIFICATION_TYPE.INVITATION
  ) {
    return "clubs";
  }
  return null;
};

function NotificationCard({ item, onPress }: { item: NotificationItem; onPress: () => void }) {
  const tip = inferTip(item);
  const meta = TYPE_META[tip];

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      className={`p-3.5 rounded-2xl mb-2.5 border flex-row ${
        item.read
          ? "bg-white/50 dark:bg-slate-800/50 border-slate-300/50 dark:border-slate-700/50"
          : "bg-white dark:bg-slate-800 border-indigo-500/40"
      }`}
    >
      <View className={`w-10 h-10 rounded-xl items-center justify-center mr-3 ${meta.bg}`}>
        <AppIcon name={meta.icon} size={20} />
      </View>

      <View className="flex-1">
        <View className="flex-row items-start justify-between">
          <Text
            className={`text-sm flex-1 pr-2 ${
              item.read
                ? "text-slate-700 dark:text-slate-300 font-semibold"
                : "text-slate-900 dark:text-white font-bold"
            }`}
            numberOfLines={1}
          >
            {item.title}
          </Text>
          {!item.read && <View className="w-2 h-2 rounded-full bg-indigo-400 mt-1.5" />}
        </View>

        <Text
          className="text-slate-600 dark:text-slate-400 text-xs leading-5 mt-1"
          numberOfLines={3}
        >
          {item.body}
        </Text>

        <View className="flex-row items-center flex-wrap mt-2">
          <View className={`px-1.5 py-0.5 rounded mr-2 ${meta.bg}`}>
            <Text className={`text-[9px] font-bold ${meta.accent}`}>{meta.label}</Text>
          </View>

          {item.club_ad ? (
            <Text className="text-slate-600 dark:text-slate-500 text-[10px] mr-2" numberOfLines={1}>
              {item.club_ad}
            </Text>
          ) : null}

          <Text className="text-slate-600 dark:text-slate-500 text-[10px]">
            {formatShortDateTime(item.createdAt)}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

export default function NotificationsScreen({ onBack, onOpenTarget }: NotificationsScreenProps) {
  const user = useAuthStore((state) => state.user);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<FilterKey>("all");

  // Gerçek zamanlı abonelik: yeni bildirim anında listeye düşer.
  useEffect(() => {
    if (!user?.uid) {
      setNotifications([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubscribe = notificationService.subscribeToUserNotifications(
      user.uid,
      (data) => {
        setNotifications(data);
        setErrorCode(null);
        setLoading(false);
        setRefreshing(false);
      },
      (error) => {
        console.log("Bildirimleri yükleme hatası:", error);
        setErrorCode(getErrorCode(error) || "bilinmeyen");
        setLoading(false);
        setRefreshing(false);
      },
    );

    return unsubscribe;
  }, [user?.uid]);

  const loadNotifications = async () => {
    if (!user?.uid) return;

    try {
      setErrorCode(null);
      const data = await notificationService.getUserNotifications(user.uid);
      setNotifications(data);
    } catch (err) {
      console.log("Bildirimleri yükleme hatası:", err);
      setErrorCode(getErrorCode(err) || "bilinmeyen");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const unreadCount = useMemo(
    () => notifications.filter((item) => !item.read).length,
    [notifications],
  );

  const filteredNotifications = useMemo(
    () => (activeFilter === "unread" ? notifications.filter((item) => !item.read) : notifications),
    [notifications, activeFilter],
  );

  // En yeni bildirim en üstte: servis zaten sıralı gelir, burada da garanti ediyoruz.
  const sections = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
    const startOfWeek = startOfToday - 6 * 24 * 60 * 60 * 1000;

    const buckets: { title: string; data: NotificationItem[] }[] = [
      { title: "Bugün", data: [] },
      { title: "Dün", data: [] },
      { title: "Bu Hafta", data: [] },
      { title: "Daha Eski", data: [] },
    ];

    [...filteredNotifications]
      .sort((a, b) => (toDate(b.createdAt)?.getTime() ?? 0) - (toDate(a.createdAt)?.getTime() ?? 0))
      .forEach((item) => {
        const millis = toDate(item.createdAt)?.getTime() ?? 0;
        if (millis >= startOfToday) buckets[0].data.push(item);
        else if (millis >= startOfYesterday) buckets[1].data.push(item);
        else if (millis >= startOfWeek) buckets[2].data.push(item);
        else buckets[3].data.push(item);
      });

    return buckets.filter((bucket) => bucket.data.length > 0);
  }, [filteredNotifications]);

  const handleNotificationPress = async (item: NotificationItem) => {
    if (!item.read) {
      setNotifications((prev) =>
        prev.map((notification) =>
          notification.id === item.id ? { ...notification, read: true } : notification,
        ),
      );

      try {
        await notificationService.markNotificationRead(item.id);
      } catch (err) {
        console.log("Bildirim okundu olarak işaretlenemedi:", err);
        loadNotifications();
      }
    }

    const target = resolveTarget(item);
    if (target) {
      onOpenTarget?.(target, item);
    }
  };

  const handleMarkAllAsRead = async () => {
    if (!user?.uid || unreadCount === 0) return;

    setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));

    try {
      await notificationService.markAllNotificationsRead(user.uid);
    } catch (err) {
      console.log("Bildirimler okundu olarak işaretlenemedi:", err);
      loadNotifications();
    }
  };

  return (
    <View className="flex-1 bg-slate-50 dark:bg-slate-900 px-4 pt-4">
      <View className="mb-3">
        <Text className="text-2xl font-bold text-slate-900 dark:text-white">Bildirimler</Text>
        <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5">
          {unreadCount > 0 ? `${unreadCount} okunmamış bildirim` : "Tüm bildirimler okundu"}
        </Text>
      </View>

      {/* Filtreler: Tümü / Okunmamış */}
      <View className="flex-row gap-2 mb-2">
        <TouchableOpacity
          onPress={() => setActiveFilter("all")}
          activeOpacity={0.7}
          className={`px-3.5 py-1.5 rounded-full border ${
            activeFilter === "all"
              ? "bg-indigo-600 border-indigo-500"
              : "bg-white/70 dark:bg-slate-800/70 border-slate-300 dark:border-slate-700"
          }`}
        >
          <Text
            className={`text-[11px] font-bold ${
              activeFilter === "all" ? "text-white" : "text-slate-700 dark:text-slate-300"
            }`}
          >
            Tümü ({notifications.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setActiveFilter("unread")}
          activeOpacity={0.7}
          className={`px-3.5 py-1.5 rounded-full border ${
            activeFilter === "unread"
              ? "bg-indigo-600 border-indigo-500"
              : "bg-white/70 dark:bg-slate-800/70 border-slate-300 dark:border-slate-700"
          }`}
        >
          <Text
            className={`text-[11px] font-bold ${
              activeFilter === "unread" ? "text-white" : "text-slate-700 dark:text-slate-300"
            }`}
          >
            Okunmamış ({unreadCount})
          </Text>
        </TouchableOpacity>
      </View>

      {/* Hepsini okundu işaretle */}
      <TouchableOpacity
        onPress={handleMarkAllAsRead}
        disabled={unreadCount === 0}
        activeOpacity={0.7}
        className={`mb-3 py-2 rounded-xl border items-center ${
          unreadCount === 0
            ? "bg-white/40 dark:bg-slate-800/40 border-slate-900/10 dark:border-white/10"
            : "bg-emerald-500/10 border-emerald-500/30"
        }`}
      >
        <View className="flex-row items-center justify-center">
          <AppIcon name="checkmark-circle-outline" size={14} tone="success" />
          <Text
            className={`ml-1.5 text-[11px] font-bold ${
              unreadCount === 0 ? "text-slate-600" : "text-emerald-700 dark:text-emerald-300"
            }`}
          >
            Hepsini Okundu İşaretle
          </Text>
        </View>
      </TouchableOpacity>

      {loading ? (
        <ActivityIndicator color="#5C8FD9" size="large" className="mt-8" />
      ) : errorCode ? (
        <View className="flex-1 justify-center items-center px-8">
          <Text className="text-slate-700 dark:text-slate-300 text-sm font-semibold mb-1">
            Bildirimler yüklenemedi
          </Text>
          <Text className="text-slate-600 dark:text-slate-500 text-[11px] text-center mb-3">
            {errorCode === "permission-denied"
              ? "Firestore kuralları notifications koleksiyonuna okuma izni vermiyor."
              : `Teknik kod: ${errorCode}`}
          </Text>
          <TouchableOpacity
            onPress={loadNotifications}
            className="bg-indigo-600 px-4 py-2 rounded-xl"
            activeOpacity={0.7}
          >
            <Text className="text-white text-xs font-bold">Tekrar Dene</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          stickySectionHeadersEnabled={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 28 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadNotifications();
              }}
              tintColor="#5C8FD9"
            />
          }
          renderSectionHeader={({ section }) => (
            <Text className="text-slate-600 dark:text-slate-500 text-[11px] font-bold uppercase mt-2 mb-2">
              {section.title}
            </Text>
          )}
          renderItem={({ item }) => (
            <NotificationCard item={item} onPress={() => handleNotificationPress(item)} />
          )}
          ListEmptyComponent={
            <View className="items-center justify-center py-16 px-8">
              <View className="mb-3">
                {activeFilter === "unread" ? (
                  <AppIcon name="checkmark-circle-outline" size={40} tone="success" />
                ) : (
                  <AppIcon name="notifications-outline" size={40} tone="muted" />
                )}
              </View>
              <Text className="text-slate-700 dark:text-slate-300 text-sm font-semibold">
                {activeFilter === "unread" ? "Okunmamış bildirim yok" : "Henüz bildiriminiz yok"}
              </Text>
              <Text className="text-slate-600 dark:text-slate-500 text-xs text-center mt-1 leading-5">
                Yeni duyurular, etkinlikler ve üyelik hareketleri burada listelenecek.
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}
