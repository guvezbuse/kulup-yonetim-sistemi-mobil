import AsyncStorage from "@react-native-async-storage/async-storage";
import { colorScheme } from "nativewind";
import { create } from "zustand";

export type ThemeMode = "system" | "light" | "dark";

const STORAGE_KEY = "gorunum_tema";

interface ThemeState {
  mode: ThemeMode;
  hydrated: boolean;
  setMode: (mode: ThemeMode) => Promise<void>;
  hydrate: () => Promise<void>;
}

const applyScheme = (mode: ThemeMode) => {
  try {
    colorScheme.set(mode);
  } catch {}
};

/**
 * Gorunum tercihi. Secim AsyncStorage da tutulur uygulama acilirken okunup
 * NativeWind e bildirilir. system secildiğinde cihazın kendi ayarı izlenir.
 */
export const useThemeStore = create<ThemeState>((set) => ({
  mode: "system",
  hydrated: false,

  setMode: async (mode) => {
    applyScheme(mode);
    set({ mode });
    try {
      await AsyncStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // Depolama başarısız olsa da seçim bu oturum için geçerli kalır.
    }
  },

  hydrate: async () => {
    let mode: ThemeMode = "system";
    try {
      const saved = await AsyncStorage.getItem(STORAGE_KEY);
      if (saved === "light" || saved === "dark" || saved === "system") {
        mode = saved;
      }
    } catch {
      // Okuma başarısız olursa sistem ayarı kullanılır.
    }
    applyScheme(mode);
    set({ mode, hydrated: true });
  },
}));
