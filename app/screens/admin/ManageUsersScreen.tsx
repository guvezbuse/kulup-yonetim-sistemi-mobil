import React, { useState, useEffect } from "react";
import { View, Text, TouchableOpacity, ActivityIndicator, ScrollView, Alert } from "react-native";
import { Card } from "../../components/Card";
import { AppIcon } from "../../components/AppIcon";
import { userService } from "../../services/userService";
import { useAuthStore } from "../../store/authStore";
import { User } from "../../types";

interface Props {
  onBack: () => void;
}

export default function ManageUsersScreen({ onBack }: Props) {
  const currentUserId = useAuthStore((state) => state.user?.uid);

  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);

  const loadUsers = async () => {
    try {
      const userList = await userService.getAllUsers();
      setUsers(userList);
    } catch (err) {
      console.log("Kullanıcılar çekilemedi:", err);
      Alert.alert("Hata", "Kullanıcı listesi alınamadı.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const handleToggleAdmin = async (userId: string, currentStatus: boolean) => {
    if (userId === currentUserId) {
      Alert.alert("İşlem Engellendi", "Kendi admin yetkinizi kaldıramazsınız.");
      return;
    }

    Alert.alert(
      "Yetki Değişikliği",
      `Bu kullanıcının admin yetkisini ${currentStatus ? "kaldırmak" : "onaylamak"} istediğinize emin misiniz?`,
      [
        { text: "Vazgeç", style: "cancel" },
        {
          text: "Evet, Değiştir",
          onPress: async () => {
            try {
              await userService.updateUserAdmin(userId, !currentStatus);
              Alert.alert("Başarılı", "Kullanıcı yetkisi güncellendi.");
              loadUsers();
            } catch (err) {
              Alert.alert("Hata", "Yetki güncellenirken bir sorun oluştu.");
            }
          },
        },
      ],
    );
  };

  return (
    <ScrollView
      className="flex-1 bg-slate-50 dark:bg-slate-900 px-4 pt-4"
      showsVerticalScrollIndicator={false}
    >
      <View className="flex-row items-center mb-2">
        <AppIcon name="people-outline" size={22} tone="default" />
        <Text className="text-2xl font-bold text-slate-900 dark:text-white ml-2">
          Kullanıcı Yönetimi
        </Text>
      </View>
      <Text className="text-slate-600 dark:text-slate-400 text-xs mb-6">
        Sistemde kayıtlı tüm kullanıcıları ve yetkilerini buradan listeleyebilirsiniz.
      </Text>

      <Text className="text-base font-bold text-slate-900 dark:text-white mb-3">
        Kayıtlı Kullanıcılar ({users.length})
      </Text>

      {loading ? (
        <ActivityIndicator color="#5C8FD9" className="my-6" />
      ) : users.length === 0 ? (
        <Text className="text-slate-600 dark:text-slate-400 text-xs text-center my-4">
          Kullanıcı bulunamadı.
        </Text>
      ) : (
        users.map((item) => (
          <Card key={item.uid} className="mb-3 border border-slate-300/60 dark:border-slate-700/60">
            <View className="flex-row justify-between items-center">
              <View className="flex-1 mr-2">
                <Text className="text-slate-900 dark:text-white font-bold text-sm">
                  {item.ad ? `${item.ad} ${item.soyad || ""}` : "İsimsiz Kullanıcı"}
                </Text>
                <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5">
                  {item.email || "E-posta yok"}
                </Text>
              </View>

              <TouchableOpacity
                onPress={() => handleToggleAdmin(item.uid, !!item.is_admin)}
                className={`px-3 py-1.5 rounded-lg border ${
                  item.is_admin
                    ? "bg-amber-500/20 border-amber-500/40"
                    : "bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700"
                }`}
              >
                <View className="flex-row items-center">
                  <AppIcon
                    name={item.is_admin ? "key-outline" : "person-outline"}
                    size={12}
                    tone={item.is_admin ? "warning" : "muted"}
                  />
                  <Text
                    className={`ml-1 text-xs font-bold ${
                      item.is_admin
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    {item.is_admin ? "Admin" : "Üye"}
                  </Text>
                </View>
              </TouchableOpacity>
            </View>
          </Card>
        ))
      )}

      <View className="h-10" />
    </ScrollView>
  );
}
