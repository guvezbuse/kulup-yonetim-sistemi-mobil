import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  TextInput,
  Image,
} from "react-native";
import { Card } from "../components/Card";
import { Button } from "../components/Button";
import { AppIcon } from "../components/AppIcon";
import KeyboardAwareScrollView from "../components/KeyboardAwareScrollView";
import { membershipService } from "../services/membershipService";
import { notificationService } from "../services/notificationService";
import { useAuthStore } from "../store/authStore";
import { getErrorMessage } from "../lib/errors";
import {
  CLUB_ROLE,
  CLUB_STATUS,
  Club,
  MEMBERSHIP_STATUS,
  MembershipStatus,
  isClubManagerRole,
} from "../types";

interface ClubDetailScreenProps {
  club: Club;
  onBack: () => void;
  onManage?: () => void;
}

// Görseli bulunmayan kulüpler için kullanılacak varsayılan Unsplash kapak görseli
const DEFAULT_BANNER =
  "https://images.unsplash.com/photo-1523580494863-6f3031224c94?q=80&w=1000&auto=format&fit=crop";

export default function ClubDetailScreen({ club, onBack, onManage }: ClubDetailScreenProps) {
  const user = useAuthStore((state) => state.user);
  const profile = useAuthStore((state) => state.profile);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [membershipStatus, setMembershipStatus] = useState<MembershipStatus | null>(null);
  const [myRole, setMyRole] = useState<string | null>(null);
  const [motivationMessage, setMotivationMessage] = useState("");
  const [membershipError, setMembershipError] = useState("");
  // Yöneticinin ayrılıp ayrılamayacağını belirlemek için kulüpteki aktif
  // yönetici sayısı. null: henüz bilinmiyor veya okunamadı.
  const [managerCount, setManagerCount] = useState<number | null>(null);

  // Kullanıcı ID'si (Firebase Auth 'uid' veya Firestore Profil 'id/uid')
  const currentUserId = user?.uid || profile?.uid || "";

  // Sistem Yöneticisi (Admin) Kontrolü — tek kaynak: is_admin
  const isSystemAdmin = Boolean(profile?.is_admin);

  useEffect(() => {
    loadMembership();
  }, [club.id]);

  const loadMembership = async () => {
    if (!currentUserId) {
      setLoading(false);
      return;
    }
    setMembershipError("");
    try {
      const data = await membershipService.getUserMembership(club.id, currentUserId);
      if (data) {
        setMembershipStatus(data.status);
        setMyRole(data.role);

        if (isClubManagerRole(data.role)) {
          try {
            setManagerCount(await membershipService.getClubActiveManagerCount(club.id));
          } catch {
            // Sayı okunamazsa butonu gizlemek yerine göster; ayrılma anında
            // servis tek yönetici kontrolünü yeniden yapar.
            setManagerCount(null);
          }
        } else {
          setManagerCount(null);
        }
      } else {
        setMembershipStatus(null);
        setMyRole(null);
        setManagerCount(null);
      }
    } catch (e) {
      // Üyelik durumu okunamazsa kullanıcıya "üye değil" gibi yanlış bir
      // ekran göstermek yerine durumu açıkça bildir ve tekrar deneme sun.
      setMembershipError(
        getErrorMessage(e, "Üyelik durumunuz kontrol edilemedi. Bağlantınızı kontrol edin."),
      );
    } finally {
      setLoading(false);
    }
  };

  const retryMembership = () => {
    setLoading(true);
    loadMembership();
  };

  const handleApply = async () => {
    if (!currentUserId) return;
    if (isSystemAdmin) {
      Alert.alert("Erişim Kısıtlandı", "Sistem yöneticileri kulüplere üye olamaz.");
      return;
    }

    setSubmitting(true);
    const applicantName = profile?.ad
      ? `${profile.ad} ${profile.soyad || ""}`.trim()
      : user?.email || "Bir öğrenci";

    try {
      // 1. Veritabanına başvuruyu kaydet
      await membershipService.applyToClub(
        club.id,
        currentUserId,
        user?.email || profile?.email || "",
        motivationMessage,
        applicantName,
      );

      // 2. Kulüp yöneticilerine bildirim fırlat
      try {
        await notificationService.notifyMembershipApplication(club.id, applicantName, club.ad);
      } catch (pushErr) {
        console.log("Kulüp yöneticisine başvuru bildirimi gönderilemedi:", pushErr);
      }

      Alert.alert("Başarılı", "Katılma başvurunuz kulüp yöneticisine iletildi.");
      setMembershipStatus(MEMBERSHIP_STATUS.PENDING);
      setMyRole(CLUB_ROLE.MEMBER);
    } catch (err) {
      Alert.alert("Başvuru Hatası", getErrorMessage(err, "Başvuru sırasında hata oluştu."));
    } finally {
      setSubmitting(false);
    }
  };

  // Kulüpten ayrılma. Kulübün tek yöneticisi ayrılamaz; birden fazla
  // yönetici varsa yönetici de ayrılabilir. Nihai kontrol servis tarafında
  // ayrılma anında yeniden yapılır.
  const handleLeaveClub = () => {
    if (!currentUserId) return;

    Alert.alert(
      "Kulüpten Ayrıl",
      `"${club.ad}" kulübünden ayrılmak istediğinize emin misiniz?${
        isClubManager ? "\n\nYöneticilik yetkiniz de sona erecek." : ""
      }`,
      [
        { text: "Vazgeç", style: "cancel" },
        {
          text: "Ayrıl",
          style: "destructive",
          onPress: async () => {
            setSubmitting(true);
            try {
              await membershipService.leaveClub(club.id, currentUserId);
              setMembershipStatus(null);
              setMyRole(null);
              setManagerCount(null);
              Alert.alert("Ayrıldınız", "Kulüp üyeliğiniz sonlandırıldı.");
            } catch (err) {
              Alert.alert("Hata", getErrorMessage(err, "Kulüpten ayrılamadınız."));
            } finally {
              setSubmitting(false);
            }
          },
        },
      ],
    );
  };

  // Bekleyen başvuruyu geri çekme.
  const handleCancelApplication = () => {
    if (!currentUserId) return;

    Alert.alert(
      "Başvuruyu İptal Et",
      `"${club.ad}" kulübüne yaptığınız katılım başvurusu geri çekilecek. Onaylıyor musunuz?`,
      [
        { text: "Vazgeç", style: "cancel" },
        {
          text: "İptal Et",
          style: "destructive",
          onPress: async () => {
            setSubmitting(true);
            try {
              await membershipService.cancelJoinRequest(club.id, currentUserId);
              setMembershipStatus(null);
              setMyRole(null);
              Alert.alert("İptal Edildi", "Katılım başvurunuz geri çekildi.");
            } catch (err) {
              Alert.alert("Hata", getErrorMessage(err, "Başvuru iptal edilemedi."));
            } finally {
              setSubmitting(false);
            }
          },
        },
      ],
    );
  };

  // Kulüp içi yönetici yetkisi kontrolü
  const isClubManager = isClubManagerRole(myRole);

  // Tek yönetici ayrılırsa kulüp yöneticisiz kalır; yalnızca bu durumda
  // ayrılma butonu gizlenir. Birden fazla yönetici varsa ayrılabilir.
  const isSoleManager = isClubManager && managerCount === 1;

  // Kulübün Firestore'daki kapak görseli veya varsayılan banner
  const bannerUrl = club.gorselUrl || DEFAULT_BANNER;

  // Genişletilmiş açıklama alanı
  const aciklamaMetni =
    club.detayliAciklama ||
    `${club.ad}, öğrencilerin sosyal, kültürel ve akademik yönden gelişimlerini desteklemek, kampüs içinde nitelikli etkinlikler düzenlemek ve üyeler arasında güçlü bir iletişim ağı kurmak amacıyla faaliyet göstermektedir.`;

  // Pasif kulüpler yalnızca sistem yöneticisine görünür; diğer kullanıcılara
  // detay içeriği gösterilmez (bildirimden gelen yönlendirmeler dahil).
  if (club.durum === CLUB_STATUS.PASSIVE && !isSystemAdmin) {
    return (
      <View className="flex-1 bg-slate-50 dark:bg-slate-900 px-4 pt-6">
        <Card className="mt-10 items-center">
          <Text className="text-slate-900 dark:text-white font-bold text-base text-center">
            Bu kulüp pasif durumda
          </Text>
          <Text className="text-slate-600 dark:text-slate-400 text-xs text-center mt-2 leading-5">
            Pasif kulüpler yalnızca sistem yöneticisi tarafından görüntülenebilir.
          </Text>
          <Button title="Geri Dön" variant="secondary" onPress={onBack} className="mt-4 w-full" />
        </Card>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-slate-50 dark:bg-slate-900 px-4 pt-4">
      <KeyboardAwareScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        {/* KULÜP KAPAK GÖRSELİ / BANNER */}
        <View className="w-full h-44 rounded-2xl overflow-hidden mb-4 border border-slate-900/10 dark:border-white/10 bg-white dark:bg-slate-800">
          <Image source={{ uri: bannerUrl }} className="w-full h-full" resizeMode="cover" />
        </View>

        {/* KULÜP BAŞLIĞI VE KISA ÖZET */}
        <Text className="text-2xl font-bold text-slate-900 dark:text-white">{club.ad}</Text>
        <Text className="text-slate-600 dark:text-slate-400 text-xs mt-1 mb-5">
          {club.aciklama}
        </Text>

        {loading ? (
          <ActivityIndicator color="#5C8FD9" className="mt-6" />
        ) : (
          <>
            {!!membershipError && (
              <Card className="mb-4 border border-rose-500/40 bg-rose-950/20">
                <View className="flex-row items-center">
                  <AppIcon name="alert-circle-outline" size={14} tone="danger" />
                  <Text className="text-rose-600 dark:text-rose-400 font-bold text-sm ml-1.5">
                    Üyelik Durumu Alınamadı
                  </Text>
                </View>
                <Text className="text-slate-700 dark:text-slate-300 text-xs mt-1 leading-5">
                  {membershipError}
                </Text>
                <TouchableOpacity
                  onPress={retryMembership}
                  activeOpacity={0.8}
                  className="mt-3 self-start bg-rose-500/15 border border-rose-500/40 px-3 py-1.5 rounded-lg"
                >
                  <Text className="text-rose-600 dark:text-rose-400 text-[11px] font-bold">
                    Tekrar Dene
                  </Text>
                </TouchableOpacity>
              </Card>
            )}

            {/* 1. KULÜP YÖNETİCİ KARTI */}
            {isClubManager && !isSystemAdmin && (
              <Card className="mb-4 border border-indigo-500/40 bg-indigo-950/20">
                <View className="flex-row justify-between items-center">
                  <View className="flex-1 mr-2">
                    <Text className="text-slate-900 dark:text-white font-bold text-sm">
                      Kulüp Yönetici Yetkisi
                    </Text>
                    <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5">
                      Başvuruları onaylayabilir, üyelere duyuru ve etkinlik yayınlayabilirsiniz.
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={onManage}
                    className="bg-indigo-600 px-3 py-2 rounded-lg flex-row items-center"
                    activeOpacity={0.7}
                  >
                    <AppIcon name="settings-outline" size={14} tone="inverse" />
                    <Text className="text-white font-bold text-xs ml-1">Yönet</Text>
                  </TouchableOpacity>
                </View>
              </Card>
            )}

            {/* 2. KULÜP HAKKINDA (DETAYLI AÇIKLAMA KARTI) */}
            <Card className="mb-4">
              <Text className="text-slate-900 dark:text-white font-bold text-sm mb-2">
                Kulüp Hakkında
              </Text>
              <Text className="text-slate-700 dark:text-slate-300 text-xs leading-5">
                {aciklamaMetni}
              </Text>
            </Card>

            {/* 3. KULÜP BİLGİLERİ VE ÜYELİK DURUMU */}
            <Card className="mb-4">
              <Text className="text-slate-900 dark:text-white font-bold text-sm mb-3">
                Kulüp Bilgileri
              </Text>
              <View className="flex-row justify-between py-2 border-b border-slate-900/10 dark:border-white/10">
                <Text className="text-slate-600 dark:text-slate-400 text-xs">Durum</Text>
                <Text className="text-emerald-600 dark:text-emerald-400 font-bold text-xs">
                  {club.durum ? club.durum.toUpperCase() : "AKTİF"}
                </Text>
              </View>
              <View className="flex-row justify-between py-2 mt-1">
                <Text className="text-slate-600 dark:text-slate-400 text-xs">Üyelik Durumunuz</Text>
                <Text
                  className={`font-bold text-xs ${
                    isSystemAdmin
                      ? "text-amber-600 dark:text-amber-400"
                      : membershipError
                        ? "text-rose-600 dark:text-rose-400"
                        : membershipStatus === MEMBERSHIP_STATUS.ACTIVE
                        ? "text-emerald-600 dark:text-emerald-400"
                        : membershipStatus === MEMBERSHIP_STATUS.PENDING
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {isSystemAdmin
                    ? "SİSTEM YÖNETİCİSİ"
                    : membershipError
                      ? "KONTROL EDİLEMEDİ"
                      : isClubManager
                        ? "YÖNETİCİ (AKTİF)"
                      : membershipStatus === MEMBERSHIP_STATUS.ACTIVE
                        ? "AKTİF ÜYE"
                        : membershipStatus === MEMBERSHIP_STATUS.PENDING
                          ? "BAŞVURU BEKLEMEDE"
                          : "ÜYE DEĞİL"}
                </Text>
              </View>
            </Card>

            {/* 4. BAŞVURU VEYA ÜYELİK DURUM KARTLARI */}
            {/* Üyelik durumu okunamadıysa başvuru/ayrılma aksiyonu gösterilmez. */}
            {membershipError ? null : isSystemAdmin ? (
              <Card className="mb-4 border border-amber-500/30 bg-amber-950/20">
                <View className="flex-row items-center">
                  <AppIcon name="shield-checkmark-outline" size={14} tone="warning" />
                  <Text className="text-amber-600 dark:text-amber-400 font-bold text-sm ml-1.5">
                    Sistem Yöneticisi Hesabı
                  </Text>
                </View>
                <Text className="text-slate-700 dark:text-slate-300 text-xs mt-1 leading-5">
                  Sistem yöneticileri genel denetim yetkisine sahip olduklarından kulüplere üye
                  olamazlar. Kulüp ayarlarını ve yetkilerini kulüpler listesindeki{" "}
                  <Text className="text-amber-300 font-semibold">Yönet</Text> butonundan
                  yönetebilirsiniz.
                </Text>
              </Card>
            ) : membershipStatus === MEMBERSHIP_STATUS.ACTIVE ? (
              <Card className="mb-4 border border-emerald-500/30 bg-emerald-950/20">
                <View className="flex-row items-center">
                  <AppIcon name="checkmark-circle-outline" size={14} tone="success" />
                  <Text className="text-emerald-600 dark:text-emerald-400 font-bold text-sm ml-1.5">
                    Aktif Kulüp Üyesisiniz
                  </Text>
                </View>
                <Text className="text-slate-700 dark:text-slate-300 text-xs mt-1">
                  Bu kulübün özel duyurularını, etkinliklerini takip edebilir ve organizasyonlarda
                  rol alabilirsiniz.
                </Text>

                {isSoleManager ? (
                  <Text className="text-slate-600 dark:text-slate-400 text-[11px] mt-3 leading-4">
                    Kulübün tek yöneticisi olduğunuz için bu ekrandan ayrılamazsınız. Ayrılmadan
                    önce yönetim ekranından başka bir üyeyi yönetici yapın.
                  </Text>
                ) : (
                  <TouchableOpacity
                    onPress={handleLeaveClub}
                    disabled={submitting}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    className={`mt-3 border border-rose-500/40 bg-rose-500/10 py-2.5 rounded-xl items-center ${
                      submitting ? "opacity-50" : ""
                    }`}
                  >
                    <View className="flex-row items-center">
                      <AppIcon name="log-out-outline" size={14} tone="danger" />
                      <Text className="text-rose-600 dark:text-rose-400 font-bold text-xs ml-1.5">
                        Kulüpten Ayrıl
                      </Text>
                    </View>
                  </TouchableOpacity>
                )}
              </Card>
            ) : membershipStatus === MEMBERSHIP_STATUS.PENDING ? (
              <Card className="mb-4 border border-amber-500/30 bg-amber-950/20">
                <View className="flex-row items-center">
                  <AppIcon name="time-outline" size={14} tone="warning" />
                  <Text className="text-amber-600 dark:text-amber-400 font-bold text-sm ml-1.5">
                    Başvurunuz İnceleniyor
                  </Text>
                </View>
                <Text className="text-slate-700 dark:text-slate-300 text-xs mt-1">
                  Kulübe katılma talebiniz ve ilettiğiniz mesaj kulüp yöneticisi tarafından
                  incelenmektedir.
                </Text>
                <TouchableOpacity
                  onPress={handleCancelApplication}
                  disabled={submitting}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  className={`mt-3 border border-rose-500/40 bg-rose-500/10 py-2.5 rounded-xl items-center ${
                    submitting ? "opacity-50" : ""
                  }`}
                >
                  <View className="flex-row items-center">
                    <AppIcon name="close-circle-outline" size={14} tone="danger" />
                    <Text className="text-rose-600 dark:text-rose-400 font-bold text-xs ml-1.5">
                      Başvuruyu İptal Et
                    </Text>
                  </View>
                </TouchableOpacity>
              </Card>
            ) : (
              <Card className="mb-4">
                <Text className="text-slate-900 dark:text-white font-bold text-sm mb-1">
                  Kulübe Katılma Başvurusu
                </Text>
                <Text className="text-slate-600 dark:text-slate-400 text-xs mb-3">
                  Kulüp yöneticisine kendinizi tanıtan kısa bir motivasyon mesajı iletin.
                </Text>
                <TextInput
                  value={motivationMessage}
                  onChangeText={setMotivationMessage}
                  placeholder="Neden katılmak istiyorsunuz?"
                  placeholderTextColor="#8496B4"
                  multiline
                  numberOfLines={3}
                  className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-3 text-xs border border-slate-300 dark:border-slate-700 mb-3"
                  textAlignVertical="top"
                />
                <Button
                  title="Başvuru Gönder"
                  onPress={handleApply}
                  loading={submitting}
                  className=""
                />
              </Card>
            )}
          </>
        )}
      </KeyboardAwareScrollView>
    </View>
  );
}
