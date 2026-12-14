import React, { useEffect, useMemo, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, Alert, ActivityIndicator } from "react-native";
import { Timestamp } from "firebase/firestore";
import KeyboardAwareScrollView from "../components/KeyboardAwareScrollView";
import { AppIcon } from "../components/AppIcon";
import { getEventById, updateEvent } from "../services/eventService";
import { endOfDayIso, formatShortDateTime } from "../lib/eventDate";
import DateRangePickerModal from "../components/DateRangePickerModal";
import { EVENT_STATUS, EventStatus, TARGET_AUDIENCE, TargetAudience } from "../types";

interface EditEventScreenProps {
  onBack?: () => void;
  navigation?: {
    goBack?: () => void;
  };
  route?: {
    params?: {
      eventId?: string;
    };
  };
  // Kulüp yönetim panelinden açıldığında hedef kitle seçimi gizlenir;
  // etkinlik her zaman kulüp üyelerine yönelik kalır.
  clubMode?: boolean;
}

export default function EditEventScreen({
  onBack,
  navigation,
  route,
  clubMode = false,
}: EditEventScreenProps) {
  const eventId = route?.params?.eventId;

  const [baslik, setBaslik] = useState("");
  const [aciklama, setAciklama] = useState("");
  const [konum, setKonum] = useState("");
  const [tarihGirdi, setTarihGirdi] = useState("");
  const [kontenjan, setKontenjan] = useState("");
  const [gorselUrl, setGorselUrl] = useState("");
  const [bitisTarihi, setBitisTarihi] = useState<number | null>(null);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [hedefKitle, setHedefKitle] = useState<TargetAudience>(TARGET_AUDIENCE.EVERYONE);
  const [status, setStatus] = useState<EventStatus>(EVENT_STATUS.PUBLISHED);
  const [isClubEvent, setIsClubEvent] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const loadEvent = async () => {
      if (!eventId) {
        Alert.alert("Hata", "Etkinlik bulunamadı.");
        setLoading(false);
        return;
      }

      try {
        const event = await getEventById(eventId);
        if (!event) {
          Alert.alert("Hata", "Etkinlik bulunamadı.");
          return;
        }

        setBaslik(event.baslik || "");
        setAciklama(event.aciklama || "");
        setKonum(event.konum || "");
        setGorselUrl(event.gorselUrl || "");
        setHedefKitle(
          clubMode ? TARGET_AUDIENCE.CLUB_MEMBERS : event.hedef_kitle || TARGET_AUDIENCE.EVERYONE,
        );
        setStatus(event.status || EVENT_STATUS.PUBLISHED);
        setIsClubEvent(Boolean(event.club_id));
        setKontenjan(
          event.kontenjan !== null && event.kontenjan !== undefined ? String(event.kontenjan) : "",
        );

        const bitisMs =
          typeof event.bitis_tarihi === "string" ? new Date(event.bitis_tarihi).getTime() : NaN;
        setBitisTarihi(Number.isFinite(bitisMs) ? bitisMs : null);

        if (event.tarih) {
          const d =
            typeof event.tarih === "string"
              ? new Date(event.tarih.replace(" ", "T"))
              : typeof event.tarih === "object" && typeof event.tarih.seconds === "number"
                ? new Date(event.tarih.seconds * 1000)
                : null;

          if (d && !isNaN(d.getTime())) {
            const pad = (n: number) => n.toString().padStart(2, "0");
            setTarihGirdi(
              `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`,
            );
          }
        }
      } catch (error) {
        console.log("Etkinlik yükleme hatası:", error);
        Alert.alert("Hata", "Etkinlik bilgileri yüklenemedi.");
      } finally {
        setLoading(false);
      }
    };

    loadEvent();
  }, [eventId, clubMode]);

  const handleGoBack = () => {
    if (onBack) {
      onBack();
    } else if (navigation?.goBack) {
      navigation.goBack();
    }
  };

  // Kulüp etkinliklerinde "Kulüp Üyeleri" hedefi de seçilebilir olmalı;
  // aksi hâlde mevcut değer ekranda hiç seçili görünmez.
  const audienceOptions = useMemo(() => {
    const options: { label: string; value: TargetAudience }[] = [
      { label: "Genel", value: TARGET_AUDIENCE.EVERYONE },
      { label: "Admin", value: TARGET_AUDIENCE.ALL_ADMINS },
      { label: "Yönetici", value: TARGET_AUDIENCE.ALL_MANAGERS },
    ];

    if (isClubEvent) {
      options.push({ label: "Kulüp Üyeleri", value: TARGET_AUDIENCE.CLUB_MEMBERS });
    }

    return options;
  }, [isClubEvent]);

  const convertToDateObject = (input: string): Date | null => {
    const trimmed = input.trim();
    if (!trimmed) return null;
    let d = new Date(trimmed.replace(" ", "T"));
    if (!isNaN(d.getTime())) return d;

    const parts = trimmed.split(/[\s.:/-]+/);
    if (parts.length >= 3) {
      const day = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const year = parseInt(parts[2], 10);
      const hour = parts[3] ? parseInt(parts[3], 10) : 0;
      const minute = parts[4] ? parseInt(parts[4], 10) : 0;

      d = new Date(year, month, day, hour, minute);
      if (!isNaN(d.getTime())) return d;
    }
    return null;
  };

  const handleUpdate = async () => {
    if (!eventId) return;

    if (!baslik.trim() || !aciklama.trim() || !konum.trim() || !tarihGirdi.trim()) {
      Alert.alert("Hata", "Lütfen tüm zorunlu alanları doldurun.");
      return;
    }

    const eventDateObj = convertToDateObject(tarihGirdi);
    if (!eventDateObj) {
      Alert.alert("Hatalı Tarih", "Örn format: 15.11.2026 14:30");
      return;
    }

    try {
      setSaving(true);
      await updateEvent(eventId, {
        baslik: baslik.trim(),
        aciklama: aciklama.trim(),
        konum: konum.trim(),
        tarih: Timestamp.fromDate(eventDateObj),
        kontenjan: kontenjan.trim() ? parseInt(kontenjan, 10) : null,
        gorselUrl: gorselUrl.trim(),
        hedef_kitle: clubMode ? TARGET_AUDIENCE.CLUB_MEMBERS : hedefKitle,
        status,
        bitis_tarihi: bitisTarihi ? endOfDayIso(bitisTarihi) : null,
      });

      Alert.alert("Başarılı", "Etkinlik başarıyla güncellendi.");
      handleGoBack();
    } catch (error) {
      console.error("Güncelleme hatası:", error);
      Alert.alert("Hata", "Etkinlik güncellenirken bir sorun oluştu.");
    } finally {
      setSaving(false);
    }
  };

  const bitisEtiketi = bitisTarihi
    ? new Date(bitisTarihi).toLocaleDateString("tr-TR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : "Süresiz (bitiş tarihi yok)";

  if (loading) {
    return (
      <View className="flex-1 bg-slate-50 dark:bg-slate-900 justify-center items-center">
        <ActivityIndicator size="large" color="#5C8FD9" />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-slate-50 dark:bg-slate-900">
      <KeyboardAwareScrollView
        className="flex-1 px-4 py-4"
        contentContainerStyle={{ paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
        // Klavye açıkken butonlara ilk dokunuşun yutulmasını engeller.
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        bottomOffset={28}
      >
        <View className="flex-row items-center mb-6">
          <View className="w-9" />
          <Text
            className="text-slate-900 dark:text-white font-bold text-lg text-center flex-1"
            numberOfLines={1}
          >
            Etkinliği Düzenle
          </Text>
          <TouchableOpacity
            onPress={handleGoBack}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Vazgeç"
            className="w-9 h-9 rounded-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 items-center justify-center"
          >
            <AppIcon name="close" size={18} tone="muted" />
          </TouchableOpacity>
        </View>

        <View className="gap-4">
          {/* Hedef Kitle — yalnızca sistem yöneticisi düzenlemesinde gösterilir */}
          {!clubMode && (
            <View>
              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-2">
                Hedef Kitle
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {audienceOptions.map((item) => {
                  const isSelected = hedefKitle === item.value;

                  return (
                    <TouchableOpacity
                      key={item.value}
                      onPress={() => setHedefKitle(item.value)}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      className={`py-3 px-3 rounded-xl border items-center ${
                        isSelected
                          ? "bg-indigo-600 border-indigo-500"
                          : "bg-indigo-500/10 border-indigo-500/30"
                      }`}
                      style={{ minWidth: "30%", flexGrow: 1 }}
                    >
                      <Text
                        className={`text-xs font-semibold ${
                          isSelected ? "text-white" : "text-indigo-700 dark:text-indigo-300"
                        }`}
                      >
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {/* Durum (Yayınla / Taslak) */}
          <View className="flex-row gap-3">
            <TouchableOpacity
              onPress={() => setStatus(EVENT_STATUS.PUBLISHED)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityState={{ selected: status === EVENT_STATUS.PUBLISHED }}
              className={`flex-1 py-3 rounded-xl border items-center ${
                status === EVENT_STATUS.PUBLISHED
                  ? "bg-emerald-600 border-emerald-500"
                  : "bg-emerald-500/10 border-emerald-500/30"
              }`}
            >
              <Text
                className={`text-xs font-semibold ${
                  status === EVENT_STATUS.PUBLISHED
                    ? "text-white"
                    : "text-emerald-700 dark:text-emerald-300"
                }`}
              >
                Yayınla
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setStatus(EVENT_STATUS.DRAFT)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityState={{ selected: status === EVENT_STATUS.DRAFT }}
              className={`flex-1 py-3 rounded-xl border items-center ${
                status === EVENT_STATUS.DRAFT
                  ? "bg-amber-600 border-amber-500"
                  : "bg-amber-500/10 border-amber-500/30"
              }`}
            >
              <Text
                className={`text-xs font-semibold ${
                  status === EVENT_STATUS.DRAFT
                    ? "text-white"
                    : "text-amber-700 dark:text-amber-300"
                }`}
              >
                Taslak
              </Text>
            </TouchableOpacity>
          </View>

          {/* Başlık ve Konum */}
          <View className="flex-row gap-3">
            <View className="flex-1">
              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-2">
                Başlık *
              </Text>
              <TextInput
                value={baslik}
                onChangeText={setBaslik}
                placeholder="Etkinlik adı"
                placeholderTextColor="#8496B4"
                className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white px-3.5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 text-sm"
              />
            </View>
            <View className="flex-1">
              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-2">
                Konum *
              </Text>
              <TextInput
                value={konum}
                onChangeText={setKonum}
                placeholder="Salon A"
                placeholderTextColor="#8496B4"
                className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white px-3.5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 text-sm"
              />
            </View>
          </View>

          {/* Açıklama */}
          <View>
            <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-2">
              Açıklama *
            </Text>
            <TextInput
              value={aciklama}
              onChangeText={setAciklama}
              placeholder="Etkinlik detayları..."
              placeholderTextColor="#8496B4"
              className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white px-3.5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 text-sm h-28"
              multiline
              textAlignVertical="top"
            />
          </View>

          {/* Tarih ve Kontenjan */}
          <View className="flex-row gap-3">
            <View className="flex-[2]">
              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-2">
                Tarih (GG.AA.YYYY SS:DD) *
              </Text>
              <TextInput
                value={tarihGirdi}
                onChangeText={setTarihGirdi}
                placeholder="15.11.2026 14:30"
                placeholderTextColor="#8496B4"
                className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white px-3.5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 text-sm"
              />
            </View>
            <View className="flex-1">
              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-2">
                Kontenjan
              </Text>
              <TextInput
                value={kontenjan}
                onChangeText={setKontenjan}
                keyboardType="numeric"
                placeholder="Sınırsız"
                placeholderTextColor="#8496B4"
                className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white px-3.5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 text-sm"
              />
            </View>
          </View>

          {/* Son Yayın Tarihi */}
          <View>
            <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-2">
              Son Yayın Tarihi (Opsiyonel)
            </Text>
            <View className="flex-row items-center gap-2">
              <TouchableOpacity
                onPress={() => setDatePickerOpen(true)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Son yayın tarihi seç"
                className="flex-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-3 flex-row items-center justify-between"
              >
                <Text
                  className={`text-sm ${
                    bitisTarihi
                      ? "text-slate-900 dark:text-white font-semibold"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {bitisEtiketi}
                </Text>
                <AppIcon name="calendar-outline" size={14} tone="muted" />
              </TouchableOpacity>

              {bitisTarihi != null && (
                <TouchableOpacity
                  onPress={() => setBitisTarihi(null)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Son yayın tarihini temizle"
                  className="px-3.5 py-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                >
                  <Text className="text-rose-600 dark:text-rose-400 text-[11px] font-bold">
                    Temizle
                  </Text>
                </TouchableOpacity>
              )}
            </View>
            <Text className="text-slate-600 dark:text-slate-500 text-[10px] mt-1.5">
              Boş bırakılırsa etkinlik süresiz yayında kalır. Tarih geçtiğinde etkinlik listelerden
              kalkar; yoklama ve devamsızlık kayıtları korunur.
            </Text>
            {!!bitisTarihi && (
              <Text className="text-slate-600 dark:text-slate-500 text-[10px] mt-1">
                Seçili bitiş: {formatShortDateTime(new Date(bitisTarihi).toISOString())}
              </Text>
            )}
          </View>

          {/* Görsel URL */}
          <View>
            <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-2">
              Görsel URL (Opsiyonel)
            </Text>
            <TextInput
              value={gorselUrl}
              onChangeText={setGorselUrl}
              placeholder="https://..."
              placeholderTextColor="#8496B4"
              className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white px-3.5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs"
            />
          </View>
        </View>

        {/* Kaydet Butonu */}
        <TouchableOpacity
          onPress={handleUpdate}
          disabled={saving}
          activeOpacity={0.8}
          className="bg-indigo-600 py-3.5 rounded-xl items-center mt-8"
        >
          {saving ? (
            <ActivityIndicator color="#ffffff" size="small" />
          ) : (
            <Text className="text-slate-900 dark:text-white font-bold text-sm">
              Değişiklikleri Kaydet
            </Text>
          )}
        </TouchableOpacity>
      </KeyboardAwareScrollView>

      <DateRangePickerModal
        visible={datePickerOpen}
        mode="single"
        initialStart={bitisTarihi}
        initialEnd={bitisTarihi}
        onClose={() => setDatePickerOpen(false)}
        onApply={(start) => {
          setBitisTarihi(start);
          setDatePickerOpen(false);
        }}
        onClear={() => setBitisTarihi(null)}
      />
    </View>
  );
}
