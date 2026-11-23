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
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { LoginScreen } from "./screens/LoginScreen";
import { RegisterScreen } from "./screens/RegisterScreen";
import { ForgotPasswordScreen } from "./screens/ForgotPasswordScreen";
import ClubsScreen from "./screens/ClubsScreen";
import CreateEventScreen from "./screens/admin/CreateEventScreen";
import EditEventScreen from "./screens/EditEventScreen";
import ClubManageScreen from "./screens/club-manage/ClubManageScreen";
import ClubDetailScreen from "./screens/ClubDetailScreen";
import InviteAcceptScreen from "./screens/InviteAcceptScreen";
import ProfileScreen from "./screens/ProfileScreen";
import EditProfileScreen from "./screens/EditProfileScreen";
import MemberIdCardScreen from "./screens/MemberIdCardScreen";
import EventsScreen from "./screens/EventsScreen";
import DraftsScreen from "./screens/DraftsScreen";
import AttendanceScreen from "./screens/AttendanceScreen";
import MyClubsScreen from "./screens/MyClubsScreen";
import EventHistoryScreen from "./screens/EventHistoryScreen";
import NotificationsScreen from "./screens/NotificationsScreen";
import AnnouncementsScreen from "./screens/AnnouncementsScreen";
import ManageUsersScreen from "./screens/admin/ManageUsersScreen";
import { useAuthStore } from "./store/authStore";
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
  | "profile"
  | "edit-profile"
  | "id-card"
  | "clubs"
  | "announcements"
  | "events"
  | "drafts"
  | "attendance"
  | "create-event"
  | "edit-event"
  | "my-clubs"
  | "event-history"
  | "notifications"
  | "manage-users"
  | "manage-club"
  | "club-detail";

// Bildirimden yönlendirme için gereken en küçük veri.
type NotificationTargetInfo = Pick<NotificationItem, "hedef_id" | "club_id">;

// Alt sekmelerin soldan sağa sırası. Kaydırma hareketi bu sırayı takip eder.
const TAB_SCREENS = ["profile", "clubs", "announcements", "events", "notifications"] as const;

type TabScreen = (typeof TAB_SCREENS)[number];

const TAB_ITEMS: { screen: TabScreen; label: string; icon: string }[] = [
  { screen: "profile", label: "Profil", icon: "👤" },
  { screen: "clubs", label: "Kulüpler", icon: "🏛️" },
  { screen: "announcements", label: "Duyurular", icon: "📢" },
  { screen: "events", label: "Etkinlikler", icon: "📅" },
  { screen: "notifications", label: "Bildirimler", icon: "🔔" },
];

// Detay ekranlarında da ilgili alt sekme aktif görünsün.
const TAB_BY_SCREEN: Partial<Record<ScreenType, TabScreen>> = {
  profile: "profile",
  "edit-profile": "profile",
  "my-clubs": "profile",
  "event-history": "profile",
  "id-card": "profile",
  "manage-users": "profile",
  clubs: "clubs",
  "club-detail": "clubs",
  "manage-club": "clubs",
  announcements: "announcements",
  events: "events",
  drafts: "events",
  attendance: "events",
  "create-event": "events",
  "edit-event": "events",
  notifications: "notifications",
};

export default function App() {
  const [screenHistory, setScreenHistory] = useState<ScreenType[]>(["login"]);
  const [selectedClub, setSelectedClub] = useState<Club | null>(null);
  const [editingEventId, setEditingEventId] = useState<string>("");
  const [attendanceEventId, setAttendanceEventId] = useState<string>("");
  const [attendanceEventTitle, setAttendanceEventTitle] = useState<string>("");
  const [unreadCount, setUnreadCount] = useState(0);
  // Bildirimden belirli bir karta gitmek için odak kimlikleri.
  const [focusEventId, setFocusEventId] = useState("");
  const [focusAnnouncementId, setFocusAnnouncementId] = useState("");

  const user = useAuthStore((state) => state.user);
  const initializeAuthListener = useAuthStore((state) => state.initializeAuthListener);
  const logout = useAuthStore((state) => state.logout);

  const currentScreen = screenHistory[screenHistory.length - 1];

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
      setScreenHistory(["clubs"]);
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

  const goBack = () => {
    if (screenHistory.length > 1) {
      setScreenHistory((prev) => prev.slice(0, -1));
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
    setScreenHistory(["clubs"]);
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

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#0f172a" }}>
      <StatusBar barStyle="light-content" />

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
          <InviteAcceptScreen onSuccess={goBack} onCancel={goBack} />
        )}

        {currentScreen === "profile" && (
          <ProfileScreen
            onOpenManageUsers={() => navigateTo("manage-users")}
            onOpenIdCard={() => navigateTo("id-card")}
            onEditProfile={() => navigateTo("edit-profile")}
            onOpenMyClubs={() => navigateTo("my-clubs")}
            onOpenEventHistory={() => navigateTo("event-history")}
            onLogout={handleLogout}
          />
        )}

        {currentScreen === "edit-profile" && <EditProfileScreen onBack={goBack} />}

        {currentScreen === "my-clubs" && (
          <MyClubsScreen
            onBack={goBack}
            onSelectClub={(club: Club) => {
              setSelectedClub(club);
              navigateTo("club-detail");
            }}
          />
        )}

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
              navigateTo("manage-club");
            }}
          />
        )}

        {currentScreen === "announcements" && (
          <AnnouncementsScreen
            onBack={goBack}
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
            onManage={() => navigateTo("manage-club")}
          />
        )}

        {currentScreen === "manage-club" && selectedClub && (
          <ClubManageScreen clubId={selectedClub.id} clubName={selectedClub.ad} onBack={goBack} />
        )}
      </View>

      {/* ALT SEKME ÇUBUĞU */}
      {user && activeTab && (
        <View
          style={{
            flexDirection: "row",
            backgroundColor: "#020617",
            borderTopWidth: 1,
            borderTopColor: "#1e293b",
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
                  <Text style={{ fontSize: 18, opacity: isActive ? 1 : 0.55 }}>{item.icon}</Text>

                  {item.screen === "notifications" && unreadCount > 0 && (
                    <View
                      style={{
                        position: "absolute",
                        top: -3,
                        right: -10,
                        minWidth: 16,
                        height: 16,
                        paddingHorizontal: 4,
                        borderRadius: 8,
                        backgroundColor: "#ef4444",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Text style={{ color: "#ffffff", fontSize: 9, fontWeight: "700" }}>
                        {unreadCount > 9 ? "9+" : unreadCount}
                      </Text>
                    </View>
                  )}
                </View>

                <Text
                  numberOfLines={1}
                  style={{
                    marginTop: 2,
                    fontSize: 10,
                    fontWeight: isActive ? "700" : "500",
                    color: isActive ? "#818cf8" : "#64748b",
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
                    backgroundColor: isActive ? "#6366f1" : "transparent",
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
