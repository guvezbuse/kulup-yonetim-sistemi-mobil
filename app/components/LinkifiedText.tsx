import React, { useMemo, useState } from "react";
import { Alert, Linking, Text, TextProps } from "react-native";
import { splitTextByLinks } from "../lib/linkify";

interface LinkifiedTextProps extends TextProps {
  text: string;
  // Bağlantı olmayan metnin rengi/boyutu dışarıdan verilir.
  className?: string;
}

// Duyuru içeriğindeki bağlantıları tıklanabilir ve renkli gösterir.
// Dokunma anında bağlantı rengi açılır, parmak kalkınca eski rengine döner.
export default function LinkifiedText({ text, className, ...rest }: LinkifiedTextProps) {
  const segments = useMemo(() => splitTextByLinks(text), [text]);
  const [pressedIndex, setPressedIndex] = useState<number | null>(null);

  const openLink = async (url: string) => {
    try {
      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        Alert.alert("Bağlantı açılamadı", url);
        return;
      }
      await Linking.openURL(url);
    } catch {
      Alert.alert("Bağlantı açılamadı", url);
    }
  };

  return (
    <Text className={className} {...rest}>
      {segments.map((segment, index) => {
        if (segment.type === "text") {
          return <Text key={`text-${index}`}>{segment.value}</Text>;
        }

        const isPressed = pressedIndex === index;

        return (
          <Text
            key={`link-${index}`}
            suppressHighlighting
            onPress={() => openLink(segment.value)}
            onPressIn={() => setPressedIndex(index)}
            onPressOut={() => setPressedIndex(null)}
            style={{
              color: isPressed ? "#c7d2fe" : "#818cf8",
              textDecorationLine: "underline",
              fontWeight: "600",
            }}
          >
            {segment.value}
          </Text>
        );
      })}
    </Text>
  );
}
