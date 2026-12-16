import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { AppIcon } from "../components/AppIcon";
import { getErrorMessage } from "../lib/errors";
import { formatEventDate, nowMs, toDate, toMillis } from "../lib/eventDate";
import { attendanceService } from "../services/attendanceService";
import { getEvents } from "../services/eventService";
import { useAuthStore } from "../store/authStore";
import { Event } from "../types";

interface EventHistoryScreenProps {
  onBack: () => void;
}

interface HistoryEvent extends Event {
  yoklama_alindi: boolean;
}

export default function EventHistoryScreen({ onBack }: EventHistoryScreenProps) {
  const user = useAuthStore((state) => state.user);

  const [events, setEvents] = useState<HistoryEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadHistory = useCallback(async () => {
    if (!user) return;

    try {
      const [allEvents, attendance] = await Promise.all([
        getEvents(),
        attendanceService.getUserAttendance(user.uid),
      ]);

      const attendedEventIds = new Set(attendance.map((record) => record.event_id));

      // Geçmiş ekranı yalnızca kullanıcının katıldığı etkinlikleri gösterir;
      // süresi dolmuş etkinlikler de geçmişin parçası olduğu için filtrelenmez.
      const history = allEvents
        .filter(
          (event) =>
            event.katilimcilar.includes(user.uid) || attendedEventIds.has(event.id),
        )
        .map((event) => ({
          ...event,
          yoklama_alindi: attendedEventIds.has(event.id),
        }))
        .sort((a, b) => toMillis(b.tarih) - toMillis(a.tarih));

      setEvents(history);
    } catch (error) {
      Alert.alert("Hata", getErrorMessage(error, "Etkinlik geçmişiniz yüklenemedi."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const renderEvent = ({ item }: { item: HistoryEvent }) => {
    const eventDate = toDate(item.tarih);
    const isUpcoming = eventDate ? eventDate.getTime() > nowMs() : false;

    return (
      <View className="bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-2xl p-4 mb-3">
        <View className="flex-row items-center gap-2 mb-2">
          <View
            className={`px-2 py-0.5 rounded ${
              isUpcoming ? "bg-indigo-500/20" : "bg-emerald-500/20"
            }`}
          >
            <Text
              className={`text-[10px] font-bold ${
                isUpcoming
                  ? "text-indigo-700 dark:text-indigo-300"
                  : "text-emerald-700 dark:text-emerald-300"
              }`}
            >
              {isUpcoming ? "YAKLAŞAN" : "GEÇMİŞ"}
            </Text>
          </View>

          {item.yoklama_alindi && (
            <View className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/25">
              <View className="flex-row items-center">
                <AppIcon name="checkmark-circle-outline" size={11} tone="success" />
                <Text className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 ml-1">
                  YOKLAMA ALINDI
                </Text>
              </View>
            </View>
          )}
        </View>

        <Text className="text-slate-900 dark:text-white font-bold text-base">{item.baslik}</Text>
        <View className="flex-row items-center mt-1">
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

        <View className="flex-row items-center justify-between mt-3 pt-3 border-t border-slate-300/60 dark:border-slate-700/60">
          <Text className="text-slate-600 dark:text-slate-500 text-[10px]">
            {item.club_ad || "Genel etkinlik"}
          </Text>
          <Text className="text-slate-600 dark:text-slate-500 text-[10px]">
            {item.katilimcilar.length} katılımcı
          </Text>
        </View>
      </View>
    );
  };

  const checkedInCount = events.filter((event) => event.yoklama_alindi).length;

  return (
    <View className="flex-1 bg-slate-50 dark:bg-slate-900 p-4">
      <View className="flex-row items-center justify-between mb-4">
        <TouchableOpacity
          onPress={onBack}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Geri"
          className="w-9 h-9 rounded-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 items-center justify-center"
        >
          <AppIcon name="arrow-back" size={18} tone="muted" />
        </TouchableOpacity>
        <Text className="text-slate-600 dark:text-slate-400 text-xs font-bold uppercase">
          Kişisel Geçmiş
        </Text>
      </View>

      <Text className="text-2xl font-bold text-slate-900 dark:text-white">Etkinliklerim</Text>
      <Text className="text-slate-600 dark:text-slate-400 text-xs mt-1">
        Katıldığınız etkinlikler ve yoklama kayıtlarınız
      </Text>

      <View className="flex-row gap-3 mt-4 mb-4">
        <View className="flex-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl p-3">
          <Text className="text-slate-600 dark:text-slate-400 text-[10px] uppercase font-semibold">
            Etkinlik
          </Text>
          <Text className="text-slate-900 dark:text-white text-xl font-bold mt-0.5">
            {events.length}
          </Text>
        </View>
        <View className="flex-1 bg-emerald-500/10 border border-emerald-500/25 rounded-xl p-3">
          <Text className="text-emerald-600 dark:text-emerald-400/80 text-[10px] uppercase font-semibold">
            Yoklama
          </Text>
          <Text className="text-emerald-700 dark:text-emerald-300 text-xl font-bold mt-0.5">
            {checkedInCount}
          </Text>
        </View>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#5C8FD9" className="mt-10" />
      ) : (
        <FlatList
          data={events}
          keyExtractor={(item) => item.id}
          renderItem={renderEvent}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 24 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor="#5C8FD9"
              onRefresh={() => {
                setRefreshing(true);
                loadHistory();
              }}
            />
          }
          ListEmptyComponent={
            <View className="items-center justify-center py-16">
              <View className="mb-3">
                <AppIcon name="document-text-outline" size={40} tone="muted" />
              </View>
              <Text className="text-slate-900 dark:text-white font-bold text-base">
                Henüz etkinlik geçmişi yok
              </Text>
              <Text className="text-slate-600 dark:text-slate-400 text-xs text-center mt-1">
                Etkinliklere katıldıkça geçmişiniz burada oluşacak.
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}
