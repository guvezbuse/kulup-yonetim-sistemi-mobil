import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  Image,
  RefreshControl,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { AppIcon } from "../../components/AppIcon";
import AttendanceScreen from "../AttendanceScreen";
import EditEventScreen from "../EditEventScreen";
import CreateEventScreen from "../admin/CreateEventScreen";
import { getErrorMessage } from "../../lib/errors";
import {
  formatEventDate,
  formatShortDateTime,
  isEventExpired,
  nowMs,
  toDate,
  toMillis,
} from "../../lib/eventDate";
import { attendanceService, AttendanceRecord } from "../../services/attendanceService";
import {
  deleteEvent,
  getClubEvents,
  getEventApplications,
  updateEvent,
} from "../../services/eventService";
import { notificationService } from "../../services/notificationService";
import { EVENT_STATUS, Event, EventApplication } from "../../types";

interface Props {
  clubId: string;
  clubName: string;
  onBack: () => void;
  // Sistem yöneticisi (kulübün yöneticisi değil) için salt görüntüleme modu.
  // Şartname: etkinlik oluşturma/yayınlama Admin ✘ / Yönetici ✔
  isAdminView?: boolean;
}

type TabKey = "upcoming" | "past";
type DetailTabKey = "applications" | "attended" | "absent";
type ViewMode = "list" | "drafts" | "create";

const STATUS_META: Record<string, { label: string; bg: string; text: string }> = {
  [EVENT_STATUS.PUBLISHED]: {
    label: "Yayında",
    bg: "bg-emerald-500/20",
    text: "text-emerald-600 dark:text-emerald-400",
  },
  [EVENT_STATUS.DRAFT]: {
    label: "Taslak",
    bg: "bg-amber-500/20",
    text: "text-amber-600 dark:text-amber-400",
  },
  [EVENT_STATUS.COMPLETED]: {
    label: "Tamamlandı",
    bg: "bg-slate-600/30",
    text: "text-slate-700 dark:text-slate-300",
  },
  [EVENT_STATUS.CANCELLED]: {
    label: "İptal",
    bg: "bg-rose-500/20",
    text: "text-rose-600 dark:text-rose-400",
  },
};

const DETAIL_TABS: { key: DetailTabKey; label: string }[] = [
  { key: "applications", label: "Başvurular" },
  { key: "attended", label: "Katılanlar" },
  { key: "absent", label: "Gelmeyenler" },
];

const PersonRow = ({ name, email, meta }: { name: string; email?: string; meta?: string }) => (
  <View className="flex-row items-center justify-between py-2 border-b border-slate-300/50 dark:border-slate-700/50 last:border-b-0">
    <View className="flex-1 mr-2">
      <Text className="text-slate-800 dark:text-slate-200 text-xs font-semibold" numberOfLines={1}>
        {name || "Kullanıcı"}
      </Text>
      {!!email && (
        <Text className="text-slate-600 dark:text-slate-500 text-[10px]" numberOfLines={1}>
          {email}
        </Text>
      )}
    </View>
    {!!meta && <Text className="text-slate-600 dark:text-slate-500 text-[10px]">{meta}</Text>}
  </View>
);

const DetailEmpty = ({ text }: { text: string }) => (
  <Text className="text-slate-600 dark:text-slate-500 text-xs text-center py-4">{text}</Text>
);

export default function ClubEventsManageScreen({
  clubId,
  clubName,
  onBack,
  isAdminView = false,
}: Props) {
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [tab, setTab] = useState<TabKey>("upcoming");
  const [mode, setMode] = useState<ViewMode>("list");

  const [editingEventId, setEditingEventId] = useState("");
  const [attendanceTarget, setAttendanceTarget] = useState<{ id: string; title: string } | null>(
    null,
  );
  const [publishingId, setPublishingId] = useState<string | null>(null);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTabKey>("applications");
  const [detailLoading, setDetailLoading] = useState(false);
  const [applications, setApplications] = useState<EventApplication[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);

  const loadEvents = useCallback(
    async (showSpinner = true) => {
      if (showSpinner) setLoading(true);

      try {
        setEvents(await getClubEvents(clubId));
      } catch (error) {
        Alert.alert("Hata", getErrorMessage(error, "Etkinlikler yüklenemedi."));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [clubId],
  );

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const loadDetail = useCallback(async (eventId: string) => {
    setDetailLoading(true);
    try {
      const [apps, records] = await Promise.all([
        getEventApplications(eventId),
        attendanceService.getEventAttendance(eventId),
      ]);
      setApplications(apps);
      setAttendanceRecords(records);
    } catch (error) {
      console.log("Etkinlik detayı yüklenemedi:", error);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const handleToggleDetail = (event: Event) => {
    if (expandedId === event.id) {
      setExpandedId(null);
      return;
    }

    setExpandedId(event.id);
    setDetailTab("applications");
    setApplications([]);
    setAttendanceRecords([]);
    loadDetail(event.id);
  };

  const drafts = useMemo(
    () =>
      events
        .filter((event) => event.status === EVENT_STATUS.DRAFT)
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt)),
    [events],
  );

  const visibleEvents = useMemo(() => {
    const now = nowMs();

    return events
      .filter((event) => event.status !== EVENT_STATUS.DRAFT)
      .filter((event) => {
        const eventDate = toDate(event.tarih);
        if (!eventDate) return tab === "upcoming";
        return tab === "upcoming" ? eventDate.getTime() >= now : eventDate.getTime() < now;
      })
      .sort((a, b) => {
        const aTime = toDate(a.tarih)?.getTime() ?? 0;
        const bTime = toDate(b.tarih)?.getTime() ?? 0;
        return tab === "upcoming" ? aTime - bTime : bTime - aTime;
      });
  }, [events, tab]);

  const attendedIds = useMemo(
    () => new Set(attendanceRecords.map((record) => record.user_id)),
    [attendanceRecords],
  );

  const absentApplications = useMemo(
    () => applications.filter((app) => !attendedIds.has(app.user_id)),
    [applications, attendedIds],
  );

  const handleDelete = (event: Event) => {
    Alert.alert("Etkinliği Sil", `"${event.baslik}" kalıcı olarak silinecek. Emin misiniz?`, [
      { text: "Vazgeç", style: "cancel" },
      {
        text: "Sil",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteEvent(event.id);
            if (expandedId === event.id) setExpandedId(null);
            await loadEvents(false);
          } catch (error) {
            Alert.alert("Hata", getErrorMessage(error, "Etkinlik silinemedi."));
          }
        },
      },
    ]);
  };

  const handlePublish = (event: Event) => {
    Alert.alert(
      "Taslağı Yayınla",
      `"${event.baslik}" etkinliği kulüp üyelerine görünür hale gelecek.`,
      [
        { text: "Vazgeç", style: "cancel" },
        {
          text: "Yayınla",
          onPress: async () => {
            try {
              setPublishingId(event.id);
              await updateEvent(event.id, { status: EVENT_STATUS.PUBLISHED });

              try {
                await notificationService.notifyEventPublished(
                  event.club_id || clubId,
                  event.club_ad || clubName,
                  event.id,
                  event.baslik,
                  formatEventDate(event.tarih),
                );
              } catch (notifyError) {
                console.log("Etkinlik bildirimi gönderilemedi:", notifyError);
              }

              await loadEvents(false);
              Alert.alert("Başarılı", "Etkinlik yayınlandı.");
            } catch (error) {
              Alert.alert("Hata", getErrorMessage(error, "Taslak yayınlanamadı."));
            } finally {
              setPublishingId(null);
            }
          },
        },
      ],
    );
  };

  // Telefonun geri tuşu iç görünümlerden listeye, listeden kulüp menüsüne döner.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (attendanceTarget) {
        setAttendanceTarget(null);
        loadEvents(false);
        return true;
      }

      if (editingEventId) {
        setEditingEventId("");
        loadEvents(false);
        return true;
      }

      if (mode !== "list") {
        setMode("list");
        loadEvents(false);
        return true;
      }

      onBack();
      return true;
    });

    return () => sub.remove();
  }, [attendanceTarget, editingEventId, mode, loadEvents, onBack]);

  // Yoklama ekranı sayfa içinde açılır; geri dönüldüğünde liste ve detay tazelenir.
  if (attendanceTarget) {
    const targetId = attendanceTarget.id;

    return (
      <AttendanceScreen
        eventId={targetId}
        eventTitle={attendanceTarget.title}
        onBack={() => {
          setAttendanceTarget(null);
          loadEvents(false);
          if (expandedId === targetId) loadDetail(targetId);
        }}
      />
    );
  }

  if (editingEventId) {
    return (
      <EditEventScreen
        route={{ params: { eventId: editingEventId } }}
        clubMode
        onBack={() => {
          setEditingEventId("");
          loadEvents(false);
        }}
      />
    );
  }

  if (mode === "create") {
    return (
      <CreateEventScreen
        route={{ params: { clubId, clubName } }}
        onBack={() => {
          setMode("list");
          loadEvents(false);
        }}
      />
    );
  }

  if (mode === "drafts") {
    return (
      <View className="flex-1 bg-slate-50 dark:bg-slate-900 p-4">
        <View className="flex-row items-center justify-end mb-2">
          <Text
            className="text-slate-600 dark:text-slate-400 text-[11px] font-bold uppercase"
            numberOfLines={1}
          >
            {clubName}
          </Text>
        </View>

        <View className="flex-row items-end justify-between mb-4 mt-1">
          <View>
            <Text className="text-2xl font-bold text-slate-900 dark:text-white">Taslaklar</Text>
            <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5">
              Yayınlanmayı bekleyen etkinlikler
            </Text>
          </View>
          <View className="bg-amber-500/15 border border-amber-500/30 px-3 py-1.5 rounded-full">
            <Text className="text-amber-600 dark:text-amber-400 text-xs font-bold">
              {drafts.length} taslak
            </Text>
          </View>
        </View>

        {loading ? (
          <ActivityIndicator size="large" color="#f59e0b" className="mt-10" />
        ) : (
          <FlatList
            data={drafts}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 24 }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                tintColor="#f59e0b"
                onRefresh={() => {
                  setRefreshing(true);
                  loadEvents(false);
                }}
              />
            }
            ListEmptyComponent={
              <View className="items-center justify-center py-16">
                <View className="mb-3">
                  <AppIcon name="document-text-outline" size={40} tone="muted" />
                </View>
                <Text className="text-slate-900 dark:text-white font-bold text-base">
                  Henüz taslak yok
                </Text>
                <Text className="text-slate-600 dark:text-slate-400 text-xs text-center mt-1">
                  Yeni etkinlik oluştururken &quot;Taslak&quot; seçeneğini kullanabilirsiniz.
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const isPublishing = publishingId === item.id;

              return (
                <View className="bg-white dark:bg-slate-800 p-4 rounded-2xl mb-3 border border-amber-500/30">
                  <View className="flex-row items-center gap-2 mb-1">
                    <View className="px-2 py-0.5 rounded bg-amber-500/20">
                      <Text className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                        TASLAK
                      </Text>
                    </View>
                    {!!item.createdAt && (
                      <Text className="text-slate-600 dark:text-slate-500 text-[10px]">
                        {formatShortDateTime(item.createdAt)}
                      </Text>
                    )}
                  </View>

                  <Text
                    className="text-slate-900 dark:text-white font-bold text-base"
                    numberOfLines={2}
                  >
                    {item.baslik}
                  </Text>

                  {!!item.aciklama && (
                    <Text
                      className="text-slate-600 dark:text-slate-400 text-xs mt-1 leading-4"
                      numberOfLines={2}
                    >
                      {item.aciklama}
                    </Text>
                  )}

                  <View className="flex-row items-center mt-2">
                    <AppIcon name="calendar-outline" size={14} tone="muted" />
                    <Text className="text-slate-600 dark:text-slate-400 text-xs ml-1.5">
                      {formatEventDate(item.tarih)}
                    </Text>
                  </View>
                  <View className="flex-row items-center mt-0.5">
                    <AppIcon name="location-outline" size={14} tone="muted" />
                    <Text className="text-slate-600 dark:text-slate-400 text-xs ml-1.5">
                      {item.konum || "Konum belirtilmedi"}
                    </Text>
                  </View>

                  <View className="flex-row gap-2 mt-3">
                    <TouchableOpacity
                      onPress={() => setEditingEventId(item.id)}
                      className="flex-1 bg-slate-200 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 py-2.5 rounded-lg items-center active:opacity-80"
                    >
                      <View className="flex-row items-center">
                        <AppIcon name="create-outline" size={14} />
                        <Text className="text-slate-900 dark:text-slate-100 text-[11px] font-bold ml-1.5">
                          Düzenle
                        </Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => handlePublish(item)}
                      disabled={isPublishing}
                      className="flex-1 bg-emerald-600 py-2.5 rounded-lg items-center active:opacity-80"
                    >
                      {isPublishing ? (
                        <ActivityIndicator size="small" color="#ffffff" />
                      ) : (
                        <View className="flex-row items-center">
                          <AppIcon name="rocket-outline" size={14} tone="inverse" />
                          <Text className="text-white text-[11px] font-bold ml-1.5">Yayınla</Text>
                        </View>
                      )}
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => handleDelete(item)}
                      className="bg-rose-500/15 border border-rose-500/30 px-3.5 py-2.5 rounded-lg items-center active:opacity-80"
                    >
                      <AppIcon name="trash-outline" size={16} tone="danger" />
                    </TouchableOpacity>
                  </View>
                </View>
              );
            }}
          />
        )}
      </View>
    );
  }

  const renderEventCard = ({ item }: { item: Event }) => {
    const isExpanded = expandedId === item.id;
    const statusMeta = STATUS_META[item.status] || STATUS_META[EVENT_STATUS.PUBLISHED];
    const participantCount = (item.katilimcilar || []).length;
    const kontenjan = item.kontenjan ?? null;
    const isExpired = isEventExpired(item.bitis_tarihi);

    return (
      <View
        className={`rounded-2xl mb-3 border overflow-hidden ${
          isExpanded
            ? "bg-white dark:bg-slate-800 border-indigo-500/50"
            : "bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700"
        }`}
      >
        <TouchableOpacity onPress={() => handleToggleDetail(item)} activeOpacity={0.85}>
          {!!item.gorselUrl && (
            <Image
              source={{ uri: item.gorselUrl }}
              className="w-full h-32 bg-slate-200 dark:bg-slate-700"
              resizeMode="cover"
            />
          )}

          <View className="p-4">
            <View className="flex-row items-center justify-between mb-1.5">
              <View className="flex-row items-center gap-2 flex-1 mr-2">
                <View className={`px-2 py-0.5 rounded ${statusMeta.bg}`}>
                  <Text className={`text-[10px] font-bold ${statusMeta.text}`}>
                    {statusMeta.label}
                  </Text>
                </View>
                {isExpired && (
                  <View className="px-2 py-0.5 rounded bg-slate-500/20">
                    <Text className="text-[10px] font-bold text-slate-700 dark:text-slate-300">
                      YAYIN DIŞI
                    </Text>
                  </View>
                )}
                {!!item.club_ad && (
                  <Text
                    className="text-slate-600 dark:text-slate-500 text-[10px] flex-1"
                    numberOfLines={1}
                  >
                    {item.club_ad}
                  </Text>
                )}
              </View>
              <AppIcon
                name={isExpanded ? "chevron-up-outline" : "chevron-down-outline"}
                size={16}
                tone="muted"
              />
            </View>

            <Text className="text-slate-900 dark:text-white font-bold text-base" numberOfLines={2}>
              {item.baslik}
            </Text>

            {!!item.aciklama && (
              <Text
                className="text-slate-600 dark:text-slate-400 text-xs mt-1 leading-4"
                numberOfLines={2}
              >
                {item.aciklama}
              </Text>
            )}

            <View className="mt-2">
              <View className="flex-row items-center">
                <AppIcon name="calendar-outline" size={14} tone="muted" />
                <Text className="text-slate-600 dark:text-slate-400 text-xs ml-1.5">
                  {formatEventDate(item.tarih)}
                </Text>
              </View>
              <View className="flex-row items-center mt-0.5">
                <AppIcon name="location-outline" size={14} tone="muted" />
                <Text className="text-slate-600 dark:text-slate-400 text-xs ml-1.5">
                  {item.konum || "Konum belirtilmedi"}
                </Text>
              </View>
              {!!item.bitis_tarihi && (
                <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5">
                  Son yayın: {formatShortDateTime(item.bitis_tarihi)}
                </Text>
              )}
              <View className="flex-row items-center mt-1">
                <AppIcon name="people-outline" size={14} />
                <Text className="text-indigo-700 dark:text-indigo-300 text-xs ml-1.5">
                  {participantCount} başvuru
                  {kontenjan !== null ? ` / ${kontenjan} kontenjan` : ""}
                </Text>
              </View>
            </View>

            {isExpanded && (
              <View className="mt-3 pt-3 border-t border-slate-300 dark:border-slate-700">
                {detailLoading ? (
                  <ActivityIndicator color="#5C8FD9" className="my-4" />
                ) : (
                  <>
                    <View className="flex-row gap-2 mb-3">
                      <View className="flex-1 bg-slate-50 dark:bg-slate-900 rounded-xl p-2.5 items-center">
                        <Text className="text-slate-600 dark:text-slate-400 text-[10px]">
                          Başvuru
                        </Text>
                        <Text className="text-slate-900 dark:text-white font-bold text-base">
                          {applications.length}
                        </Text>
                      </View>
                      <View className="flex-1 bg-emerald-500/10 border border-emerald-500/25 rounded-xl p-2.5 items-center">
                        <Text className="text-emerald-700 dark:text-emerald-300 text-[10px]">
                          Katılan
                        </Text>
                        <Text className="text-emerald-700 dark:text-emerald-300 font-bold text-base">
                          {attendanceRecords.length}
                        </Text>
                      </View>
                      <View className="flex-1 bg-rose-500/10 border border-rose-500/25 rounded-xl p-2.5 items-center">
                        <Text className="text-rose-700 dark:text-rose-300 text-[10px]">
                          Gelmedi
                        </Text>
                        <Text className="text-rose-700 dark:text-rose-300 font-bold text-base">
                          {absentApplications.length}
                        </Text>
                      </View>
                    </View>

                    <View className="flex-row bg-slate-50 dark:bg-slate-900 p-1 rounded-lg mb-1">
                      {DETAIL_TABS.map((detailItem) => (
                        <TouchableOpacity
                          key={detailItem.key}
                          onPress={() => setDetailTab(detailItem.key)}
                          className={`flex-1 py-2 rounded-md items-center ${
                            detailTab === detailItem.key ? "bg-indigo-600" : ""
                          }`}
                        >
                          <Text
                            className={`text-[10px] font-bold ${
                              detailTab === detailItem.key
                                ? "text-white"
                                : "text-slate-600 dark:text-slate-400"
                            }`}
                          >
                            {detailItem.label}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>

                    <View className="bg-slate-100/60 dark:bg-slate-900/60 rounded-xl px-3 py-1">
                      {detailTab === "applications" &&
                        (applications.length === 0 ? (
                          <DetailEmpty text="Henüz başvuru yok." />
                        ) : (
                          applications.map((app) => (
                            <PersonRow key={app.user_id} name={app.ad_soyad} email={app.email} />
                          ))
                        ))}

                      {detailTab === "attended" &&
                        (attendanceRecords.length === 0 ? (
                          <DetailEmpty text="Henüz yoklama alınmadı." />
                        ) : (
                          attendanceRecords.map((record) => (
                            <PersonRow
                              key={record.id}
                              name={record.user_ad}
                              email={record.user_email}
                              meta={formatShortDateTime(record.zaman_damgasi)}
                            />
                          ))
                        ))}

                      {detailTab === "absent" &&
                        (absentApplications.length === 0 ? (
                          <DetailEmpty text="Gelmeyen katılımcı yok." />
                        ) : (
                          absentApplications.map((app) => (
                            <PersonRow key={app.user_id} name={app.ad_soyad} email={app.email} />
                          ))
                        ))}
                    </View>
                  </>
                )}
              </View>
            )}
          </View>
        </TouchableOpacity>

        {!isAdminView && (
          <View className="flex-row gap-2 px-4 pb-4">
            {item.status !== EVENT_STATUS.CANCELLED && (
              <TouchableOpacity
                onPress={() => setAttendanceTarget({ id: item.id, title: item.baslik })}
                className="flex-1 bg-emerald-500/15 border border-emerald-500/30 py-2.5 rounded-lg items-center active:opacity-80"
              >
                <View className="flex-row items-center">
                  <AppIcon name="camera-outline" size={14} tone="success" />
                  <Text className="text-emerald-600 dark:text-emerald-400 text-[11px] font-bold ml-1.5">
                    Yoklama Al
                  </Text>
                </View>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              onPress={() => setEditingEventId(item.id)}
              className="flex-1 bg-slate-200 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 py-2.5 rounded-lg items-center active:opacity-80"
            >
              <View className="flex-row items-center">
                <AppIcon name="create-outline" size={14} />
                <Text className="text-slate-900 dark:text-slate-100 text-[11px] font-bold ml-1.5">
                  Düzenle
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => handleDelete(item)}
              className="bg-rose-500/15 border border-rose-500/30 px-3.5 py-2.5 rounded-lg items-center active:opacity-80"
            >
              <AppIcon name="trash-outline" size={16} tone="danger" />
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  return (
    <View className="flex-1 bg-slate-50 dark:bg-slate-900">
      <View className="px-4 pt-4">
        <View className="flex-row items-center justify-end mb-3">
          <Text
            className="text-slate-600 dark:text-slate-400 text-[11px] font-bold uppercase flex-1 text-right"
            numberOfLines={1}
          >
            {clubName}
          </Text>
        </View>

        {!isAdminView && (
          <View className="flex-row items-center gap-3 mb-4">
            <TouchableOpacity
              onPress={() => setMode("drafts")}
              activeOpacity={0.7}
              className="flex-1 bg-white/5 border border-slate-900/15 dark:border-white/15 py-3.5 rounded-xl items-center justify-center"
            >
              <View className="flex-row items-center">
                <AppIcon name="clipboard-outline" size={14} />
                <Text className="text-slate-800 dark:text-slate-200 font-bold text-xs ml-1.5">
                  Taslaklar{drafts.length > 0 ? ` (${drafts.length})` : ""}
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setMode("create")}
              activeOpacity={0.7}
              className="flex-1 bg-indigo-600 py-3.5 rounded-xl items-center justify-center shadow-md"
            >
              <View className="flex-row items-center">
                <AppIcon name="add-circle-outline" size={16} tone="inverse" />
                <Text className="text-white font-bold text-xs ml-1.5">Yeni Etkinlik</Text>
              </View>
            </TouchableOpacity>
          </View>
        )}

        <View className="flex-row items-center">
          <AppIcon name="calendar-outline" size={22} />
          <Text className="text-2xl font-bold text-slate-900 dark:text-white ml-2">
            Etkinlik Yönetimi
          </Text>
        </View>
        <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5">
          Etkinlik oluşturun, başvuruları ve yoklamayı yönetin
        </Text>

        {isAdminView && (
          <View className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 mt-4">
            <View className="flex-row items-center">
              <AppIcon name="shield-checkmark-outline" size={14} tone="warning" />
              <Text className="text-amber-600 dark:text-amber-400 text-[11px] font-bold ml-1.5">
                Salt Görüntüleme
              </Text>
            </View>
            <Text className="text-slate-600 dark:text-slate-400 text-[11px] mt-1 leading-4">
              Sistem yöneticisi olarak kulüp etkinliği oluşturamaz veya silemezsiniz. Mevcut
              etkinlikleri, başvuruları ve yoklama kayıtlarını inceleyebilirsiniz.
            </Text>
          </View>
        )}

        <View className="flex-row bg-white dark:bg-slate-800 p-1 rounded-xl mt-4 mb-4">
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
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#5C8FD9" className="mt-10" />
      ) : (
        <FlatList
          data={visibleEvents}
          keyExtractor={(item) => item.id}
          renderItem={renderEventCard}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor="#5C8FD9"
              onRefresh={() => {
                setRefreshing(true);
                loadEvents(false);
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
                  ? "Yeni bir kulüp etkinliği oluşturduğunuzda burada görünecek."
                  : "Tarihi geçen etkinlikler burada listelenir."}
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}
