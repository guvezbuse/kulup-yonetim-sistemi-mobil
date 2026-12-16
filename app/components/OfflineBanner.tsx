import React from "react";
import { Text, View } from "react-native";
import { useNetworkState } from "expo-network";
import { AppIcon } from "./AppIcon";

/**
 * Cihazın ağ bağlantısı kesildiğinde ekranların üstünde gösterilen uyarı bandı.
 * Bağlantı durumu bilinmiyorsa (ilk açılış) bant gösterilmez.
 */
export default function OfflineBanner() {
  const networkState = useNetworkState();
  const isOffline =
    networkState.isConnected === false || networkState.isInternetReachable === false;

  if (!isOffline) return null;

  return (
    <View
      accessibilityRole="alert"
      className="bg-amber-500/15 border-b border-amber-500/35 px-4 py-2 flex-row items-center"
    >
      <AppIcon name="cloud-offline-outline" size={16} tone="warning" />
      <Text className="text-amber-700 dark:text-amber-300 text-[11px] font-semibold ml-2 flex-1">
        İnternet bağlantısı yok. Bağlantı gelene kadar bazı bilgiler güncel olmayabilir.
      </Text>
    </View>
  );
}
