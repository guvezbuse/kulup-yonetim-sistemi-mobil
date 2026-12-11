import React from "react";
import { TouchableOpacity, Text, ActivityIndicator } from "react-native";
import { useColorScheme } from "nativewind";

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "danger" | "outline";
  loading?: boolean;
  disabled?: boolean;
  className?: string;
}

export const Button: React.FC<ButtonProps> = ({
  title,
  onPress,
  variant = "primary",
  loading = false,
  disabled = false,
  className = "",
}) => {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme !== "light";

  // Birincil buton iki temada da lacivert kalır; okunabilirlik için yazı beyaz.
  const getVariantStyles = () => {
    switch (variant) {
      case "secondary":
        return "bg-slate-100 active:bg-slate-200 dark:bg-slate-700 dark:active:bg-slate-600 border border-slate-300 dark:border-slate-600";
      case "danger":
        return "bg-rose-600 active:bg-rose-700";
      case "outline":
        return "bg-transparent border border-slate-900/40 dark:border-white/60 active:bg-slate-900/5 dark:active:bg-white/10";
      case "primary":
      default:
        return "bg-indigo-600 active:bg-indigo-700 border border-slate-900/15 dark:border-white/15";
    }
  };

  const getTextColor = () => {
    if (variant === "secondary") return "text-slate-800 dark:text-slate-100";
    if (variant === "outline") return isDark ? "text-white" : "text-slate-900";
    return "text-white";
  };

  const getSpinnerColor = () => {
    if (variant === "secondary") return isDark ? "#f1f5f9" : "#1e293b";
    if (variant === "outline") return isDark ? "#ffffff" : "#0B1730";
    return "#ffffff";
  };

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      className={`w-full py-3.5 px-4 rounded-xl flex-row justify-center items-center ${getVariantStyles()} ${
        disabled ? "opacity-50" : ""
      } ${className}`}
    >
      {loading ? (
        <ActivityIndicator color={getSpinnerColor()} size="small" />
      ) : (
        <Text className={`font-semibold text-base ${getTextColor()}`}>{title}</Text>
      )}
    </TouchableOpacity>
  );
};
