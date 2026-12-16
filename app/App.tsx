import "./global.css";
import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StatusBar,
  TouchableOpacity,
  BackHandler,
  Alert,
  LogBox,
  PanResponder,
  Linking,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";

import { LoginScreen } from "./screens/LoginScreen";
import { RegisterScreen } from "./screens/RegisterScreen";
import { ForgotPasswordScreen } from "./screens/ForgotPasswordScreen";
import EmailVerificationScreen from "./screens/EmailVerificationScreen";
import ClubsScreen from "./screens/ClubsScreen";
import HomeScreen from "./screens/HomeScreen";
import CreateEventScreen from "./screens/admin/CreateEventScreen";
import EditEventScreen from "./screens/EditEventScreen";
import ClubManageScreen from "./screens/club-manage/ClubManageScreen";
import ClubDetailScreen from "./screens/ClubDetailScreen";
import InviteAcceptScreen from "./screens/InviteAcceptScreen";
import ProfileScreen from "./screens/ProfileScreen";
import EditProfileScreen from "./screens/EditProfileScreen";
import ChangePasswordScreen from "./screens/ChangePasswordScreen";
import EventHistoryScreen from "./screens/EventHistoryScreen";
import MemberIdCardScreen from "./screens/MemberIdCardScreen";
import EventsScreen from "./screens/EventsScreen";
import DraftsScreen from "./screens/DraftsScreen";
import AttendanceScreen from "./screens/AttendanceScreen";
import NotificationsScreen from "./screens/NotificationsScreen";
import AnnouncementsScreen from "./screens/AnnouncementsScreen";
import ManageUsersScreen from "./screens/admin/ManageUsersScreen";
import OfflineBanner from "./components/OfflineBanner";
import { useAuthStore } from "./store/authStore";
import { useThemeStore } from "./store/themeStore";
import { statusBarStyle, themeColors } from "./lib/themeColors";
import type { Club, NotificationItem, NotificationTargetScreen } from "./types";
import { notificationService } from "./services/notificationService";
import { clubService } from "./services/clubService";

LogBox.ignoreAllLogs(true);
LogBox.ignoreLogs(["expo-notifications: Android Push notifications functionality"]);

const AUTH_SCREENS = ["login", "register", "forgot-password"];

type ScreenType =
  | "login"
  | "register"
  | "forgot-password"
  | "accept-invite"
  | "home"
  | "profile"
  | "edit-profile"
  | "change-password"
  | "event-history"
  | "id-card"
  | "clubs"
  | "announcements"
  | "events"
  | "drafts"
  | "attendance"
  | "create-event"
  | "edit-event"
  | "notifications"
  | "manage-users"
  | "manage-club"
  | "club-detail";

// Bildirimden yönlendirme için gereken en küçük veri.
type NotificationTargetInfo = Pick<NotificationItem, "hedef_id" | "club_id">;

// Alt sekmelerin soldan sağa sırası. Kaydırma hareketi bu sırayı takip eder.
const TAB_SCREENS = ["home", "clubs", "events", "announcements", "profile"] as const;

type TabScreen = (typeof TAB_SCREENS)[number];

const TAB_ITEMS: {
  screen: TabScreen;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}[] = [
  { screen: "home", label: "Ana Sayfa", icon: "home-outline", activeIcon: "home" },
  { screen: "clubs", label: "Kulüpler", icon: "business-outline", activeIcon: "business" },
  { screen: "events", label: "Etkinlikler", icon: "calendar-outline", activeIcon: "calendar" },
  {
    screen: "announcements",
    label: "Duyurular",
    icon: "megaphone-outline",
    activeIcon: "megaphone",
  },
  { screen: "profile", label: "Profil", icon: "person-outline", activeIcon: "person" },
];

// Detay ekranlarında da ilgili alt sekme aktif görünsün.
const TAB_BY_SCREEN: Partial<Record<ScreenType, TabScreen>> = {
  home: "home",
  notifications: "home",
  clubs: "clubs",
  "club-detail": "clubs",
  "manage-club": "clubs",
  events: "events",
  drafts: "events",
  attendance: "events",
  "create-event": "events",
  "edit-event": "events",
  announcements: "announcements",
  profile: "profile",
  "edit-profile": "profile",
  "change-password": "profile",
  "event-history": "profile",
  "id-card": "profile",
  "manage-users": "profile",
};

function AppContent() {
  const [screenHistory, setScreenHistory] = useState<ScreenType[]>(["login"]);
  const [selectedClub, setSelectedClub] = useState<Club | null>(null);
  const [editingEventId, setEditingEventId] = useState<string>("");
  const [attendanceEventId, setAttendanceEventId] = useState<string>("");
  const [attendanceEventTitle, setAttendanceEventTitle] = useState<string>("");
  const [unreadCount, setUnreadCount] = useState(0);
  // Bildirimden belirli bir karta gitmek için odak kimlikleri.
  const [focusEventId, setFocusEventId] = useState("");
  const [focusAnnouncementId, setFocusAnnouncementId] = useState("");
  // Bildirimden kulüp yönetimine gidildiğinde doğrudan açılacak sekme.
  const [manageClubInitialTab, setManageClubInitialTab] = useState<"menu" | "members">("menu");
  // Davet bağlantısından (deep link) gelen kod; davet ekranına taşınır.
  const [inviteTokenFromLink, setInviteTokenFromLink] = useState("");

  const user = useAuthStore((state) => state.user);
  const profile = useAuthStore((state) => state.profile);
  const authLoading = useAuthStore((state) => state.loading);
  const initializeAuthListener = useAuthStore((state) => state.initializeAuthListener);
  const logout = useAuthStore((state) => state.logout);

  // Görünüm tercihini depodan yükle; NativeWind'e bildir.
  const { colorScheme: activeScheme } = useColorScheme();
  const hydrateTheme = useThemeStore((state) => state.hydrate);
  const isDark = activeScheme !== "light";
  const colors = themeColors(isDark);

  useEffect(() => {
    hydrateTheme();
  }, [hydrateTheme]);

  const currentScreen = screenHistory[screenHistory.length - 1];

  // Yeni kayıtlarda e-posta doğrulanana kadar uygulama açılmaz.
  // `email_dogrulandi` alanı olmayan eski hesaplar bu kapıya takılmaz.
  const emailVerificationPending = !!user && profile?.email_dogrulandi === false;

  // Oturum dinleyicisini bağla; user/profile tek kaynaktan senkron kalsın
  useEffect(() => {
    const unsubscribe = initializeAuthListener();
    return () => unsubscribe();
  }, [initializeAuthListener]);

  // Bildirim tokenı yalnızca oturum açıldığında kaydedilir
  useEffect(() => {
    if (!user) return;
    notificationService.registerForPushNotificationsAsync(user.uid);
  }, [user]);

  // Alt menüdeki Bildirimler sekmesinde canlı okunmamış sayısı
  useEffect(() => {
    if (!user?.uid) {
      setUnreadCount(0);
      return;
    }

    const unsubscribe = notificationService.subscribeToUnreadCount(user.uid, setUnreadCount);
    return unsubscribe;
  }, [user?.uid]);

  // Oturum durumuna göre başlangıç ekranını eşitle
  useEffect(() => {
    if (user && AUTH_SCREENS.includes(currentScreen)) {
      setScreenHistory(["home"]);
    } else if (
      !user &&
      !AUTH_SCREENS.includes(currentScreen) &&
      currentScreen !== "accept-invite"
    ) {
      setScreenHistory(["login"]);
    }
  }, [user, currentScreen]);

  const navigateTo = (screen: ScreenType) => {
    if (currentScreen === screen) return;
    setScreenHistory((prev) => [...prev, screen]);
  };

  // Davet bağlantısı: kulupyonetim://join?token=... adresini yakala.
  // Uygulama kapalıyken tıklanan bağlantı açılışta, açıkken tıklanan ise
  // çalışma anında okunur.
  useEffect(() => {
    const handleUrl = (url: string) => {
      const match = url.match(/[?&]token=([^&#]+)/);
      if (!match) return;
      const parsedToken = decodeURIComponent(match[1]).trim();
      if (parsedToken) setInviteTokenFromLink(parsedToken);
    };

    Linking.getInitialURL()
      .then((url) => {
        if (url) handleUrl(url);
      })
      .catch(() => {});

    const subscription = Linking.addEventListener("url", ({ url }) => handleUrl(url));
    return () => subscription.remove();
  }, []);

  // Bağlantıdan gelen daveti oturum durumuna göre davet ekranına yönlendir.
  // Davet akışı yeni hesap oluşturduğu için oturum açıkken uygulanmaz.
  useEffect(() => {
    if (!inviteTokenFromLink || authLoading) return;
    if (currentScreen === "accept-invite") return;

    if (user) {
      Alert.alert(
        "Oturum Zaten Açık",
        "Davet bağlantıları yeni hesap oluşturmak içindir. Daveti kabul etmek için önce çıkış yapmalısınız.",
      );
      setInviteTokenFromLink("");
      return;
    }

    setScreenHistory((prev) =>
      prev[prev.length - 1] === "accept-invite" ? prev : [...prev, "accept-invite"],
    );
  }, [inviteTokenFromLink, authLoading, user, currentScreen]);

  const goBack = () => {
    // Davet ekranından çıkarken bağlantıdan gelen kodu temizle; aksi hâlde
    // geri tuşu ekranı yeniden açar.
    if (currentScreen === "accept-invite") setInviteTokenFromLink("");

    if (screenHistory.length > 1) {
      setScreenHistory((prev) => prev.slice(0, -1));
      return true;
    }

    // Sekme kökündeyken geri tuşu ana sayfaya döner.
    if (currentScreen !== "home" && (TAB_SCREENS as readonly string[]).includes(currentScreen)) {
      setScreenHistory(["home"]);
      return true;
    }

    // Ana sayfada geri tuşu uygulamayı doğrudan kapatmak yerine onay ister.
    if (currentScreen === "home") {
      Alert.alert(
        "Uygulama kapatılsın mı?",
        undefined,
        [
          { text: "İptal", style: "cancel" },
          { text: "Çıkış", style: "destructive", onPress: () => BackHandler.exitApp() },
        ],
        { cancelable: true },
      );
      return true;
    }

    return false;
  };

  // Bildirime tıklandığında ilgili ekrana, mümkünse ilgili karta git.
  const openNotificationTarget = useCallback(
    async (target: NotificationTargetScreen, item: NotificationTargetInfo) => {
      const pushScreen = (screen: ScreenType) => {
        setScreenHistory((prev) => (prev[prev.length - 1] === screen ? prev : [...prev, screen]));
      };
      if (target === "events") {
        setFocusAnnouncementId("");
        setFocusEventId(item.hedef_id || "");
        pushScreen("events");
        return;
      }
      if (target === "announcements") {
        setFocusEventId("");
        setFocusAnnouncementId(item.hedef_id || "");
        pushScreen("announcements");
        return;
      }
      // Üyelik başvurusu bildirimi: ilgili kulübün onay sayfasını aç.
      if (target === "manage-members" && item.club_id) {
        try {
          const club = await clubService.getClubById(item.club_id);
          if (club) {
            setSelectedClub(club);
            setManageClubInitialTab("members");
            pushScreen("manage-club");
            return;
          }
        } catch (error) {
          console.log("Bildirimden kulüp yönetimi açılamadı:", error);
        }
        pushScreen("clubs");
        return;
      }
      // Üyelik / başvuru / davet bildirimlerinde kulüp detayına git.
      if (item.club_id) {
        try {
          const club = await clubService.getClubById(item.club_id);
          if (club) {
            setSelectedClub(club);
            pushScreen("club-detail");
            return;
          }
        } catch (error) {
          console.log("Bildirimden kulüp açılamadı:", error);
        }
      }
      pushScreen("clubs");
    },
    [],
  );

  // Push bildirimine tıklanınca ilgili ekrana git
  useEffect(() => {
    if (!user?.uid) return;

    const unsubscribe = notificationService.subscribeToNotificationResponses((target, data) => {
      void openNotificationTarget(target, {
        hedef_id: typeof data.hedef_id === "string" ? data.hedef_id : "",
        club_id: typeof data.club_id === "string" ? data.club_id : "",
      });
    });

    return unsubscribe;
  }, [user?.uid, openNotificationTarget]);

  useEffect(() => {
    const onBackPress = () => goBack();
    const backSubscription = BackHandler.addEventListener("hardwareBackPress", onBackPress);
    return () => backSubscription.remove();
  }, [screenHistory]);

  const handleLoginSuccess = () => {
    setScreenHistory(["home"]);
  };

  const handleLogout = () => {
    Alert.alert("Çıkış Yap", "Hesabınızdan çıkış yapmak istediğinize emin misiniz?", [
      { text: "Vazgeç", style: "cancel" },
      {
        text: "Çıkış Yap",
        style: "destructive",
        onPress: async () => {
          try {
            await logout();
          } catch (e) {
            console.log("Çıkış hatası:", e);
          }
          setScreenHistory(["login"]);
        },
      },
    ]);
  };

  // Alt sekme çubuğundan veya kaydırmayla sekme değiştir.
  // Sekme köküne dönülür; detay ekranları kapanır ve odak kimlikleri temizlenir.
  const openTab = useCallback((tab: TabScreen) => {
    setFocusEventId("");
    setFocusAnnouncementId("");
    setScreenHistory([tab]);
  }, []);

  // Yatay kaydırma yalnızca ana sekme ekranlarında yakalanır.
  const isTabRoot = (TAB_SCREENS as readonly string[]).includes(currentScreen);
  const activeTab = TAB_BY_SCREEN[currentScreen];

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        // Dikey kaydırmayı (listeler) engellememek için sadece yatay hareket yakalanır.
        onMoveShouldSetPanResponder: (_event, gesture) =>
          isTabRoot &&
          Math.abs(gesture.dx) > 24 &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.4,
        onMoveShouldSetPanResponderCapture: (_event, gesture) =>
          isTabRoot &&
          Math.abs(gesture.dx) > 24 &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.4,
        onPanResponderRelease: (_event, gesture) => {
          if (!isTabRoot || Math.abs(gesture.dx) < 60) return;

          const fromIndex = TAB_SCREENS.indexOf(currentScreen as TabScreen);
          if (fromIndex < 0) return;

          // Sola kaydırınca sıradaki, sağa kaydırınca önceki sekme açılır.
          const nextIndex = gesture.dx < 0 ? fromIndex + 1 : fromIndex - 1;
          if (nextIndex < 0 || nextIndex >= TAB_SCREENS.length) return;

          openTab(TAB_SCREENS[nextIndex]);
        },
      }),
    [isTabRoot, currentScreen, openTab],
  );

  // Doğrulama bekleyen kullanıcıya uygulamanın geri kalanını gösterme.
  if (emailVerificationPending) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.page }}>
        <StatusBar barStyle={statusBarStyle(isDark)} />
        <EmailVerificationScreen />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.page }}>
      <StatusBar barStyle={statusBarStyle(isDark)} />
      <OfflineBanner />

      {/* SAYFA YÖNLENDİRİCİ */}
      <View style={{ flex: 1 }} {...panResponder.panHandlers}>
        {currentScreen === "login" && (
          <LoginScreen
            onNavigateToRegister={() => navigateTo("register")}
            onNavigateToForgotPassword={() => navigateTo("forgot-password")}
            onNavigateToAcceptInvite={() => navigateTo("accept-invite")}
            onLoginSuccess={handleLoginSuccess}
          />
        )}

        {currentScreen === "register" && (
          <RegisterScreen onNavigateToLogin={goBack} onRegisterSuccess={handleLoginSuccess} />
        )}

        {currentScreen === "forgot-password" && <ForgotPasswordScreen onNavigateToLogin={goBack} />}

        {currentScreen === "accept-invite" && (
          <InviteAcceptScreen
            key={inviteTokenFromLink || "manual"}
            initialToken={inviteTokenFromLink}
            onSuccess={() => {
              setInviteTokenFromLink("");
              goBack();
            }}
            onCancel={() => {
              setInviteTokenFromLink("");
              goBack();
            }}
          />
        )}

        {currentScreen === "home" && (
          <HomeScreen
            unreadCount={unreadCount}
            onOpenNotifications={() => navigateTo("notifications")}
            onOpenIdCard={() => navigateTo("id-card")}
            onOpenAnnouncements={() => openTab("announcements")}
            onOpenClubs={() => openTab("clubs")}
            onOpenEvents={() => openTab("events")}
            onOpenEvent={(eventId: string) => {
              setFocusAnnouncementId("");
              setFocusEventId(eventId);
              setScreenHistory(["events"]);
            }}
            onOpenClub={(club) => {
              setSelectedClub(club);
              navigateTo("club-detail");
            }}
            onOpenManageUsers={() => navigateTo("manage-users")}
          />
        )}

        {currentScreen === "profile" && (
          <ProfileScreen
            onEditProfile={() => navigateTo("edit-profile")}
            onChangePassword={() => navigateTo("change-password")}
            onOpenEventHistory={() => navigateTo("event-history")}
            onLogout={handleLogout}
          />
        )}

        {currentScreen === "edit-profile" && <EditProfileScreen onBack={goBack} />}

        {currentScreen === "change-password" && <ChangePasswordScreen onBack={goBack} />}

        {currentScreen === "event-history" && <EventHistoryScreen onBack={goBack} />}

        {currentScreen === "id-card" && <MemberIdCardScreen onBack={goBack} />}

        {currentScreen === "manage-users" && <ManageUsersScreen onBack={goBack} />}

        {currentScreen === "clubs" && (
          <ClubsScreen
            onSelectClub={(club: Club) => {
              setSelectedClub(club);
              navigateTo("club-detail");
            }}
            onManageClub={(club: Club) => {
              setSelectedClub(club);
              setManageClubInitialTab("menu");
              navigateTo("manage-club");
            }}
            onOpenAttendance={(eventId: string, eventTitle: string) => {
              setAttendanceEventId(eventId);
              setAttendanceEventTitle(eventTitle);
              navigateTo("attendance");
            }}
          />
        )}

        {currentScreen === "announcements" && (
          <AnnouncementsScreen
            onBack={screenHistory.length > 1 ? goBack : undefined}
            focusAnnouncementId={focusAnnouncementId}
            onFocusConsumed={() => setFocusAnnouncementId("")}
          />
        )}

        {currentScreen === "notifications" && (
          <NotificationsScreen onBack={goBack} onOpenTarget={openNotificationTarget} />
        )}

        {currentScreen === "events" && (
          <EventsScreen
            focusEventId={focusEventId}
            onFocusConsumed={() => setFocusEventId("")}
            navigation={{
              navigate: (screen: string, params?: Record<string, unknown>) => {
                if (screen === "CreateEvent") {
                  navigateTo("create-event");
                } else if (screen === "EditEventScreen") {
                  setEditingEventId(String(params?.eventId || ""));
                  navigateTo("edit-event");
                } else if (screen === "Drafts") {
                  navigateTo("drafts");
                } else if (screen === "Attendance") {
                  setAttendanceEventId(String(params?.eventId || ""));
                  setAttendanceEventTitle(String(params?.eventTitle || ""));
                  navigateTo("attendance");
                }
              },
            }}
          />
        )}

        {currentScreen === "drafts" && (
          <DraftsScreen
            onBack={goBack}
            onEditEvent={(eventId: string) => {
              setEditingEventId(eventId);
              navigateTo("edit-event");
            }}
          />
        )}

        {currentScreen === "attendance" && (
          <AttendanceScreen
            eventId={attendanceEventId}
            eventTitle={attendanceEventTitle}
            onBack={goBack}
          />
        )}

        {currentScreen === "create-event" && (
          <CreateEventScreen
            navigation={{
              goBack: goBack,
            }}
          />
        )}

        {currentScreen === "edit-event" && (
          <EditEventScreen
            route={{ params: { eventId: editingEventId } }}
            navigation={{
              goBack: goBack,
            }}
          />
        )}

        {currentScreen === "club-detail" && selectedClub && (
          <ClubDetailScreen
            club={selectedClub}
            onBack={goBack}
            onManage={() => {
              setManageClubInitialTab("menu");
              navigateTo("manage-club");
            }}
          />
        )}

        {currentScreen === "manage-club" && selectedClub && (
          <ClubManageScreen
            clubId={selectedClub.id}
            clubName={selectedClub.ad}
            initialTab={manageClubInitialTab}
            onBack={goBack}
          />
        )}
      </View>

      {/* ALT SEKME ÇUBUĞU */}
      {user && activeTab && (
        <View
          style={{
            flexDirection: "row",
            backgroundColor: colors.tabBar,
            borderTopWidth: 1,
            borderTopColor: colors.tabBarBorder,
            paddingTop: 6,
            paddingBottom: 6,
            paddingHorizontal: 4,
          }}
        >
          {TAB_ITEMS.map((item) => {
            const isActive = activeTab === item.screen;

            return (
              <TouchableOpacity
                key={item.screen}
                onPress={() => openTab(item.screen)}
                activeOpacity={0.7}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
                accessibilityLabel={item.label}
                style={{
                  flex: 1,
                  alignItems: "center",
                  justifyContent: "center",
                  paddingVertical: 4,
                }}
              >
                <View>
                  <Ionicons
                    name={isActive ? item.activeIcon : item.icon}
                    size={21}
                    color={isActive ? colors.tabActive : colors.tabInactive}
                  />
                </View>

                <Text
                  numberOfLines={1}
                  style={{
                    marginTop: 2,
                    fontSize: 10,
                    fontWeight: isActive ? "700" : "500",
                    color: isActive ? colors.tabActive : colors.tabInactive,
                  }}
                >
                  {item.label}
                </Text>

                <View
                  style={{
                    marginTop: 3,
                    width: 18,
                    height: 2,
                    borderRadius: 1,
                    backgroundColor: isActive ? "#20B8F0" : "transparent",
                  }}
                />
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <KeyboardProvider>
      <AppContent />
    </KeyboardProvider>
  );
}
