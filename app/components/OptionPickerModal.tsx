import React from "react";
import { Modal, ScrollView, Text, TouchableOpacity, View } from "react-native";

export interface PickerOption {
  value: string;
  label: string;
}

interface OptionPickerModalProps {
  visible: boolean;
  title: string;
  options: PickerOption[];
  selectedValue: string;
  onSelect: (value: string) => void;
  onClose: () => void;
}

// Filtre çiplerinin yerine kullanılan açılabilir seçim listesi.
export default function OptionPickerModal({
  visible,
  title,
  options,
  selectedValue,
  onSelect,
  onClose,
}: OptionPickerModalProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 justify-end bg-slate-950/70">
        <TouchableOpacity className="absolute inset-0" activeOpacity={1} onPress={onClose} />

        <View className="bg-slate-50 dark:bg-slate-900 border-t border-slate-900/10 dark:border-white/10 rounded-t-3xl px-4 pt-4 pb-6">
          <View className="flex-row items-center justify-between mb-3">
            <Text className="text-slate-900 dark:text-white text-base font-bold">{title}</Text>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Kapat"
              className="w-8 h-8 rounded-full bg-white dark:bg-slate-800 items-center justify-center"
            >
              <Text className="text-slate-700 dark:text-slate-300 text-sm font-bold">✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={{ maxHeight: 380 }} showsVerticalScrollIndicator={false}>
            {options.map((option) => {
              const active = option.value === selectedValue;

              return (
                <TouchableOpacity
                  key={option.value}
                  onPress={() => {
                    onSelect(option.value);
                    onClose();
                  }}
                  activeOpacity={0.8}
                  className={`flex-row items-center justify-between px-3 py-3 rounded-xl mb-1.5 border ${
                    active
                      ? "bg-indigo-600/20 border-indigo-500/60"
                      : "bg-white/60 dark:bg-slate-800/60 border-slate-300/60 dark:border-slate-700/60"
                  }`}
                >
                  <Text
                    className={`text-sm flex-1 mr-2 ${
                      active
                        ? "text-indigo-700 dark:text-indigo-200 font-bold"
                        : "text-slate-800 dark:text-slate-200"
                    }`}
                    numberOfLines={1}
                  >
                    {option.label}
                  </Text>
                  {active && (
                    <Text className="text-indigo-700 dark:text-indigo-300 text-base font-bold">
                      ✓
                    </Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
