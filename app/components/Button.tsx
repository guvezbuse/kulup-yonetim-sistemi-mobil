import React from "react";
import { TouchableOpacity, Text, ActivityIndicator } from "react-native";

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
  const getVariantStyles = () => {
    switch (variant) {
      case "secondary":
        return "bg-white active:bg-slate-100 border border-white/60";
      case "danger":
        return "bg-rose-600 active:bg-rose-700";
      case "outline":
        return "bg-transparent border border-white/60 active:bg-white/10";
      case "primary":
      default:
        return "bg-indigo-600 active:bg-indigo-700 border border-white/15";
    }
  };

  const getTextColor = () => {
    if (variant === "secondary") return "text-indigo-700";
    if (variant === "primary") return "text-white";
    return "text-white";
  };

  const getSpinnerColor = () => {
    if (variant === "secondary") return "#224C8C";
    if (variant === "primary") return "#ffffff";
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
