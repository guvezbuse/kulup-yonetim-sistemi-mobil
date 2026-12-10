import React from "react";
import { View, Text, TextInput, TextInputProps } from "react-native";

interface InputProps extends TextInputProps {
  label: string;
  error?: string;
  className?: string;
}

export const Input: React.FC<InputProps> = ({ label, error, className = "", ...props }) => {
  return (
    <View className={`w-full mb-4 ${className}`}>
      <Text className="text-slate-700 dark:text-slate-300 text-sm font-medium mb-1.5">{label}</Text>
      <TextInput
        placeholderTextColor="#8496B4"
        className={`w-full bg-white dark:bg-slate-800 text-slate-900 dark:text-white px-4 py-3 rounded-xl border ${
          error
            ? "border-rose-500"
            : "border-slate-900/15 dark:border-white/15 focus:border-baru-400"
        } text-base`}
        {...props}
      />
      {error && (
        <Text className="text-rose-600 dark:text-rose-400 text-xs mt-1 font-medium">{error}</Text>
      )}
    </View>
  );
};
