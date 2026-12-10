/**
 * Tailwind dışında (inline style / ikon rengi / StatusBar gibi) kullanılan
 * renkler. Tema değişince bu değerler de değişir; className tarafındaki
 * karşılıkları tailwind.config.js ve `dark:` sınıflarıyla verilir.
 */
export const themeColors = (isDark: boolean) => ({
  page: isDark ? "#0B1730" : "#F4F7FC",
  tabBar: isDark ? "#060F22" : "#FFFFFF",
  tabBarBorder: isDark ? "#FFFFFF1A" : "#0B17301A",
  tabActive: isDark ? "#FFFFFF" : "#0B1730",
  tabInactive: isDark ? "#93A7C8" : "#5A6E8E",
  onSurfaceIcon: isDark ? "#FFFFFF" : "#274E92",
  spinner: isDark ? "#FFFFFF" : "#274E92",
});

/** Durum çubuğu metin rengi. */
export const statusBarStyle = (isDark: boolean): "light-content" | "dark-content" =>
  isDark ? "light-content" : "dark-content";

/** Amblem camgöbeği; her iki temada da vurgu olarak kalır. */
export const accentColor = "#20B8F0";
