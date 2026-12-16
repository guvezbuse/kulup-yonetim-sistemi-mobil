import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  RefreshControl,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { AppIcon } from "../components/AppIcon";
import { getErrorMessage } from "../lib/errors";
import {
  formatEventDate,
  formatShortDateTime,
  isEventExpired,
  nowMs,
  toDate,
} from "../lib/eventDate";
import { deleteEvent, getEvents, joinEvent, leaveEvent } from "../services/eventService";
import { membershipService, UserClub } from "../services/membershipService";
import { useAuthStore } from "../store/authStore";
import { CLUB_ROLE, EVENT_STATUS, Event, TARGET_AUDIENCE } from "../types";

interface EventsScreenProps {
  navigation?: {
    navigate: (screen: string, params?: Record<string, unknown>) => void;
  };
  // Bildirimden gelindiğinde ilgili etkinlik kartına odaklanmak için.
  focusEventId?: string;
  onFocusConsumed?: () => void;
}

type EventTab = "upcoming" | "past";

// Duyuru kartlarındaki "Son yayınlanma" etiketiyle aynı kısa tarih biçimi.
const formatPublishDate = (value: string): string =>
  new Date(value).toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

export default function EventsScreen({
  navigation,
  focusEventId,
  onFocusConsumed,
}: EventsScreenProps) {
  const user = useAuthStore((state) => state.user);
  const profile = useAuthStore((state) => state.profile);

  const isAdmin = profile?.is_admin === true;
  const [userClubs, setUserClubs] = useState<UserClub[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<EventTab>("upcoming");
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const listRef = useRef<FlatList<Event>>(null);

  // Kullanıcının aktif üyelikleri: kulüp etkinliklerini filtrelemek ve yoklama
  // butonunu yalnızca yöneticisi olunan kulüplerde göstermek için tek sorguda
  // okunur. Pasif/reddedilmiş üyelikler servis tarafında elenir.
  useEffect(() => {
    const loadMemberships = async () => {
      if (!user) {
        setUserClubs([]);
        return;
      }

      try {
        setUserClubs(await membershipService.getUserClubs(user.uid));
      } catch (error) {
        // Üyelikler okunamazsa kulüp etkinlikleri ve yönetici aksiyonları
        // gizli kalır; kullanıcı bunu "etkinlik yok" sanmasın.
        setUserClubs([]);
        Alert.alert(
          "Üyelikler Yüklenemedi",
          getErrorMessage(
            error,
            "Kulüp üyelikleriniz alınamadı. Etkinlik listesi eksik görünebilir.",
          ),
        );
      }
    };

    loadMemberships();
  }, [user]);

  const memberClubIdSet = useMemo(() => new Set(userClubs.map((club) => club.id)), [userClubs]);

  // Sistem yöneticisi yoklama alamaz; bu yüzden admin için yönetici kulüp
  // listesi boş bırakılır (admin paneli ayrı ekrandan yönetir).
  const managedClubIds = useMemo(
    () =>
      isAdmin
        ? []
        : userClubs.filter((club) => club.role === CLUB_ROLE.MANAGER).map((club) => club.id),
    [userClubs, isAdmin],
  );

  const isClubManager = managedClubIds.length > 0;
  const managedClubIdSet = useMemo(() => new Set(managedClubIds), [managedClubIds]);

  const fetchEvents = useCallback(async () => {
    try {
      setEvents(await getEvents());
    } catch (error) {
      Alert.alert("Hata", getErrorMessage(error, "Etkinlikler yüklenirken bir hata oluştu."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  const handleDelete = (event: Event) => {
    Alert.alert("Etkinliği Sil", `"${event.baslik}" kalıcı olarak silinecek. Emin misiniz?`, [
      { text: "İptal", style: "cancel" },
      {
        text: "Sil",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteEvent(event.id);
            setEvents((previous) => previous.filter((item) => item.id !== event.id));
            Alert.alert("Başarılı", "Etkinlik silindi.");
          } catch (error) {
            Alert.alert("Hata", getErrorMessage(error, "Etkinlik silinemedi."));
          }
        },
      },
    ]);
  };

  const handleRSVP = async (event: Event) => {
    if (!user) return;

    const katilimcilar = event.katilimcilar || [];
    const isAttending = katilimcilar.includes(user.uid);
    const kontenjan = event.kontenjan ?? null;

    if (!isAttending && kontenjan !== null && katilimcilar.length >= kontenjan) {
      Alert.alert("Kontenjan Dolu", "Maalesef bu etkinliğin kontenjanı dolmuştur.");
      return;
    }

    try {
      if (isAttending) {
        await leaveEvent(event.id, user.uid);
      } else {
        await joinEvent(event.id, user.uid);
      }
      await fetchEvents();
    } catch (error) {
      Alert.alert("Hata", getErrorMessage(error, "İşlem gerçekleştirilemedi."));
    }
  };

  const visibleEvents = useMemo(() => {
    const nowTime = nowMs();

    return events
      .filter((event) => {
        // Taslaklar yalnızca Taslaklar ekranında görünür.
        if (event.status === EVENT_STATUS.DRAFT) return false;

        // Son yayın tarihi geçen etkinlik ana listeden kalkar. Yoklama ve
        // devamsızlık kayıtları yönetim ekranlarında korunmaya devam eder.
        if (isEventExpired(event.bitis_tarihi)) return false;

        // Kulüp etkinlikleri yalnızca o kulübün aktif üyelerine görünür.
        // Kulübe ait olmayan (club_id boş) etkinlikler genel etkinliktir.
        // Sistem yöneticisi tüm kulüpleri yönettiği için filtre dışında tutulur.
        if (event.club_id && !isAdmin && !memberClubIdSet.has(event.club_id)) return false;

        if (event.hedef_kitle === TARGET_AUDIENCE.ALL_ADMINS && !isAdmin) return false;
        if (event.hedef_kitle === TARGET_AUDIENCE.ALL_MANAGERS && !isAdmin && !isClubManager) {
          return false;
        }

        const eventDate = toDate(event.tarih);
        if (!eventDate) return tab === "upcoming";

        return tab === "upcoming" ? eventDate.getTime() >= nowTime : eventDate.getTime() < nowTime;
      })
      .sort((a, b) => {
        const aTime = toDate(a.tarih)?.getTime() ?? 0;
        const bTime = toDate(b.tarih)?.getTime() ?? 0;
        return tab === "upcoming" ? aTime - bTime : bTime - aTime;
      });
  }, [events, tab, isAdmin, isClubManager, memberClubIdSet]);

  // Bildirimden belirli bir etkinliğe gelindiyse doğru sekmeyi aç ve kartı vurgula.
  useEffect(() => {
    if (!focusEventId || events.length === 0) return;

    const target = events.find((event) => event.id === focusEventId);
    if (!target) return;

    const targetDate = toDate(target.tarih);
    setTab(targetDate && targetDate.getTime() < nowMs() ? "past" : "upcoming");
    setFocusedId(focusEventId);
    onFocusConsumed?.();
  }, [focusEventId, events, onFocusConsumed]);

  // Vurgulanan kartı listede görünür hale getir.
  useEffect(() => {
    if (!focusedId) return;

    const index = visibleEvents.findIndex((event) => event.id === focusedId);
    if (index < 0) return;

    const timer = setTimeout(() => {
      listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.15 });
    }, 300);

    return () => clearTimeout(timer);
  }, [focusedId, visibleEvents]);

  const renderEventCard = ({ item }: { item: Event }) => {
    const participants = item.katilimcilar || [];
    const isAttending = participants.includes(user?.uid || "");
    const isClubEvent = !!item.club_id;
    const isFocused = focusedId === item.id;
    const kontenjan = item.kontenjan ?? null;
    const isFull = kontenjan !== null && participants.length >= kontenjan;

    let badgeText = "Genel Etkinlik";
    let badgeBg = "bg-indigo-500/20";
    let badgeTextClr = "text-indigo-600 dark:text-indigo-400";

    if (item.hedef_kitle === TARGET_AUDIENCE.ALL_ADMINS) {
      badgeText = "Admin Özel";
      badgeBg = "bg-rose-500/20";
      badgeTextClr = "text-rose-600 dark:text-rose-400";
    } else if (item.hedef_kitle === TARGET_AUDIENCE.ALL_MANAGERS) {
      badgeText = "Kulüp Yöneticileri";
      badgeBg = "bg-indigo-500/20";
      badgeTextClr = "text-indigo-600 dark:text-indigo-400";
    } else if (isClubEvent) {
      badgeText = item.club_ad || "Kulüp Etkinliği";
      badgeBg = "bg-amber-500/20";
      badgeTextClr = "text-amber-600 dark:text-amber-400";
    }

    return (
      <View
        className={`p-4 rounded-xl mb-3 border ${
          isFocused
            ? "bg-indigo-500/10 border-indigo-400"
            : "bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700"
        }`}
      >
        {isFocused && (
          <View className="self-start px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/40 mb-2">
            <View className="flex-row items-center">
              <AppIcon name="notifications-outline" size={11} tone="accent" />
              <Text className="text-indigo-700 dark:text-indigo-300 text-[10px] font-bold ml-1">
                Bildirimden açıldı
              </Text>
            </View>
          </View>
        )}

        {!!item.gorselUrl && (
          <Image
            source={{ uri: item.gorselUrl }}
            className="w-full h-40 rounded-lg mb-3 bg-slate-200 dark:bg-slate-700"
            resizeMode="cover"
          />
        )}

        <View className="flex-row justify-between items-start mb-2">
          <View className="flex-1 mr-2">
            <View className="flex-row items-center gap-2 mb-1">
              <View className={`px-2 py-0.5 rounded ${badgeBg}`}>
                <Text className={`text-xs font-semibold ${badgeTextClr}`}>{badgeText}</Text>
              </View>
            </View>
            <Text className="text-slate-900 dark:text-white font-bold text-lg">{item.baslik}</Text>
          </View>

          {(!!item.bitis_tarihi || isAdmin) && (
            <View className="items-end gap-2">
              {!!item.bitis_tarihi && (
                <Text className="text-slate-600 dark:text-slate-400 text-[10px] font-semibold text-right">
                  Son yayınlanma: {formatPublishDate(item.bitis_tarihi)}
                </Text>
              )}

              {isAdmin && (
                <View className="flex-row items-center gap-2">
                  <TouchableOpacity
                    onPress={() => navigation?.navigate("EditEventScreen", { eventId: item.id })}
                    className="p-2 bg-slate-200 dark:bg-slate-700 rounded-lg active:opacity-80"
                  >
                    <AppIcon name="create-outline" size={16} />
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => handleDelete(item)}
                    className="p-2 bg-rose-500/20 rounded-lg border border-rose-500/30 active:opacity-80"
                  >
                    <AppIcon name="trash-outline" size={16} tone="danger" />
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}
        </View>

        {!!item.aciklama && (
          <Text className="text-slate-700 dark:text-slate-300 text-sm mb-3">{item.aciklama}</Text>
        )}

        <View className="flex-row items-end justify-between border-t border-slate-300/60 dark:border-slate-700/60 pt-3 mt-1">
          <View className="flex-1 mr-2">
            <View className="flex-row items-center">
              <AppIcon name="calendar-outline" size={12} tone="muted" />
              <Text className="text-slate-600 dark:text-slate-400 text-xs ml-1">
                {formatEventDate(item.tarih)}
              </Text>
            </View>
            <View className="flex-row items-center mt-0.5">
              <AppIcon name="location-outline" size={12} tone="muted" />
              <Text className="text-slate-600 dark:text-slate-400 text-xs ml-1 flex-1">
                {item.konum || "Konum belirtilmedi"}
              </Text>
            </View>
            <View className="flex-row items-center mt-1">
              <AppIcon name="people-outline" size={12} tone="accent" />
              <Text className="text-indigo-700 dark:text-indigo-300 font-medium text-xs ml-1">
                Katılımcı: {participants.length}{" "}
                {kontenjan !== null ? `/ ${kontenjan}` : "(Sınırsız)"}
              </Text>
            </View>
          </View>

          <View className="items-end gap-2">
            {tab === "upcoming" && (
              <TouchableOpacity
                onPress={() => handleRSVP(item)}
                disabled={isFull && !isAttending}
                className={`px-4 py-2 rounded-lg ${
                  isAttending
                    ? "bg-emerald-600"
                    : isFull
                      ? "bg-slate-200 dark:bg-slate-700"
                      : "bg-indigo-600"
                }`}
              >
                <View className="flex-row items-center">
                  <Text
                    className={`text-xs font-bold ${
                      isFull && !isAttending ? "text-slate-700 dark:text-white" : "text-white"
                    }`}
                  >
                    {isAttending ? "Katıldınız" : isFull ? "Kontenjan Dolu" : "Etkinliğe Katıl"}
                  </Text>
                  {isAttending && (
                    <View className="ml-1">
                      <AppIcon name="checkmark-circle-outline" size={14} tone="inverse" />
                    </View>
                  )}
                </View>
              </TouchableOpacity>
            )}

            {item.club_id &&
              managedClubIdSet.has(item.club_id) &&
              item.status !== EVENT_STATUS.CANCELLED && (
                <TouchableOpacity
                  onPress={() =>
                    navigation?.navigate("Attendance", {
                      eventId: item.id,
                      eventTitle: item.baslik,
                    })
                  }
                  className="px-4 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30"
                >
                  <View className="flex-row items-center">
                    <AppIcon name="camera-outline" size={13} tone="success" />
                    <Text className="text-emerald-600 dark:text-emerald-400 text-xs font-bold ml-1">
                      Yoklama Al
                    </Text>
                  </View>
                </TouchableOpacity>
              )}
          </View>
        </View>

        {!!item.createdAt && (
          <View className="items-end mt-2">
            <Text className="text-slate-600 dark:text-slate-500 text-[10px]">
              Oluşturuldu: {formatShortDateTime(item.createdAt)}
            </Text>
          </View>
        )}
      </View>
    );
  };

  return (
    <View className="flex-1 bg-slate-50 dark:bg-slate-900 p-4">
      {isAdmin ? (
        <View className="flex-row items-center gap-3 mb-4">
          <TouchableOpacity
            onPress={() => navigation?.navigate("Drafts")}
            activeOpacity={0.7}
            className="flex-1 flex-row bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 py-3.5 rounded-xl items-center justify-center"
          >
            <View className="mr-1">
              <AppIcon name="clipboard-outline" size={14} />
            </View>
            <Text className="text-slate-800 dark:text-slate-200 font-bold text-xs">Taslaklar</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => navigation?.navigate("CreateEvent")}
            activeOpacity={0.7}
            className="flex-1 bg-indigo-600 py-3.5 rounded-xl items-center justify-center shadow-md"
          >
            <Text className="text-white font-bold text-xs">+ Yeni Etkinlik</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View className="mb-4">
          <Text className="text-2xl font-bold text-slate-900 dark:text-white">Etkinlikler</Text>
          <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5">
            Kulüp etkinliklerini keşfedin ve katılım sağlayın
          </Text>
        </View>
      )}

      <View className="flex-row bg-white dark:bg-slate-800 p-1 rounded-xl mb-4">
        <TouchableOpacity
          onPress={() => setTab("upcoming")}
          className={`flex-1 py-2.5 rounded-lg items-center ${
            tab === "upcoming" ? "bg-indigo-600" : ""
          }`}
        >
          <Text
            className={`font-semibold text-xs ${
              tab === "upcoming" ? "text-white" : "text-slate-600 dark:text-slate-400"
            }`}
          >
            Yaklaşan Etkinlikler
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setTab("past")}
          className={`flex-1 py-2.5 rounded-lg items-center ${
            tab === "past" ? "bg-indigo-600" : ""
          }`}
        >
          <Text
            className={`font-semibold text-xs ${tab === "past" ? "text-white" : "text-slate-600 dark:text-slate-400"}`}
          >
            Etkinlik Geçmişi
          </Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#5C8FD9" className="mt-10" />
      ) : (
        <FlatList
          ref={listRef}
          data={visibleEvents}
          keyExtractor={(item) => item.id}
          renderItem={renderEventCard}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 24 }}
          onScrollToIndexFailed={(info) => {
            setTimeout(() => {
              listRef.current?.scrollToOffset({
                offset: info.averageItemLength * info.index,
                animated: true,
              });
            }, 120);
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor="#5C8FD9"
              onRefresh={() => {
                setRefreshing(true);
                fetchEvents();
              }}
            />
          }
          ListEmptyComponent={
            <View className="items-center justify-center py-16">
              <View className="mb-3">
                <AppIcon name="calendar-outline" size={40} tone="muted" />
              </View>
              <Text className="text-slate-900 dark:text-white font-bold text-base">
                {tab === "upcoming" ? "Yaklaşan etkinlik yok" : "Geçmiş etkinlik yok"}
              </Text>
              <Text className="text-slate-600 dark:text-slate-400 text-xs text-center mt-1">
                {tab === "upcoming"
                  ? "Yeni etkinlikler yayınlandığında burada görünecek."
                  : "Katıldığınız etkinlikler burada listelenecek."}
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}
