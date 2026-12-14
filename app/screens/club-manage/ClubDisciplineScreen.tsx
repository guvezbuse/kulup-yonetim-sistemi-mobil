import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  KeyboardAvoidingView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Card } from "../../components/Card";
import { AppIcon } from "../../components/AppIcon";
import { Button } from "../../components/Button";
import KeyboardAwareScrollView from "../../components/KeyboardAwareScrollView";
import {
  disciplineService,
  AbsenceDetail,
  DisciplineRow,
  DisciplineSummary,
} from "../../services/disciplineService";
import { getClubEvents } from "../../services/eventService";
import { sanctionService } from "../../services/sanctionService";
import { membershipService } from "../../services/membershipService";
import { formatEventDate, toMillis } from "../../lib/eventDate";
import { describeSanction, donemSonu } from "../../lib/sanction";
import { normalizeText } from "../../lib/text";
import { getErrorMessage } from "../../lib/errors";
import { useAuthStore } from "../../store/authStore";
import {
  ABSENCE_TYPE,
  AbsenceType,
  Event,
  MEMBERSHIP_STATUS,
  SANCTION_TYPE,
  Sanction,
} from "../../types";

interface Props {
  clubId: string;
  clubName: string;
}

const GUN_MS = 24 * 60 * 60 * 1000;

// Yöneticinin tek dokunuşla seçebileceği hazır yaptırımlar.
interface SanctionPreset {
  id: string;
  label: string;
  tur: typeof SANCTION_TYPE.SURE | typeof SANCTION_TYPE.ETKINLIK;
  gun?: number;
  donem?: boolean;
  etkinlik?: number;
}

const SANCTION_PRESETS: SanctionPreset[] = [
  { id: "3g", label: "3 Gün", tur: SANCTION_TYPE.SURE, gun: 3 },
  { id: "7g", label: "7 Gün", tur: SANCTION_TYPE.SURE, gun: 7 },
  { id: "30g", label: "30 Gün", tur: SANCTION_TYPE.SURE, gun: 30 },
  { id: "donem", label: "Dönem Sonu", tur: SANCTION_TYPE.SURE, donem: true },
  { id: "3e", label: "3 Etkinlik", tur: SANCTION_TYPE.ETKINLIK, etkinlik: 3 },
  { id: "5e", label: "5 Etkinlik", tur: SANCTION_TYPE.ETKINLIK, etkinlik: 5 },
];

// Kulüp yönetimi menüsünden açılan devamsızlık sekmesi.
// Veri tamamen türetilir: etkinliğe "katılacağım" deyip yoklamada
// görünmeyen üyeler devamsız sayılır; yöneticinin elle girdiği kayıtlar
// ve mazeret işaretleri aynı listede birleşir.
export default function ClubDisciplineScreen({ clubId, clubName }: Props) {
  const user = useAuthStore((state) => state.user);

  const [summary, setSummary] = useState<DisciplineSummary | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [selectedRow, setSelectedRow] = useState<DisciplineRow | null>(null);
  const [details, setDetails] = useState<AbsenceDetail[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showEventPicker, setShowEventPicker] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [sanctions, setSanctions] = useState<Record<string, Sanction>>({});
  const [sanctionOpen, setSanctionOpen] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<string | null>(null);
  const [sebep, setSebep] = useState("");

  const loadSanctions = useCallback(async () => {
    try {
      setSanctions(await sanctionService.getClubSanctions(clubId));
    } catch (error) {
      // Yaptırım koleksiyonunun kuralları yayınlanmamışsa ekranı kilitlemeyelim.
      console.log("Yaptırımlar okunamadı:", error);
      setSanctions({});
    }
  }, [clubId]);

  const loadSummary = useCallback(async () => {
    const data = await disciplineService.getClubDiscipline(clubId);
    setSummary(data);
  }, [clubId]);

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const [data, clubEvents, sanctionData] = await Promise.all([
          disciplineService.getClubDiscipline(clubId),
          getClubEvents(clubId),
          sanctionService.getClubSanctions(clubId).catch((error) => {
            console.log("Yaptırımlar okunamadı:", error);
            return {};
          }),
        ]);
        if (!active) return;
        setSummary(data);
        setSanctions(sanctionData);
        setEvents([...clubEvents].sort((a, b) => toMillis(b.tarih) - toMillis(a.tarih)));
      } catch (error) {
        if (active) {
          Alert.alert("Hata", getErrorMessage(error, "Devamsızlık verisi yüklenemedi."));
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [clubId]);

  const openMember = async (row: DisciplineRow) => {
    setSelectedRow(row);
    setShowEventPicker(false);
    setDetailLoading(true);
    try {
      const data = await disciplineService.getMemberAbsences(clubId, row.user_id);
      setDetails(data);
    } catch (error) {
      Alert.alert("Hata", getErrorMessage(error, "Üyenin devamsızlık kayıtları okunamadı."));
    } finally {
      setDetailLoading(false);
    }
  };

  const closeMember = () => {
    setSelectedRow(null);
    setDetails([]);
    setShowEventPicker(false);
    setSanctionOpen(false);
    setSelectedPreset(null);
    setSebep("");
  };

  const refreshSelectedMember = async () => {
    if (!selectedRow) return;
    const data = await disciplineService.getMemberAbsences(clubId, selectedRow.user_id);
    setDetails(data);
    await loadSummary();
  };

  // Yaptırım / üyelik işlemlerinden sonra liste ve yaptırım rozetleri tazelenir.
  const refreshAll = async () => {
    await Promise.all([loadSummary(), loadSanctions()]);
  };

  const handleSetType = async (detail: AbsenceDetail, tur: AbsenceType) => {
    if (!selectedRow || !user) return;
    setBusy(true);
    try {
      await disciplineService.addManualAbsence(
        {
          clubId,
          eventId: detail.event_id,
          userId: selectedRow.user_id,
          tur,
          aciklama:
            tur === ABSENCE_TYPE.MAZERETLI
              ? "Yönetici tarafından mazeretli işaretlendi"
              : "Yönetici tarafından mazeretsiz işaretlendi",
        },
        user.uid,
      );
      await refreshSelectedMember();
    } catch (error) {
      Alert.alert("Hata", getErrorMessage(error, "Kayıt güncellenemedi."));
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveManual = (detail: AbsenceDetail) => {
    if (!selectedRow) return;

    Alert.alert(
      "Kaydı Sil",
      `"${detail.event_baslik}" için elle girilen devamsızlık kaydı silinecek.`,
      [
        { text: "Vazgeç", style: "cancel" },
        {
          text: "Sil",
          style: "destructive",
          onPress: async () => {
            setBusy(true);
            try {
              await disciplineService.removeManualAbsence(
                clubId,
                selectedRow.user_id,
                detail.event_id,
              );
              await refreshSelectedMember();
            } catch (error) {
              Alert.alert("Hata", getErrorMessage(error, "Kayıt silinemedi."));
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  const handleAddAbsence = async (event: Event) => {
    if (!selectedRow || !user) return;
    setBusy(true);
    try {
      await disciplineService.addManualAbsence(
        {
          clubId,
          eventId: event.id,
          userId: selectedRow.user_id,
          tur: ABSENCE_TYPE.MAZERETSIZ,
          aciklama: "Yönetici tarafından elle girildi",
        },
        user.uid,
      );
      setShowEventPicker(false);
      await refreshSelectedMember();
    } catch (error) {
      Alert.alert("Hata", getErrorMessage(error, "Devamsızlık eklenemedi."));
    } finally {
      setBusy(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([loadSummary(), loadSanctions()]);
    } catch (error) {
      Alert.alert("Hata", getErrorMessage(error, "Liste yenilenemedi."));
    } finally {
      setRefreshing(false);
    }
  };

  const handleApplySanction = async () => {
    if (!selectedRow || !user) return;

    const preset = SANCTION_PRESETS.find((item) => item.id === selectedPreset);
    if (!preset) {
      Alert.alert("Seçim yapın", "Uygulanacak yaptırımı seçin.");
      return;
    }

    setBusy(true);
    try {
      if (preset.tur === SANCTION_TYPE.SURE) {
        const bitisTarihi = preset.donem
          ? donemSonu()
          : new Date(Date.now() + (preset.gun ?? 3) * GUN_MS);

        await sanctionService.apply(
          {
            clubId,
            userId: selectedRow.user_id,
            tur: SANCTION_TYPE.SURE,
            bitisTarihi,
            sebep,
          },
          user.uid,
        );
      } else {
        await sanctionService.apply(
          {
            clubId,
            userId: selectedRow.user_id,
            tur: SANCTION_TYPE.ETKINLIK,
            etkinlikSayisi: preset.etkinlik ?? 3,
            sebep,
          },
          user.uid,
        );
      }

      setSanctionOpen(false);
      setSelectedPreset(null);
      setSebep("");
      await refreshAll();
      Alert.alert(
        "Yaptırım uygulandı",
        `${selectedRow.ad || selectedRow.email} artık yeni etkinliklere katılamaz.`,
      );
    } catch (error) {
      Alert.alert("Hata", getErrorMessage(error, "Yaptırım uygulanamadı."));
    } finally {
      setBusy(false);
    }
  };

  const handleClearSanction = () => {
    if (!selectedRow) return;

    Alert.alert("Yaptırımı Kaldır", "Üyenin etkinlik katılım yasağı kaldırılacak.", [
      { text: "Vazgeç", style: "cancel" },
      {
        text: "Kaldır",
        onPress: async () => {
          setBusy(true);
          try {
            await sanctionService.clear(clubId, selectedRow.user_id);
            await refreshAll();
          } catch (error) {
            Alert.alert("Hata", getErrorMessage(error, "Yaptırım kaldırılamadı."));
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const handleToggleMemberStatus = async () => {
    if (!selectedRow) return;

    setBusy(true);
    try {
      await membershipService.toggleMemberStatus(selectedRow.membership_id, selectedRow.status);
      closeMember();
      await refreshAll();
    } catch (error) {
      Alert.alert("Hata", getErrorMessage(error, "Üye durumu güncellenemedi."));
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = () => {
    if (!selectedRow) return;

    Alert.alert(
      "Kulüpten Çıkar",
      `${selectedRow.ad || selectedRow.email} kulüpten tamamen çıkarılacak. Onaylıyor musunuz?`,
      [
        { text: "Vazgeç", style: "cancel" },
        {
          text: "Çıkar",
          style: "destructive",
          onPress: async () => {
            setBusy(true);
            try {
              await membershipService.removeMemberFromClub(selectedRow.membership_id);
              // Üyelik gitti; varsa yaptırım kaydı da temizlenir. Silme
              // yetkisi yaptırımı veren yöneticide olduğu için hata olsa bile
              // üye çıkarma işlemini geri almayız.
              await sanctionService.clear(clubId, selectedRow.user_id).catch(() => {});
              closeMember();
              await refreshAll();
            } catch (error) {
              Alert.alert("Hata", getErrorMessage(error, "Üye çıkarılamadı."));
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  const mevcutEventIdler = useMemo(
    () => new Set(details.map((detail) => detail.event_id)),
    [details],
  );

  const filteredRows = useMemo(() => {
    const base = summary?.rows || [];
    const term = normalizeText(searchQuery.trim());
    if (!term) return base;

    return base.filter(
      (row) => normalizeText(row.ad).includes(term) || normalizeText(row.email).includes(term),
    );
  }, [summary, searchQuery]);

  const sanctionLabels = useMemo(() => {
    const labels: Record<string, string> = {};
    Object.entries(sanctions).forEach(([userId, sanction]) => {
      const state = describeSanction(sanction, events);
      if (state.active) labels[userId] = state.etiket;
    });
    return labels;
  }, [sanctions, events]);

  const selectedSanctionState = describeSanction(
    selectedRow ? sanctions[selectedRow.user_id] : undefined,
    events,
  );

  if (loading) {
    return (
      <View className="flex-1 bg-slate-50 dark:bg-slate-900 justify-center items-center">
        <ActivityIndicator size="large" color="#5C8FD9" />
        <Text className="text-slate-600 dark:text-slate-400 text-xs mt-3">
          Devamsızlık verisi yükleniyor…
        </Text>
      </View>
    );
  }

  const rows = summary?.rows || [];

  return (
    <KeyboardAwareScrollView
      className="flex-1 bg-slate-50 dark:bg-slate-900 px-4 pt-4"
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      bottomOffset={24}
    >
      <View className="flex-row items-center justify-between mb-1">
        <View className="flex-row items-center flex-1">
          <AppIcon name="stats-chart-outline" size={22} />
          <Text className="text-2xl font-bold text-slate-900 dark:text-white ml-2">
            Devamsızlık Takibi
          </Text>
        </View>
        <TouchableOpacity onPress={() => void handleRefresh()} disabled={refreshing}>
          <Text className="text-indigo-600 dark:text-indigo-400 text-xs font-bold">
            {refreshing ? "Yenileniyor…" : "Yenile"}
          </Text>
        </TouchableOpacity>
      </View>
      <Text className="text-slate-600 dark:text-slate-400 text-xs mb-4">
        {clubName} · Etkinliğe katılacağını bildirip yoklamada görünmeyen üyeler devamsız sayılır.
      </Text>

      {summary?.manuelOkunamadi && (
        <View className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 mb-4">
          <View className="flex-row items-center">
            <AppIcon name="warning-outline" size={14} tone="warning" />
            <Text className="text-amber-600 dark:text-amber-400 text-[11px] font-bold ml-1.5">
              Elle girilen kayıtlar okunamadı
            </Text>
          </View>
          <Text className="text-slate-600 dark:text-slate-400 text-[11px] mt-1 leading-4">
            `devamsizlik` koleksiyonunun kuralları yayınlanmamış olabilir. Türetilmiş devamsızlıklar
            gösteriliyor; mazeret ve elle girilen kayıtlar listeye dahil değil.
          </Text>
        </View>
      )}

      {/* ÖZET */}
      <Card className="mb-5 border border-slate-300 dark:border-slate-700 p-4">
        <View className="flex-row">
          <View className="flex-1 items-center">
            <Text className="text-slate-900 dark:text-white text-lg font-bold">
              {summary?.etkinlikSayisi ?? 0}
            </Text>
            <Text className="text-slate-600 dark:text-slate-400 text-[10px] mt-0.5">Etkinlik</Text>
          </View>
          <View className="flex-1 items-center border-l border-slate-300 dark:border-slate-700">
            <Text className="text-slate-900 dark:text-white text-lg font-bold">
              {summary?.uyeSayisi ?? 0}
            </Text>
            <Text className="text-slate-600 dark:text-slate-400 text-[10px] mt-0.5">Üye</Text>
          </View>
          <View className="flex-1 items-center border-l border-slate-300 dark:border-slate-700">
            <Text className="text-rose-600 dark:text-rose-400 text-lg font-bold">
              {summary?.gelmediToplam ?? 0}
            </Text>
            <Text className="text-slate-600 dark:text-slate-400 text-[10px] mt-0.5">Gelmeyen</Text>
          </View>
          <View className="flex-1 items-center border-l border-slate-300 dark:border-slate-700">
            <Text className="text-amber-600 dark:text-amber-400 text-lg font-bold">
              {summary?.mazeretliToplam ?? 0}
            </Text>
            <Text className="text-slate-600 dark:text-slate-400 text-[10px] mt-0.5">Mazeretli</Text>
          </View>
        </View>
      </Card>

      {/* ÜYE LİSTESİ */}
      <Text className="text-base font-bold text-slate-900 dark:text-white mb-1">Üye Durumu</Text>
      <Text className="text-slate-600 dark:text-slate-500 text-[10px] mb-2">
        Devamsızlık sayısına göre sıralı. Detay için üyeye dokunun.
      </Text>

      {/* ARAMA ÇUBUĞU */}
      <View className="mb-3">
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Üye adı veya e-posta ara..."
          placeholderTextColor="#8496B4"
          className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs"
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>

      {filteredRows.length === 0 ? (
        <View className="bg-white/60 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
          <Text className="text-slate-600 dark:text-slate-400 text-xs text-center">
            {rows.length > 0
              ? "Aramanıza uygun üye bulunamadı."
              : "Bu kulüpte değerlendirilecek etkinlik veya üye bulunamadı."}
          </Text>
        </View>
      ) : (
        filteredRows.map((row) => (
          <TouchableOpacity key={row.user_id} onPress={() => void openMember(row)}>
            <View className="bg-white dark:bg-slate-800 p-3 rounded-xl mb-2 border border-slate-300 dark:border-slate-700">
              <View className="flex-row items-center justify-between">
                <View className="flex-1 mr-2">
                  <View className="flex-row items-center">
                    <Text
                      className="text-slate-900 dark:text-white font-semibold text-xs"
                      numberOfLines={1}
                    >
                      {row.ad || row.email || "Bilinmeyen kullanıcı"}
                    </Text>
                    {row.status === "pasif" && (
                      <Text className="text-rose-600 dark:text-rose-400 text-[9px] font-bold ml-2">
                        PASİF
                      </Text>
                    )}
                    {sanctionLabels[row.user_id] && (
                      <Text className="text-amber-600 dark:text-amber-400 text-[9px] font-bold ml-2">
                        {sanctionLabels[row.user_id]}
                      </Text>
                    )}
                  </View>
                  <Text
                    className="text-slate-600 dark:text-slate-400 text-[10px]"
                    numberOfLines={1}
                  >
                    {row.email}
                  </Text>
                </View>

                <View
                  className={`px-2 py-1 rounded-lg ${
                    row.gelmedi > 0 ? "bg-rose-500/15" : "bg-emerald-500/15"
                  }`}
                >
                  <Text
                    className={`text-[11px] font-bold ${
                      row.gelmedi > 0
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-emerald-600 dark:text-emerald-400"
                    }`}
                  >
                    {row.gelmedi > 0 ? `${row.gelmedi} devamsızlık` : "Sorun yok"}
                  </Text>
                </View>
              </View>

              <View className="flex-row items-center mt-2">
                <Text className="text-emerald-600 dark:text-emerald-400 text-[10px] mr-3">
                  Geldi: {row.katildi}
                </Text>
                <Text className="text-rose-600 dark:text-rose-400 text-[10px] mr-3">
                  Gelmedi: {row.gelmedi}
                </Text>
                <Text className="text-amber-600 dark:text-amber-400 text-[10px]">
                  Mazeretli: {row.mazeretli}
                </Text>
              </View>

              <View className="h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mt-2 overflow-hidden">
                <View
                  className={row.oran >= 70 ? "bg-emerald-500 h-1.5" : "bg-amber-500 h-1.5"}
                  style={{ width: `${Math.max(row.oran, 2)}%` }}
                />
              </View>
              <Text className="text-slate-600 dark:text-slate-500 text-[9px] mt-1">
                Katılım oranı: %{row.oran}
              </Text>
            </View>
          </TouchableOpacity>
        ))
      )}

      <View className="h-10" />

      {/* ÜYE DETAY MODALI */}
      <Modal visible={!!selectedRow} transparent animationType="slide" onRequestClose={closeMember}>
        <KeyboardAvoidingView behavior="padding" className="flex-1 bg-black/70 justify-end">
          <View className="bg-slate-50 dark:bg-slate-900 rounded-t-3xl border-t border-slate-300 dark:border-slate-700 max-h-[85%]">
            <View className="flex-row items-center justify-between px-4 pt-4 pb-2">
              <View className="flex-1 mr-2">
                <Text
                  className="text-slate-900 dark:text-white font-bold text-base"
                  numberOfLines={1}
                >
                  {selectedRow?.ad || selectedRow?.email}
                </Text>
                <Text className="text-slate-600 dark:text-slate-400 text-[10px]" numberOfLines={1}>
                  {selectedRow?.email}
                </Text>
              </View>
              <TouchableOpacity
                onPress={closeMember}
                hitSlop={8}
                className="bg-white dark:bg-slate-800 p-2 rounded-full w-8 h-8 items-center justify-center"
              >
                <AppIcon name="close" size={18} tone="muted" />
              </TouchableOpacity>
            </View>

            <KeyboardAwareScrollView
              className="px-4"
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              bottomOffset={24}
            >
              {selectedSanctionState.active && (
                <View className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-3 mb-4">
                  <View className="flex-row items-center">
                    <AppIcon name="ban-outline" size={14} tone="danger" />
                    <Text className="text-amber-600 dark:text-amber-400 text-[11px] font-bold ml-1.5">
                      {selectedSanctionState.detay}
                    </Text>
                  </View>
                  {sanctions[selectedRow?.user_id ?? ""]?.sebep ? (
                    <Text className="text-slate-600 dark:text-slate-400 text-[10px] mt-1 italic">
                      Sebep: {sanctions[selectedRow?.user_id ?? ""].sebep}
                    </Text>
                  ) : null}
                </View>
              )}

              <View className="flex-row bg-white dark:bg-slate-800 rounded-xl border border-slate-300 dark:border-slate-700 p-3 mb-4">
                <View className="flex-1 items-center">
                  <Text className="text-emerald-600 dark:text-emerald-400 font-bold">
                    {selectedRow?.katildi ?? 0}
                  </Text>
                  <Text className="text-slate-600 dark:text-slate-400 text-[9px]">Geldi</Text>
                </View>
                <View className="flex-1 items-center border-l border-slate-300 dark:border-slate-700">
                  <Text className="text-rose-600 dark:text-rose-400 font-bold">
                    {selectedRow?.gelmedi ?? 0}
                  </Text>
                  <Text className="text-slate-600 dark:text-slate-400 text-[9px]">Gelmedi</Text>
                </View>
                <View className="flex-1 items-center border-l border-slate-300 dark:border-slate-700">
                  <Text className="text-amber-600 dark:text-amber-400 font-bold">
                    {selectedRow?.mazeretli ?? 0}
                  </Text>
                  <Text className="text-slate-600 dark:text-slate-400 text-[9px]">Mazeretli</Text>
                </View>
                <View className="flex-1 items-center border-l border-slate-300 dark:border-slate-700">
                  <Text className="text-slate-900 dark:text-white font-bold">
                    %{selectedRow?.oran ?? 0}
                  </Text>
                  <Text className="text-slate-600 dark:text-slate-400 text-[9px]">Oran</Text>
                </View>
              </View>

              <Text className="text-slate-900 dark:text-white text-sm font-bold mb-2">
                Devamsızlık Kayıtları ({details.length})
              </Text>

              {detailLoading ? (
                <ActivityIndicator color="#5C8FD9" />
              ) : details.length === 0 ? (
                <View className="bg-white/60 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-300/60 dark:border-slate-700/60 mb-3">
                  <Text className="text-slate-600 dark:text-slate-400 text-xs text-center">
                    Bu üye için kayıtlı devamsızlık yok.
                  </Text>
                </View>
              ) : (
                details.map((detail) => (
                  <View
                    key={`${detail.event_id}_${detail.elle ? "elle" : "auto"}`}
                    className="bg-white dark:bg-slate-800 p-3 rounded-xl mb-2 border border-slate-300 dark:border-slate-700"
                  >
                    <View className="flex-row items-center justify-between">
                      <Text
                        className="text-slate-900 dark:text-white text-xs font-semibold flex-1 mr-2"
                        numberOfLines={1}
                      >
                        {detail.event_baslik}
                      </Text>
                      <Text
                        className={`text-[9px] font-bold ${
                          detail.tur === ABSENCE_TYPE.MAZERETLI
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {detail.tur === ABSENCE_TYPE.MAZERETLI ? "MAZERETLİ" : "MAZERETSİZ"}
                      </Text>
                    </View>
                    <Text className="text-slate-600 dark:text-slate-400 text-[10px] mt-0.5">
                      {formatEventDate(detail.tarih)}
                      {detail.elle ? " · elle girildi" : " · yoklamadan türetildi"}
                    </Text>
                    {detail.aciklama ? (
                      <Text className="text-slate-600 dark:text-slate-500 text-[10px] mt-1 italic">
                        {detail.aciklama}
                      </Text>
                    ) : null}

                    <View className="flex-row mt-2">
                      {detail.tur === ABSENCE_TYPE.MAZERETLI ? (
                        <TouchableOpacity
                          onPress={() => void handleSetType(detail, ABSENCE_TYPE.MAZERETSIZ)}
                          disabled={busy}
                          className="mr-2 px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30"
                        >
                          <Text className="text-rose-600 dark:text-rose-400 text-[10px] font-bold">
                            Mazeretsiz Yap
                          </Text>
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity
                          onPress={() => void handleSetType(detail, ABSENCE_TYPE.MAZERETLI)}
                          disabled={busy}
                          className="mr-2 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30"
                        >
                          <Text className="text-amber-600 dark:text-amber-400 text-[10px] font-bold">
                            Mazeretli İşaretle
                          </Text>
                        </TouchableOpacity>
                      )}

                      {detail.elle && (
                        <TouchableOpacity
                          onPress={() => handleRemoveManual(detail)}
                          disabled={busy}
                          className="px-3 py-1.5 rounded-lg bg-slate-200/60 dark:bg-slate-700/60 border border-slate-300 dark:border-slate-600"
                        >
                          <Text className="text-slate-700 dark:text-slate-300 text-[10px] font-bold">
                            Kaydı Sil
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                ))
              )}

              <TouchableOpacity
                onPress={() => setShowEventPicker((current) => !current)}
                className="mt-1 mb-3"
              >
                <View className="flex-row items-center">
                  <AppIcon
                    name={showEventPicker ? "chevron-up-outline" : "add-circle-outline"}
                    size={14}
                  />
                  <Text className="text-indigo-600 dark:text-indigo-400 text-xs font-bold ml-1">
                    {showEventPicker ? "Etkinlik listesini kapat" : "Elle devamsızlık ekle"}
                  </Text>
                </View>
              </TouchableOpacity>

              {showEventPicker && (
                <View className="mb-4">
                  {events.length === 0 ? (
                    <Text className="text-slate-600 dark:text-slate-400 text-xs">
                      Bu kulüpte etkinlik bulunmuyor.
                    </Text>
                  ) : (
                    events.map((event) => {
                      const ekli = mevcutEventIdler.has(event.id);
                      return (
                        <TouchableOpacity
                          key={event.id}
                          onPress={() => void handleAddAbsence(event)}
                          disabled={ekli || busy}
                          className={`p-2.5 rounded-lg mb-1.5 border ${
                            ekli
                              ? "bg-white/40 dark:bg-slate-800/40 border-slate-900/10 dark:border-white/10"
                              : "bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700"
                          }`}
                        >
                          <Text
                            className={`text-[11px] font-semibold ${
                              ekli
                                ? "text-slate-600 dark:text-slate-500"
                                : "text-slate-900 dark:text-white"
                            }`}
                            numberOfLines={1}
                          >
                            {event.baslik}
                          </Text>
                          <Text className="text-slate-600 dark:text-slate-500 text-[9px] mt-0.5">
                            {formatEventDate(event.tarih)}
                            {ekli ? " · kayıt var" : ""}
                          </Text>
                        </TouchableOpacity>
                      );
                    })
                  )}
                </View>
              )}

              <View className="mb-6">
                <Button
                  title="Yaptırım Uygula"
                  variant="danger"
                  onPress={() => {
                    setSelectedPreset(null);
                    setSebep("");
                    setSanctionOpen(true);
                  }}
                />
              </View>
            </KeyboardAwareScrollView>
          </View>

          {/* YAPTIRIM SEÇİM KATMANI */}
          {sanctionOpen && selectedRow && (
            <View className="absolute inset-0 bg-black/80 justify-center px-4">
              <View className="bg-slate-50 dark:bg-slate-900 rounded-2xl border border-slate-300 dark:border-slate-700 max-h-[88%]">
                <View className="flex-row items-center justify-between px-4 pt-4 pb-2">
                  <View className="flex-1 mr-2">
                    <Text className="text-slate-900 dark:text-white font-bold text-base">
                      Yaptırım Uygula
                    </Text>
                    <Text
                      className="text-slate-600 dark:text-slate-400 text-[10px]"
                      numberOfLines={1}
                    >
                      {selectedRow.ad || selectedRow.email}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setSanctionOpen(false)}
                    hitSlop={8}
                    className="bg-white dark:bg-slate-800 p-2 rounded-full w-8 h-8 items-center justify-center"
                  >
                    <AppIcon name="close" size={18} tone="muted" />
                  </TouchableOpacity>
                </View>

                <KeyboardAwareScrollView
                  className="px-4"
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  bottomOffset={24}
                >
                  {selectedSanctionState.active ? (
                    <View className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-3 mb-4">
                      <View className="flex-row items-center">
                        <AppIcon name="ban-outline" size={14} tone="danger" />
                        <Text className="text-amber-600 dark:text-amber-400 text-[11px] font-bold ml-1.5">
                          Aktif yaptırım
                        </Text>
                      </View>
                      <Text className="text-slate-700 dark:text-slate-300 text-[11px] mt-1">
                        {selectedSanctionState.detay}
                      </Text>
                      <TouchableOpacity
                        onPress={handleClearSanction}
                        disabled={busy}
                        className="mt-2 self-start px-3 py-1.5 rounded-lg bg-slate-200/60 dark:bg-slate-700/60 border border-slate-300 dark:border-slate-600"
                      >
                        <Text className="text-slate-800 dark:text-slate-200 text-[10px] font-bold">
                          Yaptırımı Kaldır
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <Text className="text-slate-600 dark:text-slate-400 text-[11px] mb-3 leading-4">
                      Üye, seçilen süre veya etkinlik sayısı boyunca kulüp etkinliklerine katılamaz.
                    </Text>
                  )}

                  <Text className="text-slate-900 dark:text-white text-xs font-bold mb-2">
                    Etkinlik Yasağı
                  </Text>
                  <View className="flex-row flex-wrap justify-between mb-2">
                    {SANCTION_PRESETS.map((preset) => {
                      const secili = selectedPreset === preset.id;
                      return (
                        <TouchableOpacity
                          key={preset.id}
                          onPress={() => setSelectedPreset(preset.id)}
                          className={`w-[48%] mb-2 py-2.5 rounded-xl border items-center ${
                            secili
                              ? "bg-rose-600/20 border-rose-500"
                              : "bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700"
                          }`}
                        >
                          <Text
                            className={`text-[11px] font-bold ${
                              secili
                                ? "text-rose-700 dark:text-rose-300"
                                : "text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            {preset.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <TextInput
                    value={sebep}
                    onChangeText={setSebep}
                    placeholder="Sebep (opsiyonel)"
                    placeholderTextColor="#8496B4"
                    className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs mb-3"
                  />

                  <Button
                    title="Yaptırımı Uygula"
                    variant="danger"
                    loading={busy}
                    disabled={!selectedPreset}
                    onPress={() => void handleApplySanction()}
                  />

                  <View className="h-px bg-white dark:bg-slate-800 my-4" />

                  <Text className="text-slate-900 dark:text-white text-xs font-bold mb-2">
                    Diğer İşlemler
                  </Text>
                  <TouchableOpacity
                    onPress={() => void handleToggleMemberStatus()}
                    disabled={busy}
                    className="bg-slate-200/70 dark:bg-slate-700/70 py-3 rounded-xl items-center mb-2"
                  >
                    <Text className="text-slate-800 dark:text-slate-200 font-bold text-xs">
                      {selectedRow.status === MEMBERSHIP_STATUS.ACTIVE
                        ? "Üyeyi Pasife Al"
                        : "Üyeyi Aktif Yap"}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={handleRemoveMember}
                    disabled={busy}
                    className="bg-rose-500/10 dark:bg-rose-950/60 border border-rose-600/50 py-3 rounded-xl items-center mb-6"
                  >
                    <Text className="text-rose-600 dark:text-rose-400 font-bold text-xs">
                      Kulüpten Çıkar
                    </Text>
                  </TouchableOpacity>
                </KeyboardAwareScrollView>
              </View>
            </View>
          )}
        </KeyboardAvoidingView>
      </Modal>
    </KeyboardAwareScrollView>
  );
}
