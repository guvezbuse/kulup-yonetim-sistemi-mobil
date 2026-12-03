// Üye QR kodları yalnızca yoklama ekranı tarafından okunur.
// Prefix, rastgele bir QR kodunun kullanıcı kimliği gibi yorumlanmasını engeller.
export const ATTENDANCE_QR_PREFIX = "KULUP_YOKLAMA:";

// Kod her 30 saniyede bir yenilenir; ekran görüntüsü paylaşımı ile
// başkası adına yoklama alınması engellenir.
export const QR_ROTATION_MS = 30_000;
// Cihaz saatleri arasındaki küçük farklar için tanınan tolerans (2 dilim = 60 sn).
export const QR_MAX_SKEW_SLOTS = 2;

// Zamanı 30 saniyelik dilimlere böler; aynı dilimdeki kod aynı kalır.
export const getAttendanceQrSlot = (now: number = Date.now()): number =>
  Math.floor(now / QR_ROTATION_MS);

// Geçerli dilimin bitmesine kalan süre (ms).
export const getAttendanceQrRemainingMs = (now: number = Date.now()): number =>
  QR_ROTATION_MS - (now % QR_ROTATION_MS);

// Kod: KULUP_YOKLAMA:<uid>:<dilim>  (dilim 36 tabanında yazılır)
export const buildAttendanceQrValue = (uid: string, now: number = Date.now()): string =>
  `${ATTENDANCE_QR_PREFIX}${uid}:${getAttendanceQrSlot(now).toString(36)}`;

export type AttendanceQrParseResult =
  | { status: "ok"; userId: string; slot: number }
  | { status: "expired"; userId: string }
  | { status: "invalid" };

export const parseAttendanceQrValue = (
  value: string,
  now: number = Date.now(),
): AttendanceQrParseResult => {
  const normalized = value.trim();
  if (!normalized.startsWith(ATTENDANCE_QR_PREFIX)) return { status: "invalid" };

  const [rawUserId, rawSlot] = normalized.slice(ATTENDANCE_QR_PREFIX.length).split(":");
  const userId = (rawUserId || "").trim();

  // Eski sabit kodlar (uid tek başına) artık kabul edilmez.
  if (!userId || !rawSlot) return { status: "invalid" };

  const slot = parseInt(rawSlot, 36);
  if (!Number.isFinite(slot)) return { status: "invalid" };

  const currentSlot = getAttendanceQrSlot(now);
  if (Math.abs(currentSlot - slot) > QR_MAX_SKEW_SLOTS) {
    return { status: "expired", userId };
  }

  return { status: "ok", userId, slot };
};
