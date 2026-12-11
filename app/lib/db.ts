/**
 * Firestore şema sözlüğü.
 *
 * Koleksiyon adları daha önce servislerin içine dağılmış string sabitleriydi.
 * Yazım hatası sessizce "boş sonuç" döndürdüğü için tek kaynağa toplandı.
 * Yeni bir koleksiyon eklenecekse önce buraya yazılır.
 *
 * ─────────────────────────────────────────────────────────────
 * KOLEKSİYON HARİTASI
 * ─────────────────────────────────────────────────────────────
 *
 * users/{uid}
 *   Belge kimliği: Firebase Auth UID
 *   Alanlar: ad, soyad, email, telefon, student_no, bolum, avatarUrl,
 *            is_admin, expoPushToken, goruntulenen_duyurular[]
 *   Not: goruntulenen_duyurular, duyuru belgesine yazılamayan görüntüleme
 *        kayıtlarının yedeğidir; sayaç okunurken iki kaynak birleştirilir.
 *
 * clubs/{clubId}
 *   Alanlar: ad, aciklama, detayliAciklama, gorselUrl, aktif, createdAt
 *
 * events/{eventId}
 *   Alanlar: club_id, baslik, aciklama, konum, tarih, kontenjan,
 *            gorselUrl, hedef_kitle, status, olusturan_id, katilimcilar[]
 *   Not: katilimcilar bir UID dizisidir (RSVP listesi). Yoklama kaydı
 *        burada tutulmaz; attendance koleksiyonuna yazılır.
 *
 * memberships/{membershipId}
 *   Alanlar: club_id, user_id, role (uye|yonetici), status, katilim_tarihi
 *   Not: Kulüp-üye ilişkisi iki yönlü sorgulandığı için (hem "kulübün
 *        üyeleri" hem "benim kulüplerim") üst seviye koleksiyon olarak kalır.
 *
 * join_requests/{requestId}
 *   Alanlar: club_id, user_id, durum, karar_tarihi, karar_veren_id
 *
 * invitations/{token}
 *   Belge kimliği: davet token'ının kendisi
 *   Alanlar: token, club_id, email, role, durum, olusturma_tarihi
 *
 * announcements/{announcementId}
 *   Alanlar: kapsam (sistem|kulup), club_id, baslik, icerik,
 *            yayinlayan_id, gorselUrl, dosyaUrl, dosya_ad, dosya_tipi,
 *            bitis_tarihi, goruntulenme_uids[]
 *   Not: goruntulenme_uids, duyuruyu gören kullanıcıların uid'lerini tutar;
 *        yönetici ekranında "kaç kişi görüntüledi" bilgisi bundan türetilir.
 *
 * notifications/{notificationId}
 *   Alanlar: user_id, title, body, type, read, createdAt, target...
 *
 * attendance/{eventId}_{userId}
 *   Belge kimliği: deterministik — aynı üye aynı etkinliğe iki kez yazılamaz.
 *   Alanlar: event_id, user_id, alan_yonetici_id, zaman_damgasi
 *   Not: Yoklama her zaman etkinlik bazında okunur; bu yüzden event_id
 *        alanı üzerinden sorgulanır.
 *
 * devamsizlik/{clubId}_{userId}_{eventId}
 *   Belge kimliği: deterministik — bir üyenin bir etkinlik için tek kaydı olur.
 *   Alanlar: club_id, user_id, event_id, tur (mazeretli|mazeretsiz),
 *            aciklama, kaydeden_id, createdAt
 *   Not: Devamsızlığın ana kaynağı türetilmiş veridir (etkinliğe "katılacağım"
 *        deyip yoklamada görünmemek). Bu koleksiyon yalnızca elle eklenen
 *        kayıtları ve mazeret işaretlerini tutar; aynı ikili için türetilmiş
 *        kayıt varsa burası onu geçersiz kılar, ikinci kez sayılmaz.
 *
 * yaptirimlar/{clubId}_{userId}
 *   Belge kimliği: deterministik — bir üyenin bir kulüpte tek aktif yaptırımı.
 *   Alanlar: club_id, user_id, tur (sure|etkinlik), bitis_tarihi (tur=sure),
 *            etkinlik_sayisi (tur=etkinlik), sebep, veren_id, createdAt
 *   Not: Etkinlik yasağında kalan sayı saklanmaz; createdAt'ten sonra yapılan
 *        kulüp etkinlikleri sayılarak türetilir.
 *
 * ─────────────────────────────────────────────────────────────
 * INDEKSLER
 * ─────────────────────────────────────────────────────────────
 *
 * Tüm sorgular tek alanlı eşitlik (where) veya tek alanlı sıralama
 * (orderBy) kullanır; Firestore bunları otomatik indeksler. Çoklu alan
 * + orderBy bileşimi kullanılmadığı için composite index tanımı
 * gerekmiyor. Bu tercih bilinçlidir: where + orderBy birlikte
 * kullanılırsa Firestore composite index ister, bu yüzden sıralama
 * istemci tarafında yapılır (bkz. notificationService.getUserNotifications).
 */
export const COLLECTIONS = {
  users: "users",
  clubs: "clubs",
  events: "events",
  memberships: "memberships",
  joinRequests: "join_requests",
  invitations: "invitations",
  announcements: "announcements",
  notifications: "notifications",
  attendance: "attendance",
  devamsizlik: "devamsizlik",
  yaptirimlar: "yaptirimlar",
} as const;

export type CollectionName = (typeof COLLECTIONS)[keyof typeof COLLECTIONS];
