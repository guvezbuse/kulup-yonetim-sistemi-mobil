/** @type {import('tailwindcss').Config} */
module.exports = {
  // Stillerin taranacağı dosyalar:
  content: [
    "./App.{js,jsx,ts,tsx}",
    "./components/**/*.{js,jsx,ts,tsx}",
    "./screens/**/*.{js,jsx,ts,tsx}",
    "./app/**/*.{js,jsx,ts,tsx}",
  ],
  presets: [require("nativewind/preset")],
  // Tema elle seçildiği için "class" stratejisi gerekir; NativeWind
  // setColorScheme() bu ayar olmadan hata verir.
  darkMode: "class",
  theme: {
    extend: {
      // Bartın Üniversitesi kurumsal paleti.
      // Ekranlarda renk sınıfları tek tek değiştirilmesin diye temanın iki ana
      // rampası yeniden tanımlandı:
      //   slate → lacivert tonlu nötr yüzeyler (arka plan, kart, kenarlık, metin)
      //   indigo → kurumsal mavi (birincil buton, bağlantı, aktif sekme)
      //   baru   → üniversite amblemindeki canlı camgöbeği vurgu
      // Durum renkleri (rose = hata, amber = uyarı, emerald = başarı) bilinçli
      // olarak değiştirilmedi.
      colors: {
        slate: {
          50: "#F4F7FC",
          100: "#E8EEF7",
          200: "#D5DEEC",
          300: "#B9C6DC",
          400: "#8496B4",
          500: "#55688A",
          600: "#3C5C8E",
          700: "#2E4A7A",
          800: "#142442",
          900: "#0B1730",
          950: "#060F22",
        },
        indigo: {
          50: "#EDF3FC",
          100: "#D7E4F8",
          200: "#B0C8F1",
          300: "#8FB4E8",
          400: "#5C8FD9",
          500: "#2F63B4",
          600: "#274E92",
          700: "#1E3D74",
          800: "#19335F",
          900: "#142A4F",
          950: "#0D1C36",
        },
        // Amblemdeki açık mavi; küçük vurgular ve aktif sekme için.
        baru: {
          200: "#B3E9FB",
          300: "#7CD6F8",
          400: "#20B8F0",
          500: "#0FA3DB",
          600: "#0C85B4",
        },
      },
    },
  },
  plugins: [],
};
