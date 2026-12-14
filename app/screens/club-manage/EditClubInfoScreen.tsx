import React, { useState, useEffect } from "react";
import { View, Text, TouchableOpacity, Alert, Image, TextInput } from "react-native";
import { Card } from "../../components/Card";
import { AppIcon } from "../../components/AppIcon";
import { Input } from "../../components/Input";
import { Button } from "../../components/Button";
import KeyboardAwareScrollView from "../../components/KeyboardAwareScrollView";
import { clubService } from "../../services/clubService";
import { getErrorMessage } from "../../lib/errors";

interface Props {
  clubId: string;
  clubName: string;
  onBack: () => void;
  onDataUpdated?: () => void;
}

export default function EditClubInfoScreen({ clubId, clubName, onBack, onDataUpdated }: Props) {
  const [editAd, setEditAd] = useState(clubName || "");
  const [editAciklama, setEditAciklama] = useState("");
  const [editDetayliAciklama, setEditDetayliAciklama] = useState("");
  const [editGorselUrl, setEditGorselUrl] = useState("");
  const [savingClubInfo, setSavingClubInfo] = useState(false);

  const loadClubDetails = async () => {
    try {
      const allClubs = await clubService.getClubs();
      const currentClub = allClubs.find((c) => c.id === clubId);
      if (currentClub) {
        setEditAd(currentClub.ad || clubName);
        setEditAciklama(currentClub.aciklama || "");
        setEditDetayliAciklama(currentClub.detayliAciklama || "");
        setEditGorselUrl(currentClub.gorselUrl || "");
      }
    } catch (e) {
      console.log("Kulüp detayı çekilemedi:", e);
    }
  };

  useEffect(() => {
    loadClubDetails();
  }, [clubId]);

  const handleSaveClubInfo = async () => {
    if (!editAd.trim()) {
      Alert.alert("Hata", "Kulüp adı boş bırakılamaz.");
      return;
    }

    setSavingClubInfo(true);
    try {
      await clubService.updateClub(clubId, {
        ad: editAd,
        aciklama: editAciklama,
        detayliAciklama: editDetayliAciklama,
        gorselUrl: editGorselUrl,
      });
      Alert.alert("Başarılı", "Kulüp bilgileri güncellendi.");
      if (onDataUpdated) onDataUpdated();
    } catch (err) {
      Alert.alert("Hata", getErrorMessage(err, "Kulüp bilgileri güncellenemedi."));
    } finally {
      setSavingClubInfo(false);
    }
  };

  const handleDeletePhoto = async () => {
    Alert.alert("Fotoğrafı Sil", "Kulüp görselini kaldırmak istediğinize emin misiniz?", [
      { text: "Vazgeç", style: "cancel" },
      {
        text: "Evet, Sil",
        style: "destructive",
        onPress: async () => {
          try {
            await clubService.deleteClubPhoto(clubId);
            setEditGorselUrl("");
            Alert.alert("Başarılı", "Kulüp görseli silindi.");
            if (onDataUpdated) onDataUpdated();
          } catch (e) {
            Alert.alert("Hata", "Görsel silinemedi.");
          }
        },
      },
    ]);
  };

  return (
    <KeyboardAwareScrollView
      className="flex-1 bg-slate-50 dark:bg-slate-900 px-4 pt-4"
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      bottomOffset={24}
    >
      <View className="flex-row items-center justify-between mb-4">
        <View className="flex-row items-center flex-1 mr-3">
          <AppIcon name="create-outline" size={22} />
          <Text className="text-2xl font-bold text-slate-900 dark:text-white ml-2">
            Kulüp Bilgilerini Düzenle
          </Text>
        </View>
        <TouchableOpacity
          onPress={onBack}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Vazgeç"
          className="w-9 h-9 rounded-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 items-center justify-center"
        >
          <AppIcon name="close" size={18} tone="muted" />
        </TouchableOpacity>
      </View>

      <Card className="mb-6 border border-emerald-500/40 bg-emerald-950/10">
        <Input
          label="Kulüp Adı / Başlığı"
          placeholder="Örn: Tiyatro Kulübü"
          value={editAd}
          onChangeText={setEditAd}
        />
        <Input
          label="Kısa Açıklama (Listede Görünür)"
          placeholder="Örn: Sahne sanatları atölyeleri"
          value={editAciklama}
          onChangeText={setEditAciklama}
        />

        <View className="mb-3">
          <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">
            Kulüp Hakkında (Detay Sayfası Metni)
          </Text>
          <TextInput
            value={editDetayliAciklama}
            onChangeText={setEditDetayliAciklama}
            placeholder="Kulübün vizyonu ve detaylı tanıtım metni..."
            placeholderTextColor="#8496B4"
            multiline
            numberOfLines={4}
            textAlignVertical="top"
            className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-3 text-xs border border-slate-300 dark:border-slate-700"
          />
        </View>

        <Input
          label="Fotoğraf / Banner Bağlantısı (URL)"
          placeholder="https://images.unsplash.com/..."
          value={editGorselUrl}
          onChangeText={setEditGorselUrl}
        />

        {editGorselUrl ? (
          <View className="mb-4">
            <Text className="text-slate-600 dark:text-slate-400 text-xs mb-2 font-semibold">
              Mevcut Görsel Önizlemesi:
            </Text>
            <View className="w-full h-36 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700">
              <Image source={{ uri: editGorselUrl }} className="w-full h-full" resizeMode="cover" />
            </View>
            <TouchableOpacity
              onPress={handleDeletePhoto}
              className="bg-rose-500/10 dark:bg-rose-950/60 border border-rose-600/60 py-2 rounded-xl items-center mt-2"
            >
              <View className="flex-row items-center">
                <AppIcon name="trash-outline" size={14} tone="danger" />
                <Text className="text-rose-600 dark:text-rose-400 text-xs font-bold ml-1.5">
                  Fotoğrafı Kaldır / Sil
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        ) : null}

        <Button
          title="Kulüp Bilgilerini Kaydet"
          onPress={handleSaveClubInfo}
          loading={savingClubInfo}
          className="bg-emerald-600 active:bg-emerald-700 mt-1"
        />
      </Card>
      <View className="h-10" />
    </KeyboardAwareScrollView>
  );
}
