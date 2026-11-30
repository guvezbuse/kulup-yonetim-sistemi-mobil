// Duyuru metinlerindeki http(s) bağlantılarını ayrı parçalara ayırır.
// Böylece bağlantılar düz metinden farklı renkte ve tıklanabilir gösterilebilir.
export interface LinkSegment {
  type: "text" | "link";
  value: string;
}

const URL_PATTERN = /https?:\/\/[^\s<>"']+/gi;
// Cümle sonundaki nokta, virgül gibi işaretler adresin parçası değildir.
const TRAILING_PUNCTUATION = /[.,;:!?)\]}]+$/;

export const splitTextByLinks = (text: string): LinkSegment[] => {
  if (!text) return [];

  const segments: LinkSegment[] = [];
  let lastIndex = 0;

  URL_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null = URL_PATTERN.exec(text);

  while (match) {
    const raw = match[0];
    const start = match.index;
    const trailing = raw.match(TRAILING_PUNCTUATION)?.[0] ?? "";
    const url = trailing ? raw.slice(0, -trailing.length) : raw;

    if (start > lastIndex) {
      segments.push({ type: "text", value: text.slice(lastIndex, start) });
    }

    if (url) {
      segments.push({ type: "link", value: url });
    }

    if (trailing) {
      segments.push({ type: "text", value: trailing });
    }

    lastIndex = start + raw.length;
    match = URL_PATTERN.exec(text);
  }

  if (lastIndex < text.length) {
    segments.push({ type: "text", value: text.slice(lastIndex) });
  }

  return segments;
};

export const hasLink = (text: string): boolean => {
  URL_PATTERN.lastIndex = 0;
  return URL_PATTERN.test(text);
};
