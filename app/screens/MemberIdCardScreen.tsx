import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import {
  buildAttendanceQrValue,
  getAttendanceQrRemainingMs,
  getAttendanceQrSlot,
  QR_ROTATION_MS,
} from "../lib/attendanceQr";
import { Card } from "../components/Card";
import { AppIcon } from "../components/AppIcon";
import { useAuthStore } from "../store/authStore";

interface MemberIdCardScreenProps {
  onBack: () => void;
}

// Kodun ne zaman yenileneceğini gösteren sayaç; her saniye kendi başına güncellenir.
const QrCountdown = () => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);

  const remainingMs = getAttendanceQrRemainingMs(now);
  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const progress = Math.round((remainingMs / QR_ROTATION_MS) * 100);

  return (
    <View className="items-center mt-3">
      <View className="w-40 h-1 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
        <View style={{ width: `${progress}%` }} className="h-full bg-indigo-400 rounded-full" />
      </View>
      <Text className="text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold mt-2">
        Kod {remainingSeconds} sn sonra yenilenecek
      </Text>
      <Text className="text-slate-600 dark:text-slate-400 text-[10px] text-center mt-1">
        Kod her 30 saniyede yenilenir; ekran görüntüsüyle yoklama alınamaz.
      </Text>
    </View>
  );
};

export default function MemberIdCardScreen({ onBack }: MemberIdCardScreenProps) {
  const user = useAuthStore((state) => state.user);
  const profile = useAuthStore((state) => state.profile);

  // QR değeri yalnızca 30 saniyelik dilim değiştiğinde yeniden üretilir.
  const [slot, setSlot] = useState(() => getAttendanceQrSlot());

  useEffect(() => {
    const timer = setInterval(() => {
      const nextSlot = getAttendanceQrSlot();
      setSlot((previous) => (previous === nextSlot ? previous : nextSlot));
    }, 500);
    return () => clearInterval(timer);
  }, []);

  const qrValue = useMemo(
    () => (user ? buildAttendanceQrValue(user.uid, slot * QR_ROTATION_MS) : ""),
    [user, slot],
  );

  const isAdmin = profile?.is_admin === true;
  const fullName = `${profile?.ad || ""} ${profile?.soyad || ""}`.trim() || "Öğrenci";
  const studentNo = profile?.student_no?.trim();

  if (isAdmin) {
    return (
      <View className="flex-1 bg-slate-50 dark:bg-slate-900 px-4 pt-4">
        <View className="flex-1 items-center justify-center">
          <View className="mb-3">
            <AppIcon name="lock-closed-outline" size={40} tone="muted" />
          </View>
          <Text className="text-slate-900 dark:text-white font-bold text-lg">
            Üyelere Özel Ekran
          </Text>
          <Text className="text-slate-600 dark:text-slate-400 text-xs text-center mt-1">
            Yoklama QR kodu yalnızca öğrenci üyeler tarafından kullanılabilir.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <ScrollView
      className="flex-1 bg-slate-50 dark:bg-slate-900"
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      showsVerticalScrollIndicator={false}
    >
      <View className="flex-row items-center justify-between mb-6">
        <TouchableOpacity
          onPress={onBack}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Kapat"
          className="w-9 h-9 rounded-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 items-center justify-center"
        >
          <AppIcon name="close" size={18} tone="muted" />
        </TouchableOpacity>
        <Text className="text-slate-600 dark:text-slate-400 text-xs font-bold uppercase">
          Dijital Kimlik
        </Text>
      </View>

      <Text className="text-2xl font-bold text-slate-900 dark:text-white mb-1">
        Öğrenci Kulüp Kimliği
      </Text>
      <Text className="text-slate-600 dark:text-slate-400 text-xs mb-6">
        Etkinlik girişlerinde görevliye bu QR kodu okutunuz.
      </Text>

      <Card className="border border-indigo-500/40 bg-white dark:bg-slate-800 p-6 rounded-2xl shadow-xl">
        <View className="flex-row justify-between items-start mb-6">
          <View className="flex-1 mr-2">
            <Text className="text-indigo-600 dark:text-indigo-400 text-[10px] font-bold tracking-widest uppercase">
              ÜNİVERSİTE KULÜPLER BİRLİĞİ
            </Text>
            <Text className="text-slate-900 dark:text-white text-xl font-bold mt-1">
              {fullName}
            </Text>
            <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5" numberOfLines={1}>
              {profile?.email || user?.email || ""}
            </Text>
            {!!studentNo && (
              <Text className="text-slate-600 dark:text-slate-400 text-[11px] font-mono mt-1">
                Öğrenci No: {studentNo}
              </Text>
            )}
          </View>
          <View className="bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-1 rounded-full">
            <Text className="text-emerald-600 dark:text-emerald-400 text-[10px] font-bold uppercase">
              AKTİF ÜYE
            </Text>
          </View>
        </View>

        <View className="items-center my-4">
          <View className="bg-white rounded-2xl p-4 border-2 border-indigo-400">
            {user ? (
              <QRCode
                value={qrValue}
                size={196}
                color="#0B1730"
                backgroundColor="#ffffff"
                quietZone={6}
                ecl="M"
              />
            ) : (
              <View className="w-48 h-48 items-center justify-center">
                <Text className="text-slate-900 text-xs">QR hazırlanıyor...</Text>
              </View>
            )}
          </View>
          <QrCountdown />
          <Text className="text-slate-600 dark:text-slate-400 text-[11px] mt-3 text-center">
            Bu kod kişiye özeldir. Ekran görüntüsünü başkalarıyla paylaşmayınız.
          </Text>
        </View>

        <View className="pt-4 border-t border-slate-300/80 dark:border-slate-700/80 flex-row justify-between items-center">
          <Text className="text-slate-600 dark:text-slate-500 text-[10px]">
            Dinamik üye doğrulama
          </Text>
          <Text className="text-indigo-600 dark:text-indigo-400 font-mono text-[10px]">
            VER: 2026.1
          </Text>
        </View>
      </Card>

      <View className="bg-white/70 dark:bg-slate-800/70 border border-slate-300 dark:border-slate-700 rounded-2xl p-4 mt-4">
        <View className="flex-row items-center">
          <AppIcon name="pin-outline" size={14} tone="default" />
          <Text className="text-slate-900 dark:text-white text-xs font-semibold ml-1.5">
            Nasıl kullanılır?
          </Text>
        </View>
        <Text className="text-slate-600 dark:text-slate-400 text-[11px] mt-1 leading-4">
          1. Etkinlik girişinde görevli yoklama ekranını açar.{"\n"}
          2. Telefonunuzdaki QR kodu kameraya gösterirsiniz.{"\n"}
          3. Kod 30 saniyede bir yenilenir; süresi geçen kod okutulmaz.{"\n"}
          4. Sistem yoklamanızı kaydeder ve mükerrer girişi engeller.
        </Text>
      </View>
    </ScrollView>
  );
}
