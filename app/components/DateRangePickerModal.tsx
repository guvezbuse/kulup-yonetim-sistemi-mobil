import React, { useMemo, useState } from "react";
import { Modal, Text, TouchableOpacity, View } from "react-native";

const WEEKDAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

const startOfDay = (value: number | Date): number => {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
};

const formatShortDate = (ms: number): string =>
  new Date(ms).toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

interface DateRangePickerModalProps {
  visible: boolean;
  initialStart: number | null;
  initialEnd: number | null;
  onClose: () => void;
  onApply: (start: number, end: number) => void;
  onClear: () => void;
  /**
   * "single" seçildiğinde yalnızca tek gün seçilir ve onApply(seçilen, seçilen)
   * çağrılır. Varsayılan "range" davranışı değişmez.
   */
  mode?: "range" | "single";
}

// İki tarih arası (veya tek tarih) seçim için klasik takvim görünümü.
// Aralık modunda ilk dokunuş başlangıcı, ikinci dokunuş bitişi belirler.
export default function DateRangePickerModal({
  visible,
  initialStart,
  initialEnd,
  onClose,
  onApply,
  onClear,
  mode = "range",
}: DateRangePickerModalProps) {
  const single = mode === "single";
  const [cursor, setCursor] = useState(() => {
    const base = initialStart ? new Date(initialStart) : new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });
  const [start, setStart] = useState<number | null>(
    initialStart == null ? null : startOfDay(initialStart),
  );
  const [end, setEnd] = useState<number | null>(initialEnd == null ? null : startOfDay(initialEnd));
  // Modal her açıldığında seçimleri dışarıdan gelen aralıkla eşitle.
  // Kapatıldığında seçimler atılır; böylece "Vazgeç" yarım kalan aralığı bırakmaz.
  // (Effect yerine render sırasında durum güncellemesi: ekstra render tetiklemez.)
  const syncKey = `${initialStart ?? "none"}-${initialEnd ?? "none"}`;
  const [syncedKey, setSyncedKey] = useState("closed");

  if (!visible) {
    if (syncedKey !== "closed") setSyncedKey("closed");
  } else if (syncedKey !== syncKey) {
    setSyncedKey(syncKey);
    const base = initialStart ? new Date(initialStart) : new Date();
    setCursor(new Date(base.getFullYear(), base.getMonth(), 1));
    setStart(initialStart == null ? null : startOfDay(initialStart));
    setEnd(initialEnd == null ? null : startOfDay(initialEnd));
  }

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const monthLabel = cursor.toLocaleDateString("tr-TR", { month: "long", year: "numeric" });
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  // Pazartesi haftanın ilk günü olacak şekilde boşluk sayısı.
  const leadingBlanks = (new Date(year, month, 1).getDay() + 6) % 7;

  const weeks = useMemo(() => {
    const cells: (number | null)[] = [];

    for (let i = 0; i < leadingBlanks; i += 1) cells.push(null);
    for (let day = 1; day <= daysInMonth; day += 1) {
      cells.push(new Date(year, month, day).getTime());
    }
    while (cells.length % 7 !== 0) cells.push(null);

    const rows: (number | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
    return rows;
  }, [year, month, daysInMonth, leadingBlanks]);

  const handleDayPress = (ms: number) => {
    if (single) {
      setStart(ms);
      setEnd(ms);
      return;
    }

    // Yeni aralık başlat.
    if (start == null || end != null) {
      setStart(ms);
      setEnd(null);
      return;
    }

    // Başlangıçtan önceki bir güne dokunulursa başlangıç yenilenir.
    if (ms < start) {
      setStart(ms);
      setEnd(null);
      return;
    }

    setEnd(ms);
  };

  const rangeLabel = single
    ? start == null
      ? "Bir tarih seçin"
      : formatShortDate(start)
    : start == null
      ? "Başlangıç ve bitiş tarihi seçin"
      : end == null
        ? `${formatShortDate(start)} - bitiş seçin`
        : `${formatShortDate(start)} - ${formatShortDate(end)}`;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 justify-center bg-slate-950/80 px-4">
        <View className="bg-slate-50 dark:bg-slate-900 border border-slate-900/10 dark:border-white/10 rounded-2xl p-4 w-full">
          <View className="flex-row items-center justify-between mb-1">
            <TouchableOpacity
              onPress={() => setCursor(new Date(year, month - 1, 1))}
              accessibilityRole="button"
              accessibilityLabel="Önceki ay"
              className="w-9 h-9 rounded-full bg-white dark:bg-slate-800 items-center justify-center"
            >
              <Text className="text-slate-800 dark:text-slate-200 text-lg">‹</Text>
            </TouchableOpacity>

            <Text className="text-slate-900 dark:text-white text-base font-bold capitalize">
              {monthLabel}
            </Text>

            <TouchableOpacity
              onPress={() => setCursor(new Date(year, month + 1, 1))}
              accessibilityRole="button"
              accessibilityLabel="Sonraki ay"
              className="w-9 h-9 rounded-full bg-white dark:bg-slate-800 items-center justify-center"
            >
              <Text className="text-slate-800 dark:text-slate-200 text-lg">›</Text>
            </TouchableOpacity>
          </View>

          <Text className="text-slate-600 dark:text-slate-400 text-[11px] text-center mb-3">
            {rangeLabel}
          </Text>

          <View className="flex-row mb-1">
            {WEEKDAYS.map((day) => (
              <View key={day} className="flex-1 items-center">
                <Text className="text-slate-600 dark:text-slate-500 text-[10px] font-bold">
                  {day}
                </Text>
              </View>
            ))}
          </View>

          {weeks.map((week, weekIndex) => (
            <View key={`week-${weekIndex}`} className="flex-row mb-1">
              {week.map((ms, dayIndex) => {
                if (ms == null) {
                  return <View key={`empty-${weekIndex}-${dayIndex}`} className="flex-1 h-9" />;
                }

                const isStart = start != null && ms === start;
                const isEnd = end != null && ms === end;
                const inRange = start != null && end != null && ms > start && ms < end;
                const isEdge = isStart || isEnd;

                return (
                  <View key={ms} className="flex-1 items-center">
                    <TouchableOpacity
                      onPress={() => handleDayPress(ms)}
                      activeOpacity={0.7}
                      className={`w-9 h-9 rounded-full items-center justify-center ${
                        isEdge ? "bg-indigo-600" : inRange ? "bg-indigo-500/20" : ""
                      }`}
                    >
                      <Text
                        className={`text-xs ${
                          isEdge
                            ? "text-white font-bold"
                            : inRange
                              ? "text-indigo-700 dark:text-indigo-200 font-semibold"
                              : "text-slate-800 dark:text-slate-200"
                        }`}
                      >
                        {new Date(ms).getDate()}
                      </Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          ))}

          <View className="flex-row items-center justify-between mt-3">
            <TouchableOpacity
              onPress={() => {
                onClear();
                onClose();
              }}
              activeOpacity={0.7}
            >
              <Text className="text-rose-600 dark:text-rose-400 text-xs font-bold">Temizle</Text>
            </TouchableOpacity>

            <View className="flex-row gap-2">
              <TouchableOpacity
                onPress={onClose}
                activeOpacity={0.8}
                className="px-4 py-2.5 rounded-xl bg-white dark:bg-slate-800"
              >
                <Text className="text-slate-800 dark:text-slate-200 text-xs font-bold">Vazgeç</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  if (start == null) return;
                  onApply(start, single ? start : (end ?? start));
                }}
                disabled={start == null}
                activeOpacity={0.8}
                className={`px-4 py-2.5 rounded-xl ${
                  start == null ? "bg-indigo-600/40" : "bg-indigo-600"
                }`}
              >
                <Text className="text-white text-xs font-bold">Uygula</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}
