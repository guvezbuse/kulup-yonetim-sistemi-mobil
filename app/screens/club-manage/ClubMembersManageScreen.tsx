import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Modal,
  Linking,
} from "react-native";
import { Card } from "../../components/Card";
import { AppIcon } from "../../components/AppIcon";
import { Input } from "../../components/Input";
import { Button } from "../../components/Button";
import KeyboardAwareScrollView from "../../components/KeyboardAwareScrollView";
import {
  membershipService,
  JoinRequestItem,
  ClubMemberDetail,
} from "../../services/membershipService";
import { invitationService, InvitationItem } from "../../services/invitationService";
import { notificationService } from "../../services/notificationService";
import { getErrorMessage } from "../../lib/errors";
import ClubMembersListScreen from "./ClubMembersListScreen";
import {
  CLUB_ROLE,
  ClubRole,
  JOIN_REQUEST_STATUS,
  MEMBERSHIP_STATUS,
  isClubManagerRole,
} from "../../types";
import * as Clipboard from "expo-clipboard";

interface Props {
  clubId: string;
  clubName: string;
  onBack: () => void;
  // Sistem yöneticisi (kulübün yöneticisi değil) için kısıtlı mod.
  // Şartname: başvuru onaylama/reddetme ve üye kaydı oluşturma Admin ✘,
  // aktiflik/rol yönetimi Admin ✔
  isAdminView?: boolean;
}

export default function ClubMembersManageScreen({
  clubId,
  clubName,
  onBack,
  isAdminView = false,
}: Props) {
  const [requests, setRequests] = useState<JoinRequestItem[]>([]);
  const [members, setMembers] = useState<ClubMemberDetail[]>([]);
  const [invitations, setInvitations] = useState<InvitationItem[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [loadError, setLoadError] = useState("");

  // Davet oluşturma state'leri
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ClubRole>(CLUB_ROLE.MEMBER);
  const [inviting, setInviting] = useState(false);
  const [createdInviteLink, setCreatedInviteLink] = useState<string | null>(null);
  const [invitedTargetEmail, setInvitedTargetEmail] = useState<string>("");

  // Üye Modalı State'leri
  const [selectedMember, setSelectedMember] = useState<ClubMemberDetail | null>(null);
  const [modalVisible, setModalVisible] = useState(false);

  // Üye listesi ayrı bir sayfada açılır: kalabalık kulüplerde bu sayfa
  // başvurular ve davetlerle birlikte uzamasın.
  const [showMembersPage, setShowMembersPage] = useState(false);

  // Kalan Süre Hesaplayıcı
  const getRemainingHoursText = (expiryDateStr?: string) => {
    if (!expiryDateStr) return { text: "Belirsiz", isExpired: true };
    const diffMs = new Date(expiryDateStr).getTime() - new Date().getTime();
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));

    if (diffHours <= 0) {
      return { text: "Süresi Doldu", isExpired: true };
    }
    return { text: `${diffHours} saat kaldı`, isExpired: false };
  };

  const loadData = async () => {
    try {
      const [reqData, memData, invData] = await Promise.all([
        membershipService.getPendingRequests(clubId),
        membershipService.getClubMembers(clubId),
        invitationService.getPendingInvitations(clubId),
      ]);

      setRequests(reqData);
      setMembers(memData);

      const memberEmails = new Set(
        memData.map((m: ClubMemberDetail) => (m.email || "").toLowerCase()),
      );
      const validInvitations: InvitationItem[] = [];

      for (const inv of invData) {
        if (memberEmails.has(inv.email.toLowerCase())) {
          await invitationService.deleteInvitation(inv.id);
        } else {
          validInvitations.push(inv);
        }
      }

      setInvitations(validInvitations);
      setLoadError("");
    } catch (e) {
      // Başvuru/üye listesi alınamazsa yönetici boş liste görüp yanlış karar
      // vermesin: hata açıkça gösterilir ve yeniden deneme sunulur.
      setLoadError(
        getErrorMessage(e, "Başvurular ve üyeler yüklenemedi. Bağlantınızı kontrol edin."),
      );
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [clubId]);

  // Başvuru Onayla / Reddet
  const handleApprove = async (item: JoinRequestItem) => {
    try {
      await membershipService.approveRequest(item.id, clubId, item.user_id);
      void notificationService
        .notifyApplicationDecision(item.user_id, clubName, JOIN_REQUEST_STATUS.APPROVED, clubId)
        .catch((e) => console.log("Onay bildirimi gönderilemedi:", e));
      Alert.alert("Onaylandı", `${item.user_email} kulübe kabul edildi.`);
      loadData();
    } catch (e) {
      Alert.alert("Hata", getErrorMessage(e, "Onaylanamadı."));
    }
  };

  const handleReject = async (item: JoinRequestItem) => {
    try {
      await membershipService.rejectRequest(item.id, clubId, item.user_id);
      void notificationService
        .notifyApplicationDecision(item.user_id, clubName, JOIN_REQUEST_STATUS.REJECTED, clubId)
        .catch((e) => console.log("Red bildirimi gönderilemedi:", e));
      Alert.alert("Reddedildi", `${item.user_email} başvurusu reddedildi.`);
      loadData();
    } catch (e) {
      Alert.alert("Hata", getErrorMessage(e, "Reddedilemedi."));
    }
  };

  // Modal Aç / Kapat
  const openMemberModal = (member: ClubMemberDetail) => {
    setSelectedMember(member);
    setModalVisible(true);
  };

  const closeMemberModal = () => {
    setModalVisible(false);
    setSelectedMember(null);
  };

  // Üye Durumu Değiştirme (Aktif / Pasif)
  const handleToggleStatus = async () => {
    if (!selectedMember) return;
    try {
      await membershipService.toggleMemberStatus(
        selectedMember.membership_id,
        selectedMember.status,
      );
      closeMemberModal();
      loadData();
    } catch (err) {
      Alert.alert("Hata", "Durum güncellenemedi.");
    }
  };

  // Üye Rolü Değiştirme (Yönetici / Üye)
  const handleToggleRole = async () => {
    if (!selectedMember) return;
    try {
      await membershipService.toggleMemberRole(selectedMember.membership_id, selectedMember.role, {
        userId: selectedMember.user_id,
        clubId,
        clubName,
      });
      closeMemberModal();
      loadData();
    } catch (err) {
      Alert.alert("Hata", "Rol güncellenemedi.");
    }
  };

  // Üyeyi Kulüpten Çıkar / Sil
  const handleDeleteMember = () => {
    if (!selectedMember) return;
    Alert.alert(
      "Üyeyi Çıkar",
      `${selectedMember.ad_soyad || selectedMember.email} kulüpten tamamen silinecek. Onaylıyor musunuz?`,
      [
        { text: "Vazgeç", style: "cancel" },
        {
          text: "Evet, Sil",
          style: "destructive",
          onPress: async () => {
            try {
              await membershipService.removeMemberFromClub(selectedMember.membership_id);
              closeMemberModal();
              loadData();
            } catch (e) {
              Alert.alert("Hata", getErrorMessage(e, "Üye silinemedi."));
            }
          },
        },
      ],
    );
  };

  // Davet İşlemleri
  const handleSendInvite = async () => {
    if (!email.trim() || !email.includes("@")) {
      Alert.alert("Hata", "Lütfen geçerli bir e-posta adresi girin.");
      return;
    }

    const currentTarget = email.trim();
    setInviting(true);
    setCreatedInviteLink(null);
    try {
      const res = await invitationService.inviteUserToClub(clubId, currentTarget, role);

      if (res.type === "invitation_created" && res.inviteLink) {
        setCreatedInviteLink(res.inviteLink);
        setInvitedTargetEmail(currentTarget);
        Alert.alert(
          "Davet Oluşturuldu! (72 Saat)",
          `Kullanıcı henüz kayıtlı değil. Oluşturulan davet bağlantısını kopyalayabilir veya e-posta ile gönderebilirsiniz:\n\n${res.inviteLink}`,
        );
      } else {
        Alert.alert("Başarılı", res.message);
      }

      setEmail("");
      loadData();
    } catch (err) {
      Alert.alert("Hata", getErrorMessage(err, "İşlem tamamlanamadı."));
    } finally {
      setInviting(false);
    }
  };

  const handleResendInvite = async (invItem: InvitationItem) => {
    try {
      const res = await invitationService.resendInvitation(invItem.id);
      setCreatedInviteLink(res.newInviteLink);
      setInvitedTargetEmail(invItem.email);
      Alert.alert(
        "Davet ve Süre Yenilendi! 🔄",
        `Davet süresi +72 saat uzatıldı ve yeni bağlantı oluşturuldu:\n\n${res.newInviteLink}`,
      );
      loadData();
    } catch (err) {
      Alert.alert("Hata", getErrorMessage(err, "Davet yenilenemedi."));
    }
  };

  const handleCancelInvite = (inviteId: string, targetEmail: string) => {
    Alert.alert(
      "Daveti İptal Et",
      `${targetEmail} adresine gönderilen davet silinecek. Onaylıyor musunuz?`,
      [
        { text: "Vazgeç", style: "cancel" },
        {
          text: "Evet, İptal Et",
          style: "destructive",
          onPress: async () => {
            try {
              await invitationService.deleteInvitation(inviteId);
              loadData();
            } catch (err) {
              Alert.alert("Hata", "Davet silinemedi.");
            }
          },
        },
      ],
    );
  };

  const handleSendEmailInvite = async () => {
    if (!createdInviteLink || !invitedTargetEmail) return;

    const subject = encodeURIComponent(`${clubName} Kulübü Daveti`);
    const body = encodeURIComponent(
      `Merhaba,\n\n${clubName} kadrosuna davet edildiniz!\n\nDavet bağlantınız (72 saat geçerlidir):\n${createdInviteLink}`,
    );
    const mailUrl = `mailto:${invitedTargetEmail}?subject=${subject}&body=${body}`;

    const canOpen = await Linking.canOpenURL(mailUrl);
    if (canOpen) {
      await Linking.openURL(mailUrl);
    } else {
      Alert.alert("Hata", "E-posta uygulaması bulunamadı.");
    }
  };

  const renderMemberModal = () => (
    <Modal
      visible={modalVisible}
      transparent
      animationType="fade"
      onRequestClose={closeMemberModal}
    >
      <View className="flex-1 bg-black/70 justify-center items-center px-6">
        <View className="bg-white dark:bg-slate-800 w-full rounded-2xl p-5 border border-slate-300 dark:border-slate-700 shadow-2xl">
          <View className="flex-row justify-between items-start mb-4">
            <View className="flex-1 mr-3">
              <Text className="text-slate-900 dark:text-white text-base font-bold">
                {selectedMember?.ad_soyad || selectedMember?.email}
              </Text>
              <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5">
                {selectedMember?.email}
              </Text>
              <Text className="text-indigo-600 dark:text-indigo-400 text-xs font-semibold mt-1">
                Rol: {selectedMember?.role?.toUpperCase()} • Durum:{" "}
                {selectedMember?.status?.toUpperCase()}
              </Text>
            </View>
            <TouchableOpacity
              onPress={closeMemberModal}
              className="bg-slate-200/60 dark:bg-slate-700/60 p-2 rounded-full w-8 h-8 items-center justify-center"
            >
              <AppIcon name="close" size={18} tone="muted" />
            </TouchableOpacity>
          </View>

          <View className="gap-2.5 mt-2">
            <TouchableOpacity
              onPress={handleToggleRole}
              className="bg-indigo-600 active:bg-indigo-700 py-3 rounded-xl items-center"
            >
              <Text className="text-white font-bold text-xs">
                {selectedMember?.role === CLUB_ROLE.MANAGER ? "Üyeliğe Düşür" : "Yönetici Yap"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleToggleStatus}
              className="bg-slate-200 dark:bg-slate-700 active:bg-slate-300 dark:bg-slate-600 py-3 rounded-xl items-center"
            >
              <Text className="text-slate-800 dark:text-slate-200 font-bold text-xs">
                {selectedMember?.status === MEMBERSHIP_STATUS.ACTIVE
                  ? "Üyeyi Pasife Al"
                  : "Üyeyi Aktif Yap"}
              </Text>
            </TouchableOpacity>

            {!isAdminView && (
              <TouchableOpacity
                onPress={handleDeleteMember}
                className="bg-rose-500/10 dark:bg-rose-950/60 border border-rose-600/50 py-3 rounded-xl items-center mt-1"
              >
                <Text className="text-rose-600 dark:text-rose-400 font-bold text-xs">
                  Kulüpten Çıkar (Sil)
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );

  // Üye listesi kendi sayfasında gösterilir; üye düzenleme modalı iki
  // görünümde de aynı state'i kullandığı için burada tanımlanır.
  if (showMembersPage) {
    return (
      <View className="flex-1 bg-slate-50 dark:bg-slate-900">
        <ClubMembersListScreen
          clubName={clubName}
          members={members}
          loading={loadingData}
          onBack={() => setShowMembersPage(false)}
          onSelectMember={openMemberModal}
        />
        {renderMemberModal()}
      </View>
    );
  }

  return (
    <KeyboardAwareScrollView
      className="flex-1 bg-slate-50 dark:bg-slate-900 px-4 pt-4"
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      bottomOffset={24}
    >
      <View className="flex-row items-center mb-4">
        <AppIcon name="people-outline" size={22} />
        <Text className="text-2xl font-bold text-slate-900 dark:text-white ml-2">
          Üye ve Davet Yönetimi
        </Text>
      </View>

      {!!loadError && (
        <View className="bg-rose-500/10 border border-rose-500/35 rounded-xl p-3 mb-4">
          <View className="flex-row items-center">
            <AppIcon name="alert-circle-outline" size={15} tone="danger" />
            <Text className="text-rose-600 dark:text-rose-400 font-bold text-xs ml-1.5">
              Veriler yüklenemedi
            </Text>
          </View>
          <Text className="text-slate-700 dark:text-slate-300 text-[11px] mt-1 leading-4">
            {loadError}
          </Text>
          <TouchableOpacity
            onPress={() => {
              setLoadingData(true);
              loadData();
            }}
            activeOpacity={0.8}
            className="mt-2.5 self-start bg-rose-500/15 border border-rose-500/40 px-3 py-1.5 rounded-lg"
          >
            <Text className="text-rose-600 dark:text-rose-400 text-[11px] font-bold">
              Tekrar Dene
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {isAdminView && (
        <View className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 mb-4">
          <View className="flex-row items-center">
            <AppIcon name="shield-checkmark-outline" size={14} tone="warning" />
            <Text className="text-amber-600 dark:text-amber-400 text-[11px] font-bold ml-1.5">
              Sistem Yöneticisi Görünümü
            </Text>
          </View>
          <Text className="text-slate-600 dark:text-slate-400 text-[11px] mt-1 leading-4">
            Başvuruları ve üyeleri görüntüleyebilir, üye durumunu ve rolünü yönetebilirsiniz.
            Başvuru onaylama/reddetme ve yeni üye daveti kulüp yöneticisine aittir.
          </Text>
        </View>
      )}

      {/* 1. BEKLEYEN BAŞVURULAR */}
      <Text className="text-base font-bold text-slate-900 dark:text-white mb-2">
        Bekleyen Başvurular ({requests.length})
      </Text>
      <View className="mb-6">
        {loadingData ? (
          <ActivityIndicator color="#5C8FD9" />
        ) : requests.length === 0 ? (
          <View className="bg-white/60 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
            <Text className="text-slate-600 dark:text-slate-400 text-xs text-center">
              Bekleyen başvuru yok.
            </Text>
          </View>
        ) : (
          requests.map((item) => (
            <View
              key={item.id}
              className="bg-white dark:bg-slate-800 p-3 rounded-xl mb-2 border border-slate-300 dark:border-slate-700 flex-row justify-between items-center"
            >
              <View className="flex-1 mr-2">
                <Text className="text-slate-900 dark:text-white font-semibold text-xs">
                  {item.ad_soyad || item.user_email}
                </Text>
                <Text className="text-slate-600 dark:text-slate-400 text-[10px]">
                  {item.user_email}
                </Text>
                {item.mesaj ? (
                  <Text className="text-slate-700 dark:text-slate-300 text-[11px] italic mt-0.5">
                    "{item.mesaj}"
                  </Text>
                ) : null}
              </View>
              <View className="flex-row gap-1.5">
                {isAdminView ? (
                  <Text className="text-amber-600 dark:text-amber-400/80 text-[10px] font-semibold italic">
                    Onay/red kulüp yöneticisine aittir
                  </Text>
                ) : (
                  <>
                    <TouchableOpacity
                      onPress={() => handleApprove(item)}
                      className="bg-emerald-600 px-2.5 py-1.5 rounded-lg"
                    >
                      <Text className="text-white text-[11px] font-bold">Onayla</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => handleReject(item)}
                      className="bg-rose-600 px-2.5 py-1.5 rounded-lg"
                    >
                      <Text className="text-white text-[11px] font-bold">Reddet</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </View>
          ))
        )}
      </View>

      {/* 2. KULÜP ÜYELERİ — AYRI SAYFADA AÇILIR */}
      <TouchableOpacity onPress={() => setShowMembersPage(true)} activeOpacity={0.8}>
        <Card className="mb-6 border border-slate-300 dark:border-slate-700 flex-row items-center justify-between p-4">
          <View className="flex-row items-center flex-1 mr-2">
            <View className="w-10 h-10 rounded-xl bg-slate-500/10 items-center justify-center mr-3">
              <AppIcon name="people-outline" size={22} />
            </View>
            <View className="flex-1">
              <Text className="text-slate-900 dark:text-white font-bold text-sm">
                Kulüp Üyeleri
              </Text>
              <Text className="text-slate-600 dark:text-slate-400 text-[11px] mt-0.5">
                {members.length} üye · rol ve durum yönetimi
              </Text>
            </View>
          </View>
          <AppIcon name="chevron-forward" size={18} tone="muted" />
        </Card>
      </TouchableOpacity>

      {/* 3. BEKLEYEN DIŞ DAVETLER */}
      <Text className="text-base font-bold text-slate-900 dark:text-white mb-2">
        Bekleyen Dış Davetler ({invitations.length})
      </Text>
      <View className="mb-6">
        {loadingData ? (
          <ActivityIndicator color="#5C8FD9" />
        ) : invitations.length === 0 ? (
          <View className="bg-white/60 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
            <Text className="text-slate-600 dark:text-slate-400 text-xs text-center">
              Bekleyen dış davet bulunmuyor.
            </Text>
          </View>
        ) : (
          invitations.map((inv) => {
            const { text: statusText, isExpired } = getRemainingHoursText(
              inv.son_gecerlilik_tarihi,
            );
            const isInvYonetici = isClubManagerRole(inv.role);
            return (
              <View
                key={inv.id}
                className="bg-white dark:bg-slate-800 p-3 rounded-xl mb-2 border border-slate-300 dark:border-slate-700 flex-row justify-between items-center"
              >
                <View className="flex-1 mr-2">
                  <Text className="text-slate-900 dark:text-white font-bold text-xs">
                    {inv.email}
                  </Text>
                  <View className="flex-row items-center mt-0.5">
                    <Text className="text-slate-600 dark:text-slate-400 text-[10px]">
                      Rol: {isInvYonetici ? "YÖNETİCİ" : "ÜYE"} •
                    </Text>
                    <View className="ml-1">
                      <AppIcon
                        name={isExpired ? "warning-outline" : "time-outline"}
                        size={12}
                        tone={isExpired ? "danger" : "warning"}
                      />
                    </View>
                    <Text
                      className={`text-[10px] ml-1 ${
                        isExpired
                          ? "text-rose-600 dark:text-rose-400 font-bold"
                          : "text-amber-600 dark:text-amber-400 font-semibold"
                      }`}
                    >
                      {statusText}
                    </Text>
                  </View>
                </View>
                {!isAdminView && (
                  <View className="flex-row items-center gap-1.5">
                    <TouchableOpacity
                      onPress={() => handleCancelInvite(inv.id, inv.email)}
                      className="bg-rose-500/10 dark:bg-rose-950/50 border border-rose-600/60 px-2 py-1.5 rounded-lg"
                    >
                      <Text className="text-rose-600 dark:text-rose-400 text-[10px] font-bold">
                        İptal
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => handleResendInvite(inv)}
                      className={`px-2.5 py-1.5 rounded-lg ${
                        isExpired ? "bg-rose-600" : "bg-amber-600/90"
                      }`}
                    >
                      <Text className="text-white text-[10px] font-bold">
                        {isExpired ? "Yeniden Gönder" : "Süreyi & Linki Yenile"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            );
          })
        )}
      </View>

      {/* 4. E-POSTA İLE DAVET OLUŞTURMA KARTI */}
      {!isAdminView && (
        <Card className="mb-10">
          <Text className="text-slate-900 dark:text-white font-bold text-sm mb-1">
            E-Posta ile Üye / Yönetici Ekle
          </Text>
          <Text className="text-slate-600 dark:text-slate-400 text-xs mb-3">
            Öğrenci sistemde yoksa 72 saat geçerli davet bağlantısı üretilir.
          </Text>
          <Input
            label="Öğrenci E-Postası"
            placeholder="ogrenci@universite.edu.tr"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />
          <View className="flex-row gap-3 mb-4 mt-1">
            <TouchableOpacity
              onPress={() => setRole(CLUB_ROLE.MEMBER)}
              className={`flex-1 py-2 rounded-lg items-center border ${
                role === CLUB_ROLE.MEMBER
                  ? "bg-indigo-600 border-indigo-500"
                  : "bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700"
              }`}
            >
              <Text className="text-white text-xs font-bold">Kulüp Üyesi</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setRole(CLUB_ROLE.MANAGER)}
              className={`flex-1 py-2 rounded-lg items-center border ${
                role === CLUB_ROLE.MANAGER
                  ? "bg-amber-600 border-amber-500"
                  : "bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700"
              }`}
            >
              <Text className="text-white text-xs font-bold">Kulüp Yöneticisi</Text>
            </TouchableOpacity>
          </View>
          <Button
            title={role === CLUB_ROLE.MANAGER ? "Yönetici Olarak Davet Et" : "Üye Olarak Davet Et"}
            onPress={handleSendInvite}
            loading={inviting}
          />

          {createdInviteLink && (
            <View className="mt-4 p-3 bg-amber-500/10 dark:bg-amber-950/40 border border-amber-500/50 rounded-xl">
              <View className="flex-row items-center mb-2">
                <AppIcon name="link-outline" size={14} tone="warning" />
                <Text className="text-amber-600 dark:text-amber-400 font-bold text-xs ml-1.5">
                  Oluşturulan Davet Linki (72 Saat Geçerli):
                </Text>
              </View>
              <View className="bg-slate-100/90 dark:bg-slate-900/90 p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 mb-2.5">
                <Text
                  numberOfLines={2}
                  className="text-slate-700 dark:text-slate-300 text-[11px] font-mono"
                >
                  {createdInviteLink}
                </Text>
              </View>
              <View className="gap-2">
                <TouchableOpacity
                  onPress={async () => {
                    await Clipboard.setStringAsync(createdInviteLink);
                    Alert.alert("Kopyalandı! 📋", "Davet bağlantısı panoya kopyalandı.");
                  }}
                  className="bg-amber-600/80 py-2.5 rounded-lg items-center flex-row justify-center gap-1.5"
                >
                  <AppIcon name="clipboard-outline" size={14} tone="inverse" />
                  <Text className="text-white text-xs font-bold">Bağlantıyı Panoya Kopyala</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleSendEmailInvite}
                  className="bg-indigo-600 py-2.5 rounded-lg items-center flex-row justify-center gap-1.5"
                >
                  <AppIcon name="mail-outline" size={14} tone="inverse" />
                  <Text className="text-white text-xs font-bold">E-Posta ile Gönder</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </Card>
      )}

      {/* 5. ÜYE YÖNETİM MODALI (ROL DEĞİŞTİRME, PASİFE ALMA, SİLME) */}
      {renderMemberModal()}
    </KeyboardAwareScrollView>
  );
}
