import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { ClubMemberDetail } from "../../services/membershipService";
import { AppIcon } from "../../components/AppIcon";
import { normalizeText } from "../../lib/text";
import { CLUB_ROLE, MEMBERSHIP_STATUS, isClubManagerRole } from "../../types";

interface Props {
  clubName: string;
  members: ClubMemberDetail[];
  loading: boolean;
  onBack: () => void;
  onSelectMember: (member: ClubMemberDetail) => void;
}

// Üye ve davet yönetimindeki "Kulüp Üyeleri" butonundan açılan tam sayfa liste.
// Üye sayısı yüksek kulüplerde ana sayfayı kalabalıklaştırmamak için ayrı
// ekranda tutulur; arama çubuğu listenin üstünde yer alır.
export default function ClubMembersListScreen({
  clubName,
  members,
  loading,
  onBack,
  onSelectMember,
}: Props) {
  const [search, setSearch] = useState("");

  // Telefonun geri tuşu önce üye ve davet yönetimi sayfasına döner.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  const filteredMembers = useMemo(() => {
    const term = normalizeText(search.trim());
    if (!term) return members;

    return members.filter(
      (member) =>
        normalizeText(member.ad_soyad).includes(term) || normalizeText(member.email).includes(term),
    );
  }, [members, search]);

  return (
    <View className="flex-1 bg-slate-50 dark:bg-slate-900">
      <View className="px-4 pt-4">
        <View className="flex-row items-center">
          <AppIcon name="people-outline" size={22} />
          <Text className="text-2xl font-bold text-slate-900 dark:text-white ml-2">
            Kulüp Üyeleri
          </Text>
        </View>
        <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5 mb-4">
          {clubName} · {members.length} üye
        </Text>

        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Üye adı veya e-posta ara..."
          placeholderTextColor="#8496B4"
          className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs mb-3"
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>

      {loading ? (
        <View className="flex-1 justify-center items-center">
          <ActivityIndicator color="#5C8FD9" />
        </View>
      ) : (
        <FlatList
          data={filteredMembers}
          keyExtractor={(item) => item.membership_id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <View className="bg-white/60 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
              <Text className="text-slate-600 dark:text-slate-400 text-xs text-center">
                {members.length > 0 ? "Aramanıza uygun üye bulunamadı." : "Henüz kayıtlı üye yok."}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const isYonetici = isClubManagerRole(item.role);
            return (
              <TouchableOpacity
                onPress={() => onSelectMember(item)}
                activeOpacity={0.7}
                className="bg-white dark:bg-slate-800 p-3 rounded-xl mb-2 border border-slate-300/80 dark:border-slate-700/80 flex-row justify-between items-center"
              >
                <View className="flex-1 mr-2">
                  <Text className="text-slate-900 dark:text-white font-bold text-xs">
                    {item.ad_soyad || item.email}
                  </Text>
                  <Text className="text-slate-600 dark:text-slate-400 text-[10px]">
                    {item.email}
                  </Text>
                </View>
                <View className="flex-row items-center gap-2">
                  <View
                    className={`px-2 py-0.5 rounded ${
                      isYonetici ? "bg-amber-500/20" : "bg-indigo-500/20"
                    }`}
                  >
                    <Text
                      className={`text-[10px] font-bold uppercase ${
                        isYonetici
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-indigo-600 dark:text-indigo-400"
                      }`}
                    >
                      {isYonetici ? CLUB_ROLE.MANAGER : CLUB_ROLE.MEMBER}
                    </Text>
                  </View>
                  <View
                    className={`px-2 py-0.5 rounded ${
                      item.status === MEMBERSHIP_STATUS.ACTIVE
                        ? "bg-emerald-500/20"
                        : "bg-rose-500/20"
                    }`}
                  >
                    <Text
                      className={`text-[10px] font-bold uppercase ${
                        item.status === MEMBERSHIP_STATUS.ACTIVE
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {item.status}
                    </Text>
                  </View>
                  <AppIcon name="ellipsis-vertical" size={16} tone="muted" />
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </View>
  );
}
