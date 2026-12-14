import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import { AppIcon } from "../components/AppIcon";
import {
  formatEventDate,
  formatShortDateTime,
  isEventExpired,
  nowMs,
  toDate,
  toMillis,
} from "../lib/eventDate";
import { announcementService, AnnouncementItem } from "../services/announcementService";
import { getEvents } from "../services/eventService";
import { membershipService, UserClub } from "../services/membershipService";
import { useAuthStore } from "../store/authStore";
import { ANNOUNCEMENT_SCOPE, CLUB_ROLE, EVENT_STATUS, Event, TARGET_AUDIENCE } from "../types";

interface HomeScreenProps {
  unreadCount: number;
  onOpenNotifications: () => void;
  onOpenIdCard: () => void;
  onOpenAnnouncements: () => void;
  onOpenClubs: () => void;
  onOpenEvents: () => void;
  onOpenEvent: (eventId: string) => void;
  onOpenClub: (club: UserClub) => void;
  onOpenManageUsers: () => void;
}

export default function HomeScreen({
  unreadCount,
  onOpenNotifications,
  onOpenIdCard,
  onOpenAnnouncements,
  onOpenClubs,
  onOpenEvents,
  onOpenEvent,
  onOpenClub,
  onOpenManageUsers,
}: HomeScreenProps) {
  const user = useAuthStore((state) => state.user);
  const profile = useAuthStore((state) => state.profile);

  const { colorScheme } = useColorScheme();
  const isDark = colorScheme !== "light";

  const isAdmin = profile?.is_admin === true;

  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [upcomingEvents, setUpcomingEvents] = useState<Event[]>([]);
  const [myClubs, setMyClubs] = useState<UserClub[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!user?.uid) {
      setLoading(false);
      return;
    }

    try {
      const [announcementList, eventList, clubs] = await Promise.all([
        announcementService.getAnnouncementsForUser(user.uid, isAdmin),
        getEvents(),
        // Admin için "Kulüplerim" gösterilmediğinden üyelik sorgusu yapılmaz.
        isAdmin ? Promise.resolve<UserClub[]>([]) : membershipService.getUserClubs(user.uid),
      ]);

      setMyClubs(clubs);

      // Admin ana ekranı yalnızca adminlere özel duyuruları gösterir.
      const visibleAnnouncements = isAdmin
        ? (announcementList || []).filter(
            (item) =>
              item.kapsam === ANNOUNCEMENT_SCOPE.SYSTEM &&
              item.hedef_kitle === TARGET_AUDIENCE.ALL_ADMINS,
          )
        : announcementList || [];

      setAnnouncements(visibleAnnouncements.slice(0, 3));

      const isClubManager = clubs.some((club) => club.role === CLUB_ROLE.MANAGER);
      const myClubIds = new Set(clubs.map((club) => club.id));
      const now = nowMs();

      const upcoming = eventList
        .filter((event) => {
          // Taslak ve iptal edilen etkinlikler ana ekranda görünmez.
          if (event.status === EVENT_STATUS.DRAFT) return false;
          if (event.status === EVENT_STATUS.CANCELLED) return false;

          // Yayın süresi dolan etkinlik ana ekrandaki listede görünmez.
          if (isEventExpired(event.bitis_tarihi)) return false;

          if (isAdmin) {
            // Admin ana ekranı yalnızca adminlere özel etkinlikleri gösterir.
            if (event.hedef_kitle !== TARGET_AUDIENCE.ALL_ADMINS) return false;
          } else {
            if (event.hedef_kitle === TARGET_AUDIENCE.ALL_ADMINS) return false;
            if (event.hedef_kitle === TARGET_AUDIENCE.ALL_MANAGERS && !isClubManager) {
              return false;
            }
            // Kulüp etkinlikleri yalnızca o kulübün üyelerine gösterilir.
            if (
              event.hedef_kitle === TARGET_AUDIENCE.CLUB_MEMBERS &&
              (!event.club_id || !myClubIds.has(event.club_id))
            ) {
              return false;
            }
          }

          const eventDate = toDate(event.tarih);
          return eventDate ? eventDate.getTime() >= now : false;
        })
        .sort((a, b) => toMillis(a.tarih) - toMillis(b.tarih));

      setUpcomingEvents(upcoming.slice(0, 5));
    } catch (error) {
      console.log("Ana ekran verileri yüklenemedi:", error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.uid, isAdmin]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const handleRefresh = () => {
    setRefreshing(true);
    load();
  };

  const fullName = `${profile?.ad || ""} ${profile?.soyad || ""}`.trim();
  const displayName = fullName || user?.email?.split("@")[0] || "Kullanıcı";

  // Ana sayfa selamlamasındaki tarih cihazın gerçek tarihinden gelir.
  const todayLabel = useMemo(() => {
    return new Date().toLocaleDateString("tr-TR", {
      weekday: "long",
      day: "numeric",
      month: "long",
    });
  }, []);

  if (loading) {
    return (
      <View className="flex-1 bg-slate-50 dark:bg-slate-900 items-center justify-center">
        <ActivityIndicator size="large" color="#5C8FD9" />
      </View>
    );
  }

  return (
    <ScrollView
      className="flex-1 bg-slate-50 dark:bg-slate-900"
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#5C8FD9" />
      }
    >
      {/* Selamlama ve bildirim kısayolu */}
      <View className="flex-row items-start justify-between mb-5">
        <View className="flex-1 pr-3">
          <Text className="text-slate-600 dark:text-slate-400 text-xs capitalize">
            {todayLabel}
          </Text>
          <Text className="text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
            Merhaba, {displayName}
          </Text>
          <Text className="text-slate-600 dark:text-slate-400 text-xs mt-1">
            {isAdmin ? "Sistem yöneticisi olarak neler oluyor?" : "Kulüp dünyandan son gelişmeler"}
          </Text>
        </View>

        <View className="flex-row items-center gap-2">
          {!isAdmin && (
            <TouchableOpacity
              onPress={onOpenIdCard}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Dijital kimlik QR kodu"
              className="bg-white dark:bg-slate-800 border border-slate-900/15 dark:border-white/15 w-11 h-11 rounded-2xl items-center justify-center"
            >
              <Ionicons name="qr-code-outline" size={20} color={isDark ? "#FFFFFF" : "#274E92"} />
            </TouchableOpacity>
          )}

          <TouchableOpacity
            onPress={onOpenNotifications}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Bildirimler"
            className="relative bg-white dark:bg-slate-800 border border-slate-900/15 dark:border-white/15 w-11 h-11 rounded-2xl items-center justify-center"
          >
            <AppIcon name="notifications-outline" size={20} />
            {unreadCount > 0 && (
              <View className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 items-center justify-center border border-white dark:border-slate-900">
                <Text className="text-white text-[9px] font-bold">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Sıradaki etkinlikler */}
      <View className="flex-row items-center justify-between mb-2">
        <Text className="text-slate-600 dark:text-slate-400 text-[11px] font-bold uppercase">
          {isAdmin ? "Sıradaki Admin Etkinlikleri" : "Sıradaki Etkinlikler"}
        </Text>
        <TouchableOpacity onPress={onOpenEvents} activeOpacity={0.7}>
          <View className="flex-row items-center">
            <Text className="text-indigo-600 dark:text-indigo-400 text-[11px] font-bold mr-1">
              Tümü
            </Text>
            <AppIcon name="chevron-forward" size={16} tone="muted" />
          </View>
        </TouchableOpacity>
      </View>

      {upcomingEvents.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 20, gap: 10 }}
        >
          {upcomingEvents.map((event) => (
            <TouchableOpacity
              key={event.id}
              onPress={() => onOpenEvent(event.id)}
              activeOpacity={0.85}
              className="w-44 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-2xl overflow-hidden"
            >
              {event.gorselUrl ? (
                <Image
                  source={{ uri: event.gorselUrl }}
                  className="w-full h-20 bg-slate-200 dark:bg-slate-700"
                  resizeMode="cover"
                />
              ) : (
                <View className="w-full h-20 bg-indigo-500/15 items-center justify-center">
                  <AppIcon name="sparkles-outline" size={24} tone="muted" />
                </View>
              )}

              <View className="p-3">
                <Text
                  className="text-indigo-700 dark:text-indigo-300 text-[10px] font-bold uppercase"
                  numberOfLines={1}
                >
                  {event.club_ad || "Etkinlik"}
                </Text>
                <Text
                  className="text-slate-900 dark:text-white font-bold text-sm mt-1"
                  numberOfLines={2}
                >
                  {event.baslik}
                </Text>
                <View className="flex-row items-center mt-1.5">
                  <AppIcon name="calendar-outline" size={12} tone="muted" />
                  <Text className="text-slate-600 dark:text-slate-400 text-[10px] ml-1">
                    {formatEventDate(event.tarih)}
                  </Text>
                </View>
                {!!event.konum && (
                  <View className="flex-row items-center mt-0.5">
                    <AppIcon name="location-outline" size={12} tone="muted" />
                    <Text
                      className="text-slate-600 dark:text-slate-500 text-[10px] ml-1 flex-1"
                      numberOfLines={1}
                    >
                      {event.konum}
                    </Text>
                  </View>
                )}
              </View>
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : (
        <View className="bg-white/60 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-2xl p-4 mb-5">
          <Text className="text-slate-600 dark:text-slate-400 text-xs">
            {isAdmin ? "Adminlere özel yaklaşan bir etkinlik yok." : "Yaklaşan bir etkinlik yok."}
          </Text>
        </View>
      )}

      {/* Admin için hızlı yönetim kısayolu */}
      {isAdmin ? (
        <TouchableOpacity
          onPress={onOpenManageUsers}
          activeOpacity={0.85}
          className="flex-row items-center bg-amber-500/10 border border-amber-500/40 rounded-2xl p-4 mb-5"
        >
          <View className="w-11 h-11 rounded-xl bg-amber-500/15 items-center justify-center mr-3">
            <AppIcon name="people-outline" size={22} tone="warning" />
          </View>
          <View className="flex-1">
            <Text className="text-slate-900 dark:text-white font-bold text-sm">
              Kullanıcı Yönetimi
            </Text>
            <Text className="text-slate-600 dark:text-slate-400 text-[11px] mt-0.5">
              Kullanıcıları listeleyin ve rollerini yönetin
            </Text>
          </View>
          <AppIcon name="chevron-forward" size={18} tone="muted" />
        </TouchableOpacity>
      ) : (
        <>
          {/* Kulüplerim */}
          <View className="flex-row items-center justify-between mb-2">
            <Text className="text-slate-600 dark:text-slate-400 text-[11px] font-bold uppercase">
              Kulüplerim
            </Text>
            <TouchableOpacity onPress={onOpenClubs} activeOpacity={0.7}>
              <View className="flex-row items-center">
                <Text className="text-indigo-600 dark:text-indigo-400 text-[11px] font-bold mr-1">
                  Tümü
                </Text>
                <AppIcon name="chevron-forward" size={16} tone="muted" />
              </View>
            </TouchableOpacity>
          </View>

          {myClubs.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: 20, gap: 10 }}
            >
              {myClubs.map((club) => (
                <TouchableOpacity
                  key={club.id}
                  onPress={() => onOpenClub(club)}
                  activeOpacity={0.85}
                  className="w-40 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-2xl overflow-hidden"
                >
                  {club.gorselUrl ? (
                    <Image
                      source={{ uri: club.gorselUrl }}
                      className="w-full h-16 bg-slate-200 dark:bg-slate-700"
                      resizeMode="cover"
                    />
                  ) : (
                    <View className="w-full h-16 bg-slate-200/60 dark:bg-slate-700/60 items-center justify-center">
                      <AppIcon name="business-outline" size={24} tone="muted" />
                    </View>
                  )}

                  <View className="p-3">
                    <Text
                      className="text-slate-900 dark:text-white font-bold text-sm"
                      numberOfLines={1}
                    >
                      {club.ad}
                    </Text>
                    <Text
                      className={`text-[10px] font-bold mt-1 ${
                        club.role === CLUB_ROLE.MANAGER
                          ? "text-amber-300"
                          : "text-indigo-700 dark:text-indigo-300"
                      }`}
                    >
                      {club.role === CLUB_ROLE.MANAGER ? "Yönetici" : "Üye"}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          ) : (
            <TouchableOpacity
              onPress={onOpenClubs}
              activeOpacity={0.85}
              className="bg-white/60 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-600 rounded-2xl p-4 mb-5"
            >
              <Text className="text-slate-900 dark:text-white text-sm font-semibold">
                Henüz bir kulübe üye değilsin
              </Text>
              <Text className="text-slate-600 dark:text-slate-400 text-xs mt-1">
                Kulüpleri keşfetmek için dokun.
              </Text>
            </TouchableOpacity>
          )}
        </>
      )}

      {/* Son duyurular */}
      <View className="flex-row items-center justify-between mb-2">
        <Text className="text-slate-600 dark:text-slate-400 text-[11px] font-bold uppercase">
          {isAdmin ? "Admin Duyuruları" : "Son Duyurular"}
        </Text>
        <TouchableOpacity onPress={onOpenAnnouncements} activeOpacity={0.7}>
          <View className="flex-row items-center">
            <Text className="text-indigo-600 dark:text-indigo-400 text-[11px] font-bold mr-1">
              Tümünü Gör
            </Text>
            <AppIcon name="chevron-forward" size={16} tone="muted" />
          </View>
        </TouchableOpacity>
      </View>

      {announcements.length > 0 ? (
        announcements.map((item) => (
          <TouchableOpacity
            key={item.id}
            onPress={onOpenAnnouncements}
            activeOpacity={0.85}
            className="bg-white dark:bg-slate-800 border border-slate-300/70 dark:border-slate-700/70 rounded-2xl p-3.5 mb-2.5"
          >
            <Text className="text-slate-900 dark:text-white font-bold text-sm" numberOfLines={1}>
              {item.baslik}
            </Text>
            <Text
              className="text-slate-600 dark:text-slate-400 text-xs mt-1 leading-5"
              numberOfLines={2}
            >
              {item.icerik}
            </Text>
            <View className="flex-row items-center justify-between mt-2">
              <Text
                className="text-slate-600 dark:text-slate-500 text-[10px] flex-1 mr-2"
                numberOfLines={1}
              >
                {item.club_ad || item.yayinlayan_ad || "Duyuru"}
              </Text>
              <Text className="text-slate-600 dark:text-slate-500 text-[10px]">
                {formatShortDateTime(item.tarih)}
              </Text>
            </View>
          </TouchableOpacity>
        ))
      ) : (
        <View className="bg-white/60 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-2xl p-4">
          <Text className="text-slate-600 dark:text-slate-400 text-xs">
            {isAdmin ? "Adminlere özel bir duyuru yok." : "Henüz duyuru yok."}
          </Text>
        </View>
      )}
    </ScrollView>
  );
}
