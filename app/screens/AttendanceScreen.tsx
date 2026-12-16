import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  ScrollView,
  Share,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { AppIcon } from "../components/AppIcon";
import { getErrorMessage } from "../lib/errors";
import { parseAttendanceQrValue } from "../lib/attendanceQr";
import { formatShortDateTime } from "../lib/eventDate";
import {
  attendanceService,
  CheckInResult,
  EventRoster,
  RosterEntry,
} from "../services/attendanceService";
import { getEventById } from "../services/eventService";
import { membershipService } from "../services/membershipService";
import { useAuthStore } from "../store/authStore";

interface AttendanceScreenProps {
  eventId: string;
  eventTitle: string;
  onBack: () => void;
}

interface ScanFeedback {
  type: "success" | "warning" | "error";
  title: string;
  message: string;
  person?: string;
}

const FEEDBACK_STYLES = {
  success: {
    container: "bg-emerald-500/10 border-emerald-500/35",
    title: "text-emerald-600 dark:text-emerald-400",
  },
  warning: {
    container: "bg-amber-500/10 border-amber-500/35",
    title: "text-amber-600 dark:text-amber-400",
  },
  error: {
    container: "bg-rose-500/10 border-rose-500/35",
    title: "text-rose-600 dark:text-rose-400",
  },
};

// Kamera alanı ve tarama çerçevesi ölçüleri (çerçeve çizimi ve doğrulama aynı değerleri kullanır).
const CAMERA_HEIGHT = 330;
const FRAME_MARGIN_X = 40;
const FRAME_MARGIN_Y = 56;
const FRAME_EDGE_PADDING = 8;

// QR kodun tamamı çerçevenin içinde mi? Kamera kenarından görünen kısmi
// okumaları engellemek için barkod sınırları çerçeveyle karşılaştırılır.
const isQrInsideFrame = (
  result: BarcodeScanningResult,
  size: { width: number; height: number },
): boolean => {
  if (!size.width || !size.height) return true;

  const origin = result.bounds?.origin;
  const boundsSize = result.bounds?.size;
  if (!origin || !boundsSize?.width || !boundsSize?.height) return true;

  const left = FRAME_MARGIN_X + FRAME_EDGE_PADDING;
  const top = FRAME_MARGIN_Y + FRAME_EDGE_PADDING;
  const right = size.width - FRAME_MARGIN_X - FRAME_EDGE_PADDING;
  const bottom = size.height - FRAME_MARGIN_Y - FRAME_EDGE_PADDING;

  return (
    origin.x >= left &&
    origin.y >= top &&
    origin.x + boundsSize.width <= right &&
    origin.y + boundsSize.height <= bottom
  );
};

type RosterFilter = "tumu" | "gelen" | "gelmedi" | "kayitsiz";

const ROSTER_FILTERS: Array<{ key: RosterFilter; label: string }> = [
  { key: "tumu", label: "Tümü" },
  { key: "gelen", label: "Gelen" },
  { key: "gelmedi", label: "Gelmedi" },
  { key: "kayitsiz", label: "Kayıtsız" },
];

export default function AttendanceScreen({ eventId, eventTitle, onBack }: AttendanceScreenProps) {
  const user = useAuthStore((state) => state.user);

  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [feedback, setFeedback] = useState<ScanFeedback | null>(null);
  const [roster, setRoster] = useState<EventRoster | null>(null);
  const [loadingRoster, setLoadingRoster] = useState(true);
  const [filter, setFilter] = useState<RosterFilter>("tumu");
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [cameraSize, setCameraSize] = useState({ width: 0, height: 0 });
  const [insideHint, setInsideHint] = useState(false);
  const hintAtRef = useRef(0);
  const scanLockRef = useRef(false);

  // Yoklama yetkisi: yalnızca etkinliğin bağlı olduğu kulübün aktif yöneticileri.
  // Sistem yöneticisi yoklama alamaz; aynı kulüpteki birden fazla yönetici
  // aynı anda yoklama alabilir.
  useEffect(() => {
    let active = true;

    const checkAuthorization = async () => {
      if (!eventId || !user) {
        if (active) setAuthorized(false);
        return;
      }

      try {
        const event = await getEventById(eventId);
        const clubId = event?.club_id || "";

        if (!clubId) {
          if (active) setAuthorized(false);
          return;
        }

        const isManager = await membershipService.isClubManager(clubId, user.uid);
        if (active) setAuthorized(isManager);
      } catch (error) {
        if (active) {
          setAuthorized(false);
          Alert.alert(
            "Yetki Doğrulanamadı",
            getErrorMessage(
              error,
              "Yoklama yetkiniz kontrol edilemedi. Bağlantınızı kontrol edip tekrar deneyin.",
            ),
          );
        }
      }
    };

    checkAuthorization();
    return () => {
      active = false;
    };
  }, [eventId, user]);

  const loadRoster = useCallback(async () => {
    if (!eventId) return;

    try {
      setRoster(await attendanceService.getEventRoster(eventId));
    } catch (error) {
      Alert.alert(
        "Katılım Listesi Yüklenemedi",
        getErrorMessage(error, "Katılım listesi alınamadı. Bağlantınızı kontrol edip tekrar deneyin."),
      );
    } finally {
      setLoadingRoster(false);
    }
  }, [eventId]);

  useEffect(() => {
    if (authorized) loadRoster();
  }, [authorized, loadRoster]);

  const filteredEntries = useMemo(() => {
    if (!roster) return [];

    switch (filter) {
      case "gelen":
        return roster.entries.filter((entry) => entry.geldi);
      case "gelmedi":
        return roster.entries.filter((entry) => !entry.geldi);
      case "kayitsiz":
        return roster.entries.filter((entry) => entry.geldi && !entry.kayitli);
      default:
        return roster.entries;
    }
  }, [roster, filter]);

  const handleBarcodeScanned = async (result: BarcodeScanningResult) => {
    if (!scanning || processing || scanLockRef.current || !user) return;

    // Kod çerçevenin tamamına yerleşmeden okunmaz; kullanıcıya ipucu gösterilir.
    if (!isQrInsideFrame(result, cameraSize)) {
      const now = Date.now();
      if (now - hintAtRef.current > 400) {
        hintAtRef.current = now;
        setInsideHint(true);
      }
      return;
    }

    setInsideHint(false);
    scanLockRef.current = true;

    const parsed = parseAttendanceQrValue(result.data);
    if (parsed.status !== "ok") {
      setScanning(false);
      setFeedback({
        type: "error",
        title: parsed.status === "expired" ? "Kodun Süresi Doldu" : "Geçersiz QR Kod",
        message:
          parsed.status === "expired"
            ? "QR kod 30 saniyede bir yenilenir. Üyeden güncel kodu göstermesini isteyin."
            : "Bu kod bir kulüp yoklama koduna ait değil.",
      });
      scanLockRef.current = false;
      return;
    }

    setProcessing(true);
    setScanning(false);

    try {
      const checkIn: CheckInResult = await attendanceService.checkIn(
        eventId,
        parsed.userId,
        user.uid,
      );

      const isSuccess = checkIn.status === "basarili";

      let message = "Katılım kaydı başarıyla oluşturuldu.";
      if (!isSuccess) {
        message = "Bu kullanıcı bu etkinlik için daha önce yoklama vermiş.";
      } else if (!checkIn.kayitli) {
        message = checkIn.kontenjanDolu
          ? "Bu kişi katılacağım işaretlememiş; kontenjan dolu olduğu hâlde kapıda katılım olarak kaydedildi."
          : "Bu kişi katılacağım işaretlememiş; kapıda katılım olarak kaydedildi.";
      }

      setFeedback({
        type: isSuccess ? (checkIn.kayitli ? "success" : "warning") : "warning",
        title: isSuccess
          ? checkIn.kayitli
            ? "Yoklama Kaydedildi"
            : "Kayıt Dışı Katılım"
          : "Zaten Yoklamada",
        message,
        person: checkIn.user_ad,
      });

      await loadRoster();
    } catch (error) {
      setFeedback({
        type: "error",
        title: "Yoklama Alınamadı",
        message: getErrorMessage(error, "Beklenmeyen bir hata oluştu."),
      });
    } finally {
      setProcessing(false);
      scanLockRef.current = false;
    }
  };

  const startNewScan = () => {
    scanLockRef.current = false;
    hintAtRef.current = 0;
    setInsideHint(false);
    setFeedback(null);
    setProcessing(false);
    setScanning(true);
  };

  // Telefonu biten veya kodu açılamayan üyeler için yönetici, listeden
  // onay vererek yoklama işaretleyebilir. Kayıt yine yönetici adına tutulur.
  const markManually = async (entry: RosterEntry) => {
    if (!user) return;

    setProcessing(true);
    try {
      await attendanceService.checkIn(eventId, entry.user_id, user.uid);
      setFeedback({
        type: "success",
        title: "Manuel Yoklama Kaydedildi",
        message: "Yönetici tarafından listeden işaretlendi.",
        person: entry.ad,
      });
      await loadRoster();
    } catch (error) {
      setFeedback({
        type: "error",
        title: "Yoklama Alınamadı",
        message: getErrorMessage(error, "Beklenmeyen bir hata oluştu."),
      });
    } finally {
      setProcessing(false);
    }
  };

  const confirmManualCheckIn = (entry: RosterEntry) => {
    Alert.alert(
      "Manuel Yoklama",
      `${entry.ad} için yoklama kaydı oluşturulsun mu? Bu işlem yönetici adına kaydedilir.`,
      [
        { text: "Vazgeç", style: "cancel" },
        { text: "Kaydet", onPress: () => markManually(entry) },
      ],
    );
  };

  const handleShareList = async () => {
    if (!roster) return;

    const gelenler = roster.entries.filter((entry) => entry.geldi);
    const gelmeyenler = roster.entries.filter((entry) => !entry.geldi);

    const lines = [
      `${eventTitle} - Yoklama Özeti`,
      `Kontenjan: ${roster.kontenjan ?? "Sınırsız"}`,
      `Katılım listesi: ${roster.kayitliSayisi} · Gelen: ${roster.gelenSayisi} · Gelmedi: ${roster.gelmeyenSayisi}`,
    ];

    if (roster.kayitsizGelenSayisi > 0) {
      lines.push(`Kayıt dışı katılım: ${roster.kayitsizGelenSayisi}`);
    }

    lines.push("", "GELENLER");
    if (gelenler.length === 0) {
      lines.push("- Yok");
    } else {
      gelenler.forEach((entry) => {
        const saat = entry.zaman_damgasi ? ` (${formatShortDateTime(entry.zaman_damgasi)})` : "";
        lines.push(`- ${entry.ad}${saat}`);
      });
    }

    lines.push("", "GELMEYENLER");
    if (gelmeyenler.length === 0) {
      lines.push("- Yok");
    } else {
      gelmeyenler.forEach((entry) => lines.push(`- ${entry.ad}`));
    }

    try {
      await Share.share({ message: lines.join("\n") });
    } catch (error) {
      Alert.alert("Paylaşılamadı", getErrorMessage(error, "Liste paylaşılamadı."));
    }
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  if (!eventId) {
    return (
      <View className="flex-1 bg-slate-50 dark:bg-slate-900 p-4">
        <View className="flex-1 items-center justify-center">
          <View className="mb-3">
            <AppIcon name="warning-outline" size={40} tone="warning" />
          </View>
          <Text className="text-slate-900 dark:text-white font-bold text-lg">
            Etkinlik Bulunamadı
          </Text>
          <Text className="text-slate-600 dark:text-slate-400 text-xs text-center mt-1">
            Yoklama almak için etkinlikler ekranından bir etkinlik seçin.
          </Text>
        </View>
      </View>
    );
  }

  if (authorized === null) {
    return (
      <View className="flex-1 bg-slate-50 dark:bg-slate-900 items-center justify-center">
        <ActivityIndicator size="large" color="#5C8FD9" />
        <Text className="text-slate-600 dark:text-slate-400 text-xs mt-3">
          Yetki kontrol ediliyor...
        </Text>
      </View>
    );
  }

  if (!authorized) {
    return (
      <View className="flex-1 bg-slate-50 dark:bg-slate-900 p-4">
        <View className="flex-1 items-center justify-center">
          <View className="mb-3">
            <AppIcon name="lock-closed-outline" size={40} tone="muted" />
          </View>
          <Text className="text-slate-900 dark:text-white font-bold text-lg">Yetkisiz Erişim</Text>
          <Text className="text-slate-600 dark:text-slate-400 text-xs text-center mt-1">
            Yoklama almak yalnızca etkinliğin bağlı olduğu kulübün aktif yöneticilerine açıktır.
          </Text>
        </View>
      </View>
    );
  }

  if (!permission) {
    return (
      <View className="flex-1 bg-slate-50 dark:bg-slate-900 items-center justify-center">
        <ActivityIndicator size="large" color="#5C8FD9" />
        <Text className="text-slate-600 dark:text-slate-400 text-xs mt-3">
          Kamera hazırlanıyor...
        </Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View className="flex-1 bg-slate-50 dark:bg-slate-900 p-4">
        <View className="flex-1 items-center justify-center px-6">
          <View className="mb-3">
            <AppIcon name="camera-outline" size={40} tone="muted" />
          </View>
          <Text className="text-slate-900 dark:text-white font-bold text-lg text-center">
            Kamera İzni Gerekli
          </Text>
          <Text className="text-slate-600 dark:text-slate-400 text-xs text-center mt-2 leading-5">
            Üyelerin QR kodlarını okutabilmek için kamera erişimine izin vermeniz gerekiyor.
          </Text>
          <TouchableOpacity
            onPress={requestPermission}
            className="bg-indigo-600 px-6 py-3 rounded-xl mt-5"
          >
            <Text className="text-white font-bold text-sm">Kamera İzni Ver</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const feedbackStyle = feedback ? FEEDBACK_STYLES[feedback.type] : null;
  const kayitliGelenSayisi = roster
    ? roster.entries.filter((entry) => entry.geldi && entry.kayitli).length
    : 0;
  const katilimOrani =
    roster && roster.kayitliSayisi > 0
      ? Math.round((kayitliGelenSayisi / roster.kayitliSayisi) * 100)
      : 0;

  return (
    <ScrollView
      className="flex-1 bg-slate-50 dark:bg-slate-900"
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      showsVerticalScrollIndicator={false}
    >
      <Text className="text-2xl font-bold text-slate-900 dark:text-white">Yoklama Al</Text>
      <Text className="text-slate-600 dark:text-slate-400 text-xs mt-1 mb-4" numberOfLines={2}>
        {eventTitle}
      </Text>

      <View className="bg-white/70 dark:bg-slate-800/70 border border-slate-300 dark:border-slate-700 rounded-2xl p-4 mb-4">
        <View className="flex-row items-center justify-between">
          <Text className="text-slate-900 dark:text-white font-bold text-sm">Katılım Özeti</Text>
          <Text className="text-slate-600 dark:text-slate-400 text-[11px]">
            Kontenjan: {roster?.kontenjan ?? "Sınırsız"}
          </Text>
        </View>

        <View className="flex-row mt-3">
          <View className="flex-1 items-center">
            <Text className="text-indigo-700 dark:text-indigo-300 text-lg font-bold">
              {roster?.kayitliSayisi ?? 0}
            </Text>
            <Text className="text-slate-600 dark:text-slate-500 text-[10px]">Katılım Listesi</Text>
          </View>
          <View className="flex-1 items-center">
            <Text className="text-emerald-600 dark:text-emerald-400 text-lg font-bold">
              {roster?.gelenSayisi ?? 0}
            </Text>
            <Text className="text-slate-600 dark:text-slate-500 text-[10px]">Gelen</Text>
          </View>
          <View className="flex-1 items-center">
            <Text className="text-amber-600 dark:text-amber-400 text-lg font-bold">
              {roster?.gelmeyenSayisi ?? 0}
            </Text>
            <Text className="text-slate-600 dark:text-slate-500 text-[10px]">Gelmedi</Text>
          </View>
        </View>

        <View className="h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mt-3 overflow-hidden">
          <View
            style={{ width: `${katilimOrani}%` }}
            className="h-full bg-emerald-500 rounded-full"
          />
        </View>
        <View className="flex-row items-center justify-between mt-1.5">
          <Text className="text-slate-600 dark:text-slate-500 text-[10px]">
            Katılım oranı %{katilimOrani}
          </Text>
          {(roster?.kayitsizGelenSayisi ?? 0) > 0 && (
            <Text className="text-amber-600 dark:text-amber-400 text-[10px]">
              +{roster?.kayitsizGelenSayisi} kayıt dışı katılım
            </Text>
          )}
        </View>
      </View>

      <View className="rounded-2xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-black mb-4">
        <View
          style={{ height: CAMERA_HEIGHT }}
          onLayout={(event) => setCameraSize(event.nativeEvent.layout)}
        >
          {scanning ? (
            <CameraView
              style={{ flex: 1 }}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={processing ? undefined : handleBarcodeScanned}
            />
          ) : (
            <View className="flex-1 items-center justify-center bg-slate-950 px-6">
              <View className="mb-3">
                <AppIcon
                  name={processing ? "time-outline" : "checkmark-circle-outline"}
                  size={40}
                  tone={processing ? "muted" : "success"}
                />
              </View>
              <Text className="text-slate-300 text-sm font-semibold">
                {processing ? "Yoklama kaydediliyor..." : "Tarama tamamlandı"}
              </Text>
              {processing && <ActivityIndicator color="#34d399" className="mt-4" />}
            </View>
          )}

          {scanning && (
            <>
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: FRAME_MARGIN_X,
                  right: FRAME_MARGIN_X,
                  top: FRAME_MARGIN_Y,
                  bottom: FRAME_MARGIN_Y,
                }}
                className={`border-2 rounded-2xl ${
                  insideHint ? "border-amber-400/90" : "border-emerald-400/80"
                }`}
              />
              <View className="absolute bottom-4 left-0 right-0 items-center px-6">
                <Text
                  className={`text-xs font-semibold px-3 py-1.5 rounded-full ${
                    insideHint ? "text-amber-200 bg-amber-950/85" : "text-white bg-slate-950/80"
                  }`}
                >
                  {insideHint
                    ? "QR kodu çerçevenin içine tamamen sığdırın"
                    : "QR kodu çerçeveye hizalayın"}
                </Text>
              </View>
            </>
          )}
        </View>
      </View>

      {feedback && feedbackStyle && (
        <View className={`border rounded-2xl p-4 mb-4 ${feedbackStyle.container}`}>
          <Text className={`font-bold text-sm ${feedbackStyle.title}`}>{feedback.title}</Text>
          {feedback.person && (
            <Text className="text-slate-900 dark:text-white text-base font-semibold mt-1">
              {feedback.person}
            </Text>
          )}
          <Text className="text-slate-700 dark:text-slate-300 text-xs mt-1 leading-4">
            {feedback.message}
          </Text>

          <TouchableOpacity
            onPress={startNewScan}
            className="bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 py-2.5 rounded-xl items-center mt-3"
          >
            <Text className="text-slate-900 dark:text-slate-100 text-xs font-bold">
              Yeni QR Tara
            </Text>
          </TouchableOpacity>
        </View>
      )}

      <View className="bg-white/70 dark:bg-slate-800/70 border border-slate-300 dark:border-slate-700 rounded-2xl p-4">
        <View className="flex-row items-center justify-between mb-3">
          <Text className="text-slate-900 dark:text-white font-bold text-sm">Katılım Listesi</Text>
          <View className="flex-row items-center gap-3">
            <TouchableOpacity onPress={handleShareList} disabled={!roster}>
              <Text className="text-indigo-600 dark:text-indigo-400 text-[11px] font-semibold">
                Paylaş
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={loadRoster}>
              <Text className="text-indigo-600 dark:text-indigo-400 text-[11px] font-semibold">
                Yenile
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <View className="flex-row gap-1.5 mb-3">
          {ROSTER_FILTERS.filter(
            (item) => item.key !== "kayitsiz" || (roster?.kayitsizGelenSayisi ?? 0) > 0,
          ).map((item) => {
            const active = filter === item.key;
            const count =
              item.key === "tumu"
                ? (roster?.entries.length ?? 0)
                : item.key === "gelen"
                  ? (roster?.gelenSayisi ?? 0)
                  : item.key === "gelmedi"
                    ? (roster?.gelmeyenSayisi ?? 0)
                    : (roster?.kayitsizGelenSayisi ?? 0);

            return (
              <TouchableOpacity
                key={item.key}
                onPress={() => setFilter(item.key)}
                activeOpacity={0.7}
                className={`flex-1 items-center justify-center px-1 py-1.5 rounded-full border ${
                  active
                    ? "bg-indigo-500/20 border-indigo-500/60"
                    : "bg-slate-100/60 dark:bg-slate-900/60 border-slate-300 dark:border-slate-700"
                }`}
              >
                <Text
                  numberOfLines={1}
                  className={`text-[10px] font-semibold ${
                    active
                      ? "text-indigo-700 dark:text-indigo-300"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {item.label} ({count})
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {loadingRoster ? (
          <ActivityIndicator color="#5C8FD9" className="my-4" />
        ) : filteredEntries.length === 0 ? (
          <Text className="text-slate-600 dark:text-slate-500 text-xs text-center py-4">
            {roster && roster.entries.length === 0
              ? "Bu etkinlik için katılım listesi ve yoklama kaydı yok."
              : "Bu filtreye uyan kayıt yok."}
          </Text>
        ) : (
          filteredEntries.map((entry) => (
            <View
              key={entry.user_id}
              className="flex-row items-center justify-between py-2.5 border-b border-slate-300/50 dark:border-slate-700/50 last:border-b-0"
            >
              <View className="flex-1 mr-2">
                <Text
                  className="text-slate-800 dark:text-slate-200 text-xs font-semibold"
                  numberOfLines={1}
                >
                  {entry.ad}
                </Text>
                <Text className="text-slate-600 dark:text-slate-500 text-[10px]" numberOfLines={1}>
                  {entry.email}
                </Text>
              </View>
              {entry.geldi ? (
                <View className="items-end">
                  <View className="flex-row items-center">
                    {entry.kayitli ? (
                      <AppIcon name="checkmark-circle-outline" size={11} tone="success" />
                    ) : (
                      <AppIcon name="add-circle-outline" size={11} tone="warning" />
                    )}
                    <Text
                      className={`text-[10px] font-bold ml-1 ${
                        entry.kayitli
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-amber-600 dark:text-amber-400"
                      }`}
                    >
                      {entry.kayitli ? "Geldi" : "Kayıtsız"}
                    </Text>
                  </View>
                  <Text className="text-slate-600 dark:text-slate-500 text-[10px]">
                    {formatShortDateTime(entry.zaman_damgasi)}
                  </Text>
                </View>
              ) : (
                <View className="flex-row items-center gap-2">
                  <View className="flex-row items-center">
                    <AppIcon name="time-outline" size={11} tone="warning" />
                    <Text className="text-amber-600 dark:text-amber-400 text-[10px] font-bold ml-1">
                      Gelmedi
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => confirmManualCheckIn(entry)}
                    disabled={processing}
                    accessibilityRole="button"
                    accessibilityLabel={`${entry.ad} için manuel yoklama`}
                    className={`px-2 py-1 rounded-lg border ${
                      processing
                        ? "bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700"
                        : "bg-indigo-500/20 border-indigo-500/50"
                    }`}
                  >
                    <Text
                      className={`text-[10px] font-bold ${
                        processing
                          ? "text-slate-600 dark:text-slate-500"
                          : "text-indigo-700 dark:text-indigo-300"
                      }`}
                    >
                      Yoklama
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ))
        )}
      </View>

      <TouchableOpacity
        onPress={() =>
          Alert.alert(
            "Yoklama Bilgisi",
            "Yoklama, etkinliğe katılacağını bildiren üyelerin listesiyle karşılaştırılır. Böylece gelenler, gelmeyenler ve listede olmadığı hâlde kapıda katılanlar ayrı ayrı görünür. Üyelerin QR kodu 30 saniyede bir yenilendiği için süresi geçen kodlar reddedilir. Aynı üye aynı etkinlik için yalnızca bir kez yoklama verebilir.",
          )
        }
        className="items-center py-3 mt-2"
      >
        <View className="flex-row items-center">
          <AppIcon name="information-circle-outline" size={14} tone="muted" />
          <Text className="text-slate-600 dark:text-slate-500 text-[11px] ml-1">
            Yoklama nasıl çalışır?
          </Text>
        </View>
      </TouchableOpacity>
    </ScrollView>
  );
}
