import React from "react";
import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import { accentColor, themeColors } from "../lib/themeColors";

export type AppIconName = keyof typeof Ionicons.glyphMap;

type IconTone = "default" | "muted" | "accent" | "danger" | "success" | "warning" | "inverse";

interface AppIconProps {
  name: AppIconName;
  size?: number;
  tone?: IconTone;
}

/**
 * Uygulama genelinde tek ikon dili: alt sekme çubuğuyla aynı Ionicons ailesi.
 * Renkler tema renklerinden gelir; ekranlarda emoji yerine bu bileşen kullanılır.
 */
export const AppIcon: React.FC<AppIconProps> = ({ name, size = 20, tone = "default" }) => {
  const isDark = useColorScheme().colorScheme !== "light";
  const base = themeColors(isDark);

  const toneColors: Record<IconTone, string> = {
    default: base.onSurfaceIcon,
    muted: base.tabInactive,
    accent: accentColor,
    danger: isDark ? "#FB7185" : "#E11D48",
    success: isDark ? "#34D399" : "#059669",
    warning: isDark ? "#FBBF24" : "#D97706",
    inverse: "#FFFFFF",
  };

  return <Ionicons name={name} size={size} color={toneColors[tone]} />;
};

export default AppIcon;
