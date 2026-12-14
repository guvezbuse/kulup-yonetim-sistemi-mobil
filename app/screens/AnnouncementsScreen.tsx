import React, { useRef, useState, useEffect, useMemo } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Image,
  BackHandler,
  TextInput,
} from "react-native";
import { announcementService, AnnouncementItem } from "../services/announcementService";
import { ANNOUNCEMENT_SCOPE, TARGET_AUDIENCE } from "../types";
import { useAuthStore } from "../store/authStore";
import AnnouncementDetailView from "../components/AnnouncementDetailView";
import { AppIcon } from "../components/AppIcon";
import OptionPickerModal from "../components/OptionPickerModal";
import DateRangePickerModal from "../components/DateRangePickerModal";
import CreateAnnouncementModal from "./admin/CreateAnnouncementModal";
import EditAnnouncementModal from "./admin/EditAnnouncementModal";

interface AnnouncementsScreenProps {
  onBack?: () => void;
  // Bildirimden gelindiğinde ilgili duyuru kartına odaklanmak için.
  focusAnnouncementId?: string;
  onFocusConsumed?: () => void;
}

type AnnouncementFilter = "all" | "system" | `club:${string}`;

const DAY_MS = 24 * 60 * 60 * 1000;

const normalizeText = (value?: string | null): string => (value || "").toLocaleLowerCase("tr-TR");

const formatFilterDate = (ms: number): string =>
  new Date(ms).toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

export default function AnnouncementsScreen({
  onBack,
  focusAnnouncementId,
  onFocusConsumed,
}: AnnouncementsScreenProps) {
  const user = useAuthStore((state) => state.user);
  const profile = useAuthStore((state) => state.profile);

  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<AnnouncementItem | null>(null);
  const listRef = useRef<FlatList<AnnouncementItem>>(null);
  const countedViewIds = useRef<Set<string>>(new Set());

  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<AnnouncementFilter>("all");
  const [rangeStart, setRangeStart] = useState<number | null>(null);
  const [rangeEnd, setRangeEnd] = useState<number | null>(null);
  const [typePickerOpen, setTypePickerOpen] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState<AnnouncementItem | null>(null);

  const isSystemAdmin = Boolean(profile?.is_admin);

  const loadAnnouncements = async () => {
    if (!user) {
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setLoading(true);
      const data = await announcementService.getAnnouncementsForUser(user.uid, isSystemAdmin);
      setAnnouncements(data || []);
    } catch (err) {
      console.log("Duyuruları yükleme hatası:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadAnnouncements();
  }, [user?.uid]);

  // Duyuru detayı açıkken telefonun geri tuşu listeye döner.
  useEffect(() => {
    if (!selectedAnnouncement) return;

    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setSelectedAnnouncement(null);
      return true;
    });
    return () => sub.remove();
  }, [selectedAnnouncement]);

  // Bildirimden belirli bir duyuruya gelindiyse kartı vurgula.
  // Arama/filtre kartı gizlemesin diye önce varsayılan görünüme dönülür.
  useEffect(() => {
    if (!focusAnnouncementId || announcements.length === 0) return;
    if (!announcements.some((item) => item.id === focusAnnouncementId)) return;

    setSearchQuery("");
    setActiveFilter("all");
    setRangeStart(null);
    setRangeEnd(null);
    setTypePickerOpen(false);
    setDatePickerOpen(false);
    setFocusedId(focusAnnouncementId);
    onFocusConsumed?.();
  }, [focusAnnouncementId, announcements, onFocusConsumed]);

  // Filtre çipleri: "Üniversite Geneli" ve kullanıcının gördüğü kulüpler.
  const clubFilters = useMemo(() => {
    const map = new Map<string, string>();
    announcements.forEach((item) => {
      if (item.kapsam === ANNOUNCEMENT_SCOPE.CLUB && item.club_id) {
        map.set(item.club_id, item.club_ad || "Kulüp");
      }
    });
    return Array.from(map, ([id, label]) => ({ id, label }));
  }, [announcements]);

  const filteredAnnouncements = useMemo(() => {
    const term = normalizeText(searchQuery.trim());
    const rangeEndMs = rangeStart == null ? null : (rangeEnd ?? rangeStart) + DAY_MS - 1;

    return announcements.filter((item) => {
      if (activeFilter === "system" && item.kapsam !== ANNOUNCEMENT_SCOPE.SYSTEM) {
        return false;
      }

      if (activeFilter.startsWith("club:")) {
        const clubId = activeFilter.slice("club:".length);
        if (item.club_id !== clubId) return false;
      }

      if (rangeStart != null) {
        const itemMs = new Date(item.tarih).getTime();
        if (isNaN(itemMs) || itemMs < rangeStart || itemMs > (rangeEndMs as number)) {
          return false;
        }
      }

      if (!term) return true;

      return [item.baslik, item.icerik, item.club_ad, item.yayinlayan_ad].some((value) =>
        normalizeText(value).includes(term),
      );
    });
  }, [announcements, activeFilter, rangeStart, rangeEnd, searchQuery]);

  const hasActiveFilter =
    activeFilter !== "all" || rangeStart != null || searchQuery.trim().length > 0;

  const clearFilters = () => {
    setSearchQuery("");
    setActiveFilter("all");
    setRangeStart(null);
    setRangeEnd(null);
  };

  const typeLabel = useMemo(() => {
    if (activeFilter === "all") return "Tüm Türler";
    if (activeFilter === "system") return "Üniversite Geneli";

    const clubId = activeFilter.slice("club:".length);
    return clubFilters.find((club) => club.id === clubId)?.label ?? "Kulüp";
  }, [activeFilter, clubFilters]);

  const dateLabel =
    rangeStart == null
      ? "Tüm Zamanlar"
      : rangeEnd == null || rangeEnd === rangeStart
        ? formatFilterDate(rangeStart)
        : `${formatFilterDate(rangeStart)} - ${formatFilterDate(rangeEnd)}`;

  const typeOptions = useMemo(
    () => [
      { value: "all", label: "Tüm Türler" },
      { value: "system", label: "Üniversite Geneli" },
      ...clubFilters.map((club) => ({ value: `club:${club.id}`, label: club.label })),
    ],
    [clubFilters],
  );

  // Vurgulanan duyuru kartını listeye getir.
  useEffect(() => {
    if (!focusedId) return;

    const index = filteredAnnouncements.findIndex((item) => item.id === focusedId);
    if (index < 0) return;

    const timer = setTimeout(() => {
      listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.15 });
    }, 300);

    return () => clearTimeout(timer);
  }, [focusedId, filteredAnnouncements]);

  const handleDeleteAnnouncement = (id: string, baslik: string) => {
    Alert.alert("Duyuruyu Sil", `"${baslik}" duyurusunu silmek istediğinizden emin misiniz?`, [
      { text: "Vazgeç", style: "cancel" },
      {
        text: "Sil",
        style: "destructive",
        onPress: async () => {
          try {
            await announcementService.deleteAnnouncement(id);
            loadAnnouncements();
          } catch (err) {
            Alert.alert("Hata", "Duyuru silinirken bir sorun oluştu.");
          }
        },
      },
    ]);
  };

  const handleOpenAnnouncement = (item: AnnouncementItem) => {
    setSelectedAnnouncement(item);

    // Görüntüleme yalnızca kulüp duyurularında ve detay açıldığında sayılır.
    // Aynı oturumda aynı duyuru tekrar açılsa da ikinci kez yazılmaz.
    if (
      !user ||
      item.kapsam !== ANNOUNCEMENT_SCOPE.CLUB ||
      (item.goruntulenme_uids ?? []).includes(user.uid) ||
      countedViewIds.current.has(item.id)
    ) {
      return;
    }

    void announcementService
      .markAnnouncementViewed(item.id, user.uid)
      .then(() => {
        countedViewIds.current.add(item.id);
        // Liste yeniden yüklenene kadar sayaç yerelde de güncel kalsın.
        setAnnouncements((prev) =>
          prev.map((a) =>
            a.id === item.id
              ? {
                  ...a,
                  goruntulenme_uids: Array.from(
                    new Set([...(a.goruntulenme_uids ?? []), user.uid]),
                  ),
                }
              : a,
          ),
        );
      })
      .catch((err) => {
        console.log("Duyuru görüntüleme kaydı yazılamadı:", err);
        if (__DEV__) {
          Alert.alert(
            "Görüntüleme kaydedilemedi",
            "Duyuru güncelleme kuralı yayınlanmamış olabilir. firestore.rules dosyasını Firebase Console'a yayınlayın.",
          );
        }
      });
  };

  // Kartlarda içeriğin ilk 150 karakteri gösterilir.
  const buildPreview = (value: string, limit = 150): string => {
    const text = (value || "").replace(/\s+/g, " ").trim();
    return text.length > limit ? `${text.slice(0, limit).trimEnd()}…` : text;
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "";
    try {
      const date = new Date(dateStr);
      return date.toLocaleDateString("tr-TR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "";
    }
  };

  // 4 ÇEŞİT ETİKET RENDERER
  const renderAnnouncementTag = (item: AnnouncementItem) => {
    // 1. Kulüp Duyurusu ise -> Kulüp Adı
    if (item.kapsam === ANNOUNCEMENT_SCOPE.CLUB) {
      return (
        <View className="bg-indigo-500/20 px-2 py-0.5 rounded border border-indigo-500/30">
          <Text className="text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
            {item.club_ad || "Kulüp Duyurusu"}
          </Text>
        </View>
      );
    }

    // 2. Sistem Duyuruları Hedef Kitleye Göre
    if (item.hedef_kitle === TARGET_AUDIENCE.ALL_MANAGERS) {
      return (
        <View className="bg-amber-500/20 px-2 py-0.5 rounded border border-amber-500/30">
          <View className="flex-row items-center">
            <AppIcon name="shield-checkmark-outline" size={11} tone="warning" />
            <Text className="text-amber-300 text-[10px] font-bold ml-1">Yöneticiler</Text>
          </View>
        </View>
      );
    }

    if (item.hedef_kitle === TARGET_AUDIENCE.ALL_ADMINS) {
      return (
        <View className="bg-indigo-500/20 px-2 py-0.5 rounded border border-indigo-500/30">
          <View className="flex-row items-center">
            <AppIcon name="key-outline" size={11} tone="accent" />
            <Text className="text-indigo-700 dark:text-indigo-300 text-[10px] font-bold ml-1">
              Adminler
            </Text>
          </View>
        </View>
      );
    }

    // Varsayılan / tum_uyeler
    return (
      <View className="bg-emerald-500/20 px-2 py-0.5 rounded border border-emerald-500/30">
        <View className="flex-row items-center">
          <AppIcon name="megaphone-outline" size={11} tone="success" />
          <Text className="text-emerald-700 dark:text-emerald-300 text-[10px] font-bold ml-1">
            Üyeler
          </Text>
        </View>
      </View>
    );
  };

  // Duyuru detayı açıkken liste yerine tam içerik gösterilir.
  if (selectedAnnouncement) {
    return (
      <AnnouncementDetailView
        announcement={selectedAnnouncement}
        onBack={() => setSelectedAnnouncement(null)}
      />
    );
  }

  const renderAnnouncementCard = ({ item }: { item: AnnouncementItem }) => (
    <View
      className={`rounded-xl mb-3 border ${
        focusedId === item.id
          ? "bg-indigo-500/10 border-indigo-400"
          : "bg-white dark:bg-slate-800 border-slate-300/60 dark:border-slate-700/60"
      }`}
    >
      <View className="p-4">
        {focusedId === item.id && (
          <View className="self-start px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/40 mb-2">
            <View className="flex-row items-center">
              <AppIcon name="notifications-outline" size={11} tone="accent" />
              <Text className="text-indigo-700 dark:text-indigo-300 text-[10px] font-bold ml-1">
                Bildirimden açıldı
              </Text>
            </View>
          </View>
        )}

        {/* Üst satır: hedef kitle etiketi solda; yayın bitiş tarihi ve
            admin aksiyonları sağda. Bitiş tarihi yoksa yazı gösterilmez. */}
        <View className="flex-row items-start justify-between mb-2">
          <View className="flex-row flex-wrap items-center gap-2 flex-1 mr-2">
            {renderAnnouncementTag(item)}
          </View>

          <View className="items-end gap-1.5">
            {item.bitis_tarihi && (
              <Text className="text-slate-600 dark:text-slate-400 text-[10px] font-semibold">
                Son yayınlanma: {formatFilterDate(new Date(item.bitis_tarihi).getTime())}
              </Text>
            )}

            {isSystemAdmin && (
              <View className="flex-row items-center gap-1.5">
                <TouchableOpacity
                  onPress={() => setEditingAnnouncement(item)}
                  className="bg-amber-500/20 p-1.5 rounded-lg border border-amber-500/30"
                >
                  <AppIcon name="create-outline" size={16} tone="warning" />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => handleDeleteAnnouncement(item.id, item.baslik)}
                  className="bg-red-500/20 p-1.5 rounded-lg border border-red-500/30"
                >
                  <AppIcon name="trash-outline" size={16} tone="danger" />
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>

        {/* Kart gövdesi tıklanınca tam içerik açılır. */}
        <TouchableOpacity
          onPress={() => handleOpenAnnouncement(item)}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={`${item.baslik} duyurusunu aç`}
        >
          <Text className="text-slate-900 dark:text-white font-bold text-base">{item.baslik}</Text>

          <Text className="text-slate-700 dark:text-slate-300 text-xs leading-5 mt-1.5">
            {buildPreview(item.icerik)}
          </Text>

          {item.gorselUrl && (
            <Image
              source={{ uri: item.gorselUrl }}
              className="w-full h-32 rounded-xl bg-slate-200 dark:bg-slate-700 mt-2"
              resizeMode="cover"
            />
          )}

          <View className="flex-row items-center justify-between gap-2 mt-2">
            {item.tarih ? (
              <Text className="text-slate-600 dark:text-slate-500 text-[10px] flex-1">
                {formatDate(item.tarih)}
              </Text>
            ) : (
              <View className="flex-1" />
            )}
            <View className="flex-row items-center">
              <Text className="text-indigo-700 dark:text-indigo-300 text-[11px] font-bold mr-1">
                Devamını oku
              </Text>
              <AppIcon name="chevron-forward" size={16} tone="muted" />
            </View>
          </View>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <View className="flex-1 bg-slate-50 dark:bg-slate-900 px-4 pt-4">
      <View className="flex-row items-center justify-between mb-3">
        <View>
          <Text className="text-2xl font-bold text-slate-900 dark:text-white">Duyurular</Text>
          <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5">
            Kampüs ve kulüp duyurularını takip edin
          </Text>
        </View>

        {isSystemAdmin && (
          <TouchableOpacity
            onPress={() => setIsCreateModalOpen(true)}
            className="bg-indigo-600 px-3 py-2 rounded-xl flex-row items-center"
            activeOpacity={0.7}
          >
            <Text className="text-white font-bold text-xs">+ Yeni Duyuru</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Arama çubuğu */}
      <View className="flex-row items-center bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 mb-3">
        <View className="mr-2">
          <AppIcon name="search-outline" size={16} tone="muted" />
        </View>
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Duyuru başlığı veya içeriğinde ara"
          placeholderTextColor="#8496B4"
          returnKeyType="search"
          className="flex-1 text-slate-900 dark:text-white text-sm py-2.5"
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity
            onPress={() => setSearchQuery("")}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Aramayı temizle"
          >
            <AppIcon name="close" size={16} tone="muted" />
          </TouchableOpacity>
        )}
      </View>

      {/* Filtreler: açılabilir tür listesi ve takvimden tarih aralığı */}
      <View className="flex-row gap-2 mb-2">
        <TouchableOpacity
          onPress={() => setTypePickerOpen(true)}
          activeOpacity={0.8}
          className="flex-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5"
        >
          <Text className="text-slate-600 dark:text-slate-500 text-[10px] font-bold uppercase">
            Tür
          </Text>
          <View className="flex-row items-center justify-between mt-1">
            <Text
              className="text-slate-900 dark:text-white text-xs font-semibold flex-1 mr-1"
              numberOfLines={1}
            >
              {typeLabel}
            </Text>
            <AppIcon name="chevron-down" size={14} tone="muted" />
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setDatePickerOpen(true)}
          activeOpacity={0.8}
          className="flex-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5"
        >
          <Text className="text-slate-600 dark:text-slate-500 text-[10px] font-bold uppercase">
            Tarih
          </Text>
          <View className="flex-row items-center justify-between mt-1">
            <Text
              className="text-slate-900 dark:text-white text-xs font-semibold flex-1 mr-1"
              numberOfLines={1}
            >
              {dateLabel}
            </Text>
            <AppIcon name="chevron-down" size={14} tone="muted" />
          </View>
        </TouchableOpacity>
      </View>

      {hasActiveFilter && (
        <TouchableOpacity onPress={clearFilters} activeOpacity={0.7} className="self-end mb-2">
          <Text className="text-indigo-600 dark:text-indigo-400 text-[11px] font-bold">
            Filtreleri Temizle
          </Text>
        </TouchableOpacity>
      )}

      {loading ? (
        <ActivityIndicator color="#5C8FD9" size="large" className="mt-8" />
      ) : announcements.length === 0 ? (
        <View className="flex-1 justify-center items-center">
          <Text className="text-slate-600 dark:text-slate-400 text-sm">
            Henüz yayınlanmış bir duyuru bulunmuyor.
          </Text>
        </View>
      ) : filteredAnnouncements.length === 0 ? (
        <View className="flex-1 justify-center items-center px-6">
          <Text className="text-slate-600 dark:text-slate-400 text-sm text-center">
            Arama ve filtrelere uygun duyuru bulunamadı.
          </Text>
          {hasActiveFilter && (
            <TouchableOpacity
              onPress={clearFilters}
              activeOpacity={0.8}
              className="mt-3 bg-indigo-600 px-4 py-2 rounded-xl"
            >
              <Text className="text-white text-xs font-bold">Filtreleri Temizle</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={filteredAnnouncements}
          keyExtractor={(item) => item.id}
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
              onRefresh={() => {
                setRefreshing(true);
                loadAnnouncements();
              }}
              tintColor="#5C8FD9"
            />
          }
          renderItem={renderAnnouncementCard}
        />
      )}

      <OptionPickerModal
        visible={typePickerOpen}
        title="Duyuru Türü"
        options={typeOptions}
        selectedValue={activeFilter}
        onSelect={(value) => setActiveFilter(value as AnnouncementFilter)}
        onClose={() => setTypePickerOpen(false)}
      />

      <DateRangePickerModal
        visible={datePickerOpen}
        initialStart={rangeStart}
        initialEnd={rangeEnd}
        onClose={() => setDatePickerOpen(false)}
        onApply={(start, end) => {
          setRangeStart(start);
          setRangeEnd(end);
          setDatePickerOpen(false);
        }}
        onClear={() => {
          setRangeStart(null);
          setRangeEnd(null);
        }}
      />

      <CreateAnnouncementModal
        visible={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={() => loadAnnouncements()}
      />

      <EditAnnouncementModal
        visible={Boolean(editingAnnouncement)}
        announcement={editingAnnouncement}
        onClose={() => setEditingAnnouncement(null)}
        onSuccess={() => loadAnnouncements()}
      />
    </View>
  );
}
