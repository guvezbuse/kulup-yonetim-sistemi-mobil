import React, { useEffect, useMemo, useRef, useState } from "react";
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
import {
  announcementService,
  AnnouncementItem,
  isAnnouncementExpired,
} from "../../services/announcementService";
import { useAuthStore } from "../../store/authStore";
import { ANNOUNCEMENT_SCOPE } from "../../types";
import AnnouncementDetailView from "../../components/AnnouncementDetailView";
import { AppIcon } from "../../components/AppIcon";
import CreateClubAnnouncementModal from "./CreateClubAnnouncementModal";
import EditAnnouncementModal from "../admin/EditAnnouncementModal";

interface ClubAnnounceManageScreenProps {
  clubId: string;
  clubName: string;
  onBack?: () => void;
  // Sistem yöneticisi (kulübün yöneticisi değil) için salt görüntüleme modu.
  // Şartname: kulüp duyurusu yayınlama Admin ✘ / Yönetici ✔
  isAdminView?: boolean;
}

export default function ClubAnnounceManageScreen({
  clubId,
  clubName,
  onBack,
  isAdminView = false,
}: ClubAnnounceManageScreenProps) {
  const user = useAuthStore((state) => state.user);

  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<AnnouncementItem | null>(null);
  const countedViewIds = useRef<Set<string>>(new Set());

  // Modallar
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState<AnnouncementItem | null>(null);

  // Kulübe ait duyuruları yükle
  const loadClubAnnouncements = async (showSpinner = true) => {
    if (!user || !clubId) {
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      if (showSpinner) setLoading(true);
      // Tüm duyuruları çek ve bu kulübe ait olanları filtrele.
      // Yönetici görünümünde süresi dolan duyurular da arşivde görünür.
      // Görüntüleme sayıları kullanıcı belgelerindeki yedek kayıtlarla birleştirilir.
      const allAnnouncements = await announcementService.getAnnouncementsForUser(
        user.uid,
        true,
        true,
      );
      const filtered = allAnnouncements.filter((item) => item.club_id === clubId);
      setAnnouncements(filtered);
    } catch (err) {
      console.log("Kulüp duyuruları yüklenirken hata oluştu:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Kulüp duyuruları canlı dinlenir; bir kullanıcı duyuruyu açtığında
  // sayaç yeniden yükleme gerekmeden artar.
  useEffect(() => {
    if (!user?.uid || !clubId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubscribe = announcementService.subscribeToClubAnnouncements(
      clubId,
      (items) => {
        setAnnouncements(items);
        setLoading(false);
        setRefreshing(false);
      },
      (error) => {
        console.log("Kulüp duyuruları canlı dinlenemedi:", error);
        setLoading(false);
        setRefreshing(false);
      },
    );

    return unsubscribe;
  }, [clubId, user?.uid]);

  // Canlı sayaç güncellendiğinde açık detaydaki bilgiler de tazelenir.
  useEffect(() => {
    setSelectedAnnouncement((prev) => {
      if (!prev) return prev;
      return announcements.find((item) => item.id === prev.id) ?? prev;
    });
  }, [announcements]);

  // Duyuru detayı açıkken telefonun geri tuşu listeye döner.
  useEffect(() => {
    if (!selectedAnnouncement) return;

    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setSelectedAnnouncement(null);
      return true;
    });
    return () => sub.remove();
  }, [selectedAnnouncement]);

  // Duyuru Silme İşlemi
  const handleDeleteAnnouncement = (id: string, baslik: string) => {
    Alert.alert("Duyuruyu Sil", `"${baslik}" duyurusunu silmek istediğinizden emin misiniz?`, [
      { text: "Vazgeç", style: "cancel" },
      {
        text: "Sil",
        style: "destructive",
        onPress: async () => {
          try {
            await announcementService.deleteAnnouncement(id);
            loadClubAnnouncements();
          } catch (err) {
            Alert.alert("Hata", "Duyuru silinirken bir sorun oluştu.");
          }
        },
      },
    ]);
  };

  // Duyuru detayı açıldığında görüntüleme kaydı yazılır.
  const handleOpenAnnouncement = (item: AnnouncementItem) => {
    setSelectedAnnouncement(item);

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
        const withUid = (a: AnnouncementItem): AnnouncementItem =>
          a.id === item.id
            ? {
                ...a,
                goruntulenme_uids: Array.from(new Set([...(a.goruntulenme_uids ?? []), user.uid])),
              }
            : a;

        setAnnouncements((prev) => prev.map(withUid));
        setSelectedAnnouncement((prev) => (prev ? withUid(prev) : prev));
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

  // Kartın sağ üstünde gösterilen kısa tarih (GG.AA.YYYY).
  const formatShortDate = (dateStr?: string) => {
    if (!dateStr) return "";
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return "";
    return date.toLocaleDateString("tr-TR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  };

  // Kartlarda içeriğin ilk 150 karakteri gösterilir.
  const buildPreview = (value: string, limit = 150): string => {
    const text = (value || "").replace(/\s+/g, " ").trim();
    return text.length > limit ? `${text.slice(0, limit).trimEnd()}…` : text;
  };

  // Arama yalnızca başlık ve içerik üzerinde çalışır.
  const filteredAnnouncements = useMemo(() => {
    const term = searchQuery.trim().toLocaleLowerCase("tr-TR");
    if (!term) return announcements;

    return announcements.filter((item) =>
      [item.baslik, item.icerik].some((value) =>
        (value || "").toLocaleLowerCase("tr-TR").includes(term),
      ),
    );
  }, [announcements, searchQuery]);

  const renderAnnouncementCard = ({ item }: { item: AnnouncementItem }) => {
    const isExpired = isAnnouncementExpired(item.bitis_tarihi);
    const viewerCount = item.goruntulenme_uids?.length ?? 0;

    return (
      <View className="p-4 rounded-xl mb-3 border bg-white dark:bg-slate-800 border-slate-300/60 dark:border-slate-700/60">
        {/* Üst satır: yayın durumu solda; son yayın tarihi ve işlemler sağda. */}
        <View className="flex-row items-start justify-between mb-2">
          <View className="flex-row flex-wrap items-center gap-2 flex-1 mr-2">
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
          </View>

          <View className="items-end gap-1.5">
            {!!item.bitis_tarihi && (
              <Text className="text-slate-600 dark:text-slate-400 text-[10px] font-semibold text-right">
                Son yayınlanma: {formatShortDate(item.bitis_tarihi)}
              </Text>
            )}

            {!isAdminView && (
              <View className="flex-row items-center gap-1.5">
                <TouchableOpacity
                  onPress={() => setEditingAnnouncement(item)}
                  className="bg-amber-500/20 p-1.5 rounded-lg border border-amber-500/30"
                >
                  <AppIcon name="create-outline" size={16} />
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

          <Text className="text-slate-700 dark:text-slate-300 text-xs leading-5 mt-1">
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
            <View className="flex-row items-center flex-1">
              <AppIcon name="eye-outline" size={14} tone="muted" />
              <Text className="text-slate-600 dark:text-slate-400 text-[10px] ml-1 flex-1">
                {viewerCount > 0 ? `${viewerCount} kişi görüntüledi` : "Henüz görüntülenmedi"}
              </Text>
            </View>
            <View className="flex-row items-center">
              <Text className="text-indigo-700 dark:text-indigo-300 text-[11px] font-bold">
                Devamını oku
              </Text>
              <AppIcon name="chevron-forward" size={16} tone="muted" />
            </View>
          </View>

          {!!item.tarih && (
            <Text className="text-slate-600 dark:text-slate-500 text-[10px] mt-1 text-right">
              Yayınlandı: {formatDate(item.tarih)}
            </Text>
          )}
        </TouchableOpacity>
      </View>
    );
  };

  // Duyuru detayı açıkken liste yerine tam içerik gösterilir.
  if (selectedAnnouncement) {
    return (
      <AnnouncementDetailView
        announcement={selectedAnnouncement}
        onBack={() => setSelectedAnnouncement(null)}
        showViewCount
      />
    );
  }

  return (
    <View className="flex-1 bg-slate-50 dark:bg-slate-900 px-4 pt-4">
      {/* ÜST BAR VE YENİ DUYURU BUTONU */}
      <View className="flex-row items-center justify-between mb-3">
        <View className="flex-1 mr-2">
          <Text className="text-xl font-bold text-slate-900 dark:text-white">Kulüp Duyuruları</Text>
          <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5">
            {clubName} duyurularını yönetin
          </Text>
        </View>

        {!isAdminView && (
          <TouchableOpacity
            onPress={() => setIsCreateModalOpen(true)}
            className="bg-indigo-600 px-3 py-2 rounded-xl flex-row items-center"
            activeOpacity={0.7}
          >
            <AppIcon name="add-circle-outline" size={14} tone="inverse" />
            <Text className="text-white font-bold text-xs ml-1.5">Yeni Duyuru</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* ARAMA ÇUBUĞU */}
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
            <AppIcon name="close" size={18} tone="muted" />
          </TouchableOpacity>
        )}
      </View>

      {isAdminView && (
        <View className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 mb-3">
          <View className="flex-row items-center">
            <AppIcon name="shield-checkmark-outline" size={14} tone="warning" />
            <Text className="text-amber-600 dark:text-amber-400 text-[11px] font-bold ml-1.5">
              Salt Görüntüleme
            </Text>
          </View>
          <Text className="text-slate-600 dark:text-slate-400 text-[11px] mt-1 leading-4">
            Sistem yöneticisi olarak kulüp duyurusu oluşturamaz, düzenleyemez veya silemezsiniz.
          </Text>
        </View>
      )}

      {/* ESKİ VE MEVCUT DUYURULAR LİSTESİ */}
      {loading ? (
        <ActivityIndicator color="#5C8FD9" size="large" className="mt-8" />
      ) : (
        <FlatList
          data={filteredAnnouncements}
          keyExtractor={(item) => item.id || Math.random().toString()}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 24 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadClubAnnouncements(false);
              }}
              tintColor="#5C8FD9"
            />
          }
          renderItem={renderAnnouncementCard}
          ListEmptyComponent={
            <View className="items-center justify-center py-16">
              <View className="mb-2">
                <AppIcon name="megaphone-outline" size={40} tone="muted" />
              </View>
              <Text className="text-slate-600 dark:text-slate-400 text-sm text-center">
                {searchQuery.trim()
                  ? "Aramanızla eşleşen duyuru bulunamadı."
                  : "Bu kulübe ait henüz duyuru yayınlanmamış."}
              </Text>
            </View>
          }
        />
      )}

      {/* YENİ KULÜP DUYURUSU OLUŞTURMA MODALI */}
      {!isAdminView && (
        <>
          <CreateClubAnnouncementModal
            visible={isCreateModalOpen}
            clubId={clubId}
            clubName={clubName}
            onClose={() => setIsCreateModalOpen(false)}
            onSuccess={() => loadClubAnnouncements(false)}
          />

          {/* DUYURU DÜZENLEME MODALI */}
          <EditAnnouncementModal
            visible={Boolean(editingAnnouncement)}
            announcement={editingAnnouncement}
            onClose={() => setEditingAnnouncement(null)}
            onSuccess={() => loadClubAnnouncements(false)}
          />
        </>
      )}
    </View>
  );
}
