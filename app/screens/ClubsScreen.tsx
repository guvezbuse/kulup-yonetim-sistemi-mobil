import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
  Image,
  Alert,
  Modal,
  RefreshControl,
} from "react-native";
import { Card } from "../components/Card";
import { AppIcon } from "../components/AppIcon";
import { clubService } from "../services/clubService";
import { getClubEvents } from "../services/eventService";
import { membershipService, UserClub } from "../services/membershipService";
import { useAuthStore } from "../store/authStore";
import { getErrorMessage } from "../lib/errors";
import { formatShortDateTime, toDate, toMillis } from "../lib/eventDate";
import { CLUB_ROLE, CLUB_STATUS, Club, EVENT_STATUS, Event } from "../types";
import CreateClubModal from "./club-manage/CreateClubModal";

interface ClubsScreenProps {
  onSelectClub: (club: Club) => void;
  onCreateClub?: () => void;
  onManageClub?: (club: Club) => void;
  onOpenAttendance?: (eventId: string, eventTitle: string) => void;
}

type ClubFilter = "all" | "mine" | "active" | "passive";

const DEFAULT_BANNER =
  "https://images.unsplash.com/photo-1523580494863-6f3031224c94?q=80&w=1000&auto=format&fit=crop";

export default function ClubsScreen({
  onSelectClub,
  onManageClub,
  onOpenAttendance,
}: ClubsScreenProps) {
  const user = useAuthStore((state) => state.user);
  const profile = useAuthStore((state) => state.profile);

  const [clubs, setClubs] = useState<Club[]>([]);
  const [myClubs, setMyClubs] = useState<UserClub[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<ClubFilter>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState("");

  // Kulüp Oluşturma Modal Durumu
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  // Yoklama için etkinlik seçim modalı
  const [attendanceClub, setAttendanceClub] = useState<Club | null>(null);
  const [attendanceEvents, setAttendanceEvents] = useState<Event[]>([]);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [attendanceModalVisible, setAttendanceModalVisible] = useState(false);

  // Sistem Yöneticisi (Admin) Kontrolü
  const isSystemAdmin = Boolean(profile?.is_admin);

  // Admin varsayılan olarak aktif kulüpleri görsün; üyeler "Tümü" ile başlasın.
  useEffect(() => {
    setFilter((prev) => {
      if (isSystemAdmin) {
        return prev === "active" || prev === "passive" ? prev : "active";
      }
      return prev === "all" || prev === "mine" ? prev : "all";
    });
  }, [isSystemAdmin]);

  const myClubIds = useMemo(() => new Set(myClubs.map((club) => club.id)), [myClubs]);
  const managedClubIds = useMemo(
    () => new Set(myClubs.filter((club) => club.role === CLUB_ROLE.MANAGER).map((club) => club.id)),
    [myClubs],
  );

  const loadClubs = useCallback(
    async (showSpinner = true) => {
      if (showSpinner) setLoading(true);

      try {
        const [allClubs, userClubs] = await Promise.all([
          clubService.getClubs(isSystemAdmin),
          user?.uid ? membershipService.getUserClubs(user.uid) : Promise.resolve<UserClub[]>([]),
        ]);
        setClubs(allClubs);
        setMyClubs(userClubs);
        setLoadError("");
      } catch (e) {
        console.log("Kulüpler yüklenirken hata oluştu:", e);
        setLoadError(getErrorMessage(e, "Kulüpler yüklenemedi. Bağlantınızı kontrol edin."));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user?.uid, isSystemAdmin],
  );

  useEffect(() => {
    loadClubs();
  }, [loadClubs]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadClubs(false);
  };

  // Pasif kulüpler yalnızca sistem yöneticisine görünür.
  const visibleClubs = useMemo(
    () => (isSystemAdmin ? clubs : clubs.filter((club) => club.durum !== CLUB_STATUS.PASSIVE)),
    [clubs, isSystemAdmin],
  );

  // Admin için filtre "Aktif" / "Pasif"; üyeler için "Tümü" / "Kulüplerim".
  const filteredClubs = useMemo(() => {
    const base =
      filter === "active"
        ? visibleClubs.filter((club) => club.durum !== CLUB_STATUS.PASSIVE)
        : filter === "passive"
          ? visibleClubs.filter((club) => club.durum === CLUB_STATUS.PASSIVE)
          : filter === "mine"
            ? visibleClubs.filter((club) => myClubIds.has(club.id))
            : visibleClubs;
    const q = searchQuery.trim().toLowerCase();

    if (!q) return base;

    return base.filter(
      (club) =>
        club.ad.toLowerCase().includes(q) ||
        (club.aciklama ? club.aciklama.toLowerCase().includes(q) : false),
    );
  }, [visibleClubs, filter, myClubIds, searchQuery]);

  const filterOptions: { key: ClubFilter; label: string }[] = isSystemAdmin
    ? [
        { key: "active", label: "Aktif" },
        { key: "passive", label: "Pasif" },
      ]
    : [
        { key: "all", label: "Tümü" },
        { key: "mine", label: `Kulüplerim (${myClubs.length})` },
      ];

  const handleToggleClubStatus = async (club: Club) => {
    const hedefDurum = club.durum === CLUB_STATUS.ACTIVE ? CLUB_STATUS.PASSIVE : CLUB_STATUS.ACTIVE;
    Alert.alert(
      "Kulüp Durumu Değiştir",
      `"${club.ad}" kulübünü ${hedefDurum.toUpperCase()} yapmak istediğinize emin misiniz?`,
      [
        { text: "İptal", style: "cancel" },
        {
          text: "Evet, Değiştir",
          onPress: async () => {
            try {
              await clubService.toggleClubStatus(club.id, club.durum);
              Alert.alert("Başarılı", "Kulüp durumu güncellendi.");
              loadClubs(false);
            } catch (err) {
              Alert.alert("Hata", getErrorMessage(err, "İşlem gerçekleştirilemedi."));
            }
          },
        },
      ],
    );
  };

  // Kulüp kartından yoklama: yaklaşan etkinlik varsa seçtir, tek etkinlik varsa direkt aç.
  const handleOpenAttendance = async (club: Club) => {
    if (!onOpenAttendance) return;

    setAttendanceClub(club);
    setAttendanceEvents([]);
    setAttendanceModalVisible(true);
    setAttendanceLoading(true);

    try {
      const events = await getClubEvents(club.id);
      const now = Date.now();
      const upcoming = events
        .filter((ev) => {
          // Yoklama yalnızca yayınlanmış etkinlikler için alınır.
          if (ev.status !== EVENT_STATUS.PUBLISHED) return false;
          const eventDate = toDate(ev.tarih);
          return eventDate ? eventDate.getTime() >= now : false;
        })
        .sort((a, b) => toMillis(a.tarih) - toMillis(b.tarih));

      setAttendanceEvents(upcoming);

      // Tek yaklaşan etkinlik varsa kullanıcıyı ekstra seçimle yorma.
      if (upcoming.length === 1) {
        setAttendanceModalVisible(false);
        onOpenAttendance(upcoming[0].id, upcoming[0].baslik);
      }
    } catch (err) {
      Alert.alert("Hata", getErrorMessage(err, "Etkinlikler yüklenemedi."));
      setAttendanceModalVisible(false);
    } finally {
      setAttendanceLoading(false);
    }
  };

  const handleSelectAttendanceEvent = (event: Event) => {
    setAttendanceModalVisible(false);
    onOpenAttendance?.(event.id, event.baslik);
  };

  const renderClubCard = ({ item }: { item: Club }) => {
    const bannerUrl = item.gorselUrl || DEFAULT_BANNER;
    const isMember = myClubIds.has(item.id);
    const isManaged = managedClubIds.has(item.id);
    const canManage = isSystemAdmin || isManaged;

    return (
      <Card className="mb-4 p-0 overflow-hidden border border-slate-900/10 dark:border-white/10 bg-white/80 dark:bg-slate-800/80">
        {/* Kartın gövdesi detaya gider. Aksiyon butonları bu alanın DIŞINDA durur;
            böylece "Yönet"e basınca kartın onPress'i de tetiklenmez. */}
        <TouchableOpacity onPress={() => onSelectClub(item)} activeOpacity={0.8}>
          <View className="h-32 w-full relative">
            <Image source={{ uri: bannerUrl }} className="w-full h-full" resizeMode="cover" />
            {/* Kulüp Durum Rozeti */}
            <View className="absolute top-2 right-2 bg-slate-900/80 px-2 py-1 rounded-md">
              <Text
                className={`text-[10px] font-bold ${
                  item.durum === CLUB_STATUS.PASSIVE
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {item.durum ? item.durum.toUpperCase() : "AKTİF"}
              </Text>
            </View>
          </View>

          <View className="p-4 pb-3">
            <View className="flex-row items-center gap-2 flex-wrap">
              <Text className="text-slate-900 dark:text-white font-bold text-lg">{item.ad}</Text>
              {isManaged && (
                <View className="bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 rounded-md">
                  <Text className="text-amber-300 text-[10px] font-bold">Yönetici</Text>
                </View>
              )}
              {isMember && !isManaged && (
                <View className="bg-indigo-500/20 border border-indigo-500/40 px-2 py-0.5 rounded-md">
                  <Text className="text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                    Üye
                  </Text>
                </View>
              )}
            </View>
            <Text
              className="text-slate-600 dark:text-slate-400 text-xs mt-1 leading-4"
              numberOfLines={2}
            >
              {item.aciklama}
            </Text>
          </View>
        </TouchableOpacity>

        {/* Yönetim / Yoklama aksiyonları */}
        {canManage && (onManageClub || onOpenAttendance || isSystemAdmin) && (
          <View className="flex-row flex-wrap justify-end items-center gap-2 px-4 pb-4 pt-3 border-t border-slate-300/60 dark:border-slate-700/60">
            {isSystemAdmin && (
              <TouchableOpacity
                onPress={() => handleToggleClubStatus(item)}
                className={`px-3 py-1.5 rounded-lg border ${
                  item.durum === CLUB_STATUS.PASSIVE
                    ? "border-emerald-500/50 bg-emerald-950/30"
                    : "border-rose-500/50 bg-rose-950/30"
                }`}
              >
                <Text
                  className={`text-xs font-semibold ${
                    item.durum === CLUB_STATUS.PASSIVE
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {item.durum === CLUB_STATUS.PASSIVE ? "Aktif Et" : "Pasife Al"}
                </Text>
              </TouchableOpacity>
            )}

            {onManageClub && (
              <TouchableOpacity
                onPress={() => onManageClub(item)}
                className="bg-indigo-600 px-3 py-1.5 rounded-lg"
              >
                <View className="flex-row items-center">
                  <AppIcon name="settings-outline" size={14} tone="inverse" />
                  <Text className="text-white text-xs font-semibold ml-1">Yönet</Text>
                </View>
              </TouchableOpacity>
            )}

            {isManaged && onOpenAttendance && (
              <TouchableOpacity
                onPress={() => handleOpenAttendance(item)}
                className="bg-emerald-600 px-3 py-1.5 rounded-lg"
              >
                <View className="flex-row items-center">
                  <AppIcon name="camera-outline" size={14} tone="inverse" />
                  <Text className="text-white text-xs font-semibold ml-1">Yoklama Al</Text>
                </View>
              </TouchableOpacity>
            )}
          </View>
        )}
      </Card>
    );
  };

  return (
    <View className="flex-1 bg-slate-50 dark:bg-slate-900 px-4 pt-4">
      {/* BAŞLIK VE ADMİN YENİ KULÜP EKLEME BUTONU */}
      <View className="flex-row justify-between items-center mb-4">
        <View>
          <Text className="text-2xl font-bold text-slate-900 dark:text-white">Kulüpler</Text>
          <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5">
            Kampüsteki öğrenci kulüplerini keşfedin
          </Text>
        </View>

        {isSystemAdmin && (
          <TouchableOpacity
            onPress={() => setIsCreateModalOpen(true)}
            className="bg-indigo-600 px-3 py-2 rounded-xl flex-row items-center"
            activeOpacity={0.7}
          >
            <Text className="text-white font-bold text-xs">+ Yeni Kulüp</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* ADMIN: AKTİF / PASİF — ÜYE: TÜMÜ / KULÜPLERİM */}
      <View className="flex-row bg-white dark:bg-slate-800 rounded-xl p-1 mb-3 border border-slate-300 dark:border-slate-700">
        {filterOptions.map((option) => {
          const isActive = filter === option.key;
          return (
            <TouchableOpacity
              key={option.key}
              onPress={() => setFilter(option.key)}
              activeOpacity={0.8}
              className={`flex-1 py-2 rounded-lg items-center ${
                isActive ? "bg-indigo-600" : "bg-transparent"
              }`}
            >
              <Text
                className={`text-xs font-bold ${isActive ? "text-white" : "text-slate-600 dark:text-slate-400"}`}
              >
                {option.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* ARAMA ÇUBUĞU */}
      <View className="mb-4">
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Kulüp adı veya açıklama ara..."
          placeholderTextColor="#8496B4"
          className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs"
        />
      </View>

      {!!loadError && (
        <View className="mb-4 bg-rose-500/10 border border-rose-500/35 rounded-xl p-3">
          <View className="flex-row items-center">
            <AppIcon name="alert-circle-outline" size={15} tone="danger" />
            <Text className="text-rose-600 dark:text-rose-400 font-bold text-xs ml-1.5">
              Kulüpler yüklenemedi
            </Text>
          </View>
          <Text className="text-slate-700 dark:text-slate-300 text-[11px] mt-1 leading-4">
            {loadError}
          </Text>
          <TouchableOpacity
            onPress={() => loadClubs()}
            activeOpacity={0.8}
            className="mt-2.5 self-start bg-rose-500/15 border border-rose-500/40 px-3 py-1.5 rounded-lg"
          >
            <Text className="text-rose-600 dark:text-rose-400 text-[11px] font-bold">
              Tekrar Dene
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* KULÜPLER LİSTESİ */}
      {loading ? (
        <View className="flex-1 justify-center items-center">
          <ActivityIndicator size="large" color="#5C8FD9" />
        </View>
      ) : (
        <FlatList
          data={filteredClubs}
          keyExtractor={(item) => item.id}
          renderItem={renderClubCard}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 24 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#5C8FD9" />
          }
          ListEmptyComponent={
            <View className="items-center justify-center py-10">
              <Text className="text-slate-600 dark:text-slate-400 text-sm text-center">
                {searchQuery.trim()
                  ? "Aramanıza uygun kulüp bulunamadı."
                  : filter === "mine"
                    ? 'Henüz bir kulübe üye değilsiniz. "Tümü" sekmesinden kulüpleri keşfedebilirsiniz.'
                    : filter === "active"
                      ? "Aktif kulüp bulunmuyor."
                      : filter === "passive"
                        ? "Pasif kulüp bulunmuyor."
                        : "Henüz kulüp bulunmuyor."}
              </Text>
            </View>
          }
        />
      )}

      {/* YOKLAMA ETKİNLİK SEÇİM MODALI */}
      <Modal visible={attendanceModalVisible} transparent animationType="fade">
        <View className="flex-1 bg-black/75 justify-center px-4">
          <View className="bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-300 dark:border-slate-700 max-h-[80%]">
            <View className="flex-row justify-between items-center mb-1">
              <View className="flex-row items-center flex-1 mr-2">
                <AppIcon name="camera-outline" size={16} />
                <Text
                  className="text-slate-900 dark:text-white font-bold text-sm ml-1 flex-1"
                  numberOfLines={1}
                >
                  Yoklama Al
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setAttendanceModalVisible(false)}
                className="bg-slate-200 dark:bg-slate-700 p-1.5 rounded-full"
              >
                <AppIcon name="close" size={16} tone="muted" />
              </TouchableOpacity>
            </View>
            <Text className="text-slate-600 dark:text-slate-400 text-[11px] mb-3" numberOfLines={1}>
              {attendanceClub?.ad}
            </Text>

            {attendanceLoading ? (
              <ActivityIndicator color="#10b981" className="py-6" />
            ) : attendanceEvents.length === 0 ? (
              <Text className="text-slate-600 dark:text-slate-400 text-xs text-center py-6">
                Bu kulübe ait yaklaşan bir etkinlik bulunmuyor.
              </Text>
            ) : (
              <FlatList
                data={attendanceEvents}
                keyExtractor={(item) => item.id}
                showsVerticalScrollIndicator={false}
                style={{ maxHeight: 320 }}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    onPress={() => handleSelectAttendanceEvent(item)}
                    activeOpacity={0.8}
                    className="bg-slate-50 dark:bg-slate-900 p-3 rounded-xl mb-2 border border-slate-300 dark:border-slate-700"
                  >
                    <Text className="text-slate-900 dark:text-white font-bold text-xs">
                      {item.baslik}
                    </Text>
                    <View className="flex-row items-center mt-1">
                      <AppIcon name="calendar-outline" size={12} tone="muted" />
                      <Text className="text-slate-600 dark:text-slate-400 text-[10px] ml-1">
                        {formatShortDateTime(item.tarih)}
                      </Text>
                      {!!item.konum && (
                        <>
                          <Text className="text-slate-600 dark:text-slate-400 text-[10px] mx-1">
                            ·
                          </Text>
                          <AppIcon name="location-outline" size={12} tone="muted" />
                          <Text
                            className="text-slate-600 dark:text-slate-400 text-[10px] ml-1 flex-1"
                            numberOfLines={1}
                          >
                            {item.konum}
                          </Text>
                        </>
                      )}
                    </View>
                  </TouchableOpacity>
                )}
              />
            )}
          </View>
        </View>
      </Modal>

      {/* KULÜP OLUŞTURMA MODALI */}
      <CreateClubModal
        visible={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={() => loadClubs(false)}
      />
    </View>
  );
}
