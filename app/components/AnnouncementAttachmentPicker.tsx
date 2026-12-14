import React from "react";
import { Image, Text, TouchableOpacity, View } from "react-native";
import { formatFileSize } from "../lib/announcementFiles";
import { AppIcon } from "./AppIcon";

interface AnnouncementAttachmentPickerProps {
  imageUri?: string | null;
  pdfName?: string | null;
  pdfSize?: number;
  onPickImage: () => void;
  onPickPdf: () => void;
  onRemoveImage: () => void;
  onRemovePdf: () => void;
  disabled?: boolean;
}

// Duyuru formlarındaki ortak ek alanı: bir görsel ve bir PDF eklenebilir.
export default function AnnouncementAttachmentPicker({
  imageUri,
  pdfName,
  pdfSize,
  onPickImage,
  onPickPdf,
  onRemoveImage,
  onRemovePdf,
  disabled = false,
}: AnnouncementAttachmentPickerProps) {
  return (
    <View className="mb-4">
      <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-2">
        Ekler (isteğe bağlı)
      </Text>

      <View className="flex-row gap-2">
        <TouchableOpacity
          onPress={onPickImage}
          disabled={disabled}
          activeOpacity={0.8}
          className={`flex-1 flex-row items-center justify-center gap-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl py-2.5 ${
            disabled ? "opacity-50" : ""
          }`}
        >
          <AppIcon name="image-outline" size={18} tone="muted" />
          <Text className="text-slate-800 dark:text-slate-200 text-[11px] font-bold">
            Görsel Ekle
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={onPickPdf}
          disabled={disabled}
          activeOpacity={0.8}
          className={`flex-1 flex-row items-center justify-center gap-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl py-2.5 ${
            disabled ? "opacity-50" : ""
          }`}
        >
          <AppIcon name="document-outline" size={18} tone="muted" />
          <Text className="text-slate-800 dark:text-slate-200 text-[11px] font-bold">PDF Ekle</Text>
        </TouchableOpacity>
      </View>

      {imageUri ? (
        <View className="mt-3 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
          <Image source={{ uri: imageUri }} className="w-full h-28" resizeMode="cover" />
          <TouchableOpacity
            onPress={onRemoveImage}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Görseli kaldır"
            className="absolute top-2 right-2 w-7 h-7 rounded-full bg-slate-950/80 items-center justify-center border border-slate-300 dark:border-slate-600"
          >
            <AppIcon name="close" size={14} tone="inverse" />
          </TouchableOpacity>
        </View>
      ) : null}

      {pdfName ? (
        <View className="mt-2 flex-row items-center bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2">
          <View className="mr-2">
            <AppIcon name="document-outline" size={18} tone="muted" />
          </View>
          <View className="flex-1 mr-2">
            <Text
              className="text-slate-800 dark:text-slate-200 text-[11px] font-semibold"
              numberOfLines={1}
            >
              {pdfName}
            </Text>
            {pdfSize ? (
              <Text className="text-slate-600 dark:text-slate-500 text-[10px] mt-0.5">
                {formatFileSize(pdfSize)}
              </Text>
            ) : null}
          </View>
          <TouchableOpacity
            onPress={onRemovePdf}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="PDF ekini kaldır"
            className="w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-700 items-center justify-center"
          >
            <AppIcon name="close" size={12} tone="default" />
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}
