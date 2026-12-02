const BLOCKED_TERMS = [
  'anjing', 'babi', 'bangsat', 'bajingan', 'brengsek', 'kontol', 'memek',
  'ngentot', 'tolol', 'goblok', 'idiot', 'tai', 'fuck', 'shit', 'bitch', 'asshole'
];

const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const timestamps = rateBuckets.get(key) ?? [];
  const valid = timestamps.filter((t) => now - t < windowMs);
  if (valid.length >= maxRequests) {
    rateBuckets.set(key, valid);
    return false;
  }
  valid.push(now);
  rateBuckets.set(key, valid);
  return true;
}

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
  sanitizedText: string;
}

export function moderateText(input: string): ModerationResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return { allowed: false, reason: 'Pesan tidak boleh kosong.', sanitizedText: '' };
  }

  const lower = trimmed.toLowerCase();
  for (const term of BLOCKED_TERMS) {
    const regex = new RegExp(`\\b${term}\\b`, 'i');
    if (regex.test(lower)) {
      return {
        allowed: false,
        reason: 'Pesan mengandung kata yang tidak pantas untuk lingkungan belajar.',
        sanitizedText: trimmed,
      };
    }
  }

  // Detect excessive repeated spam characters or links
  if (/(.)\1{12,}/.test(trimmed)) {
    return {
      allowed: false,
      reason: 'Pesan terdeteksi sebagai spam karakter berulang.',
      sanitizedText: trimmed,
    };
  }

  const urlMatches = trimmed.match(/https?:\/\/\S+/gi) ?? [];
  if (urlMatches.length > 3) {
    return {
      allowed: false,
      reason: 'Terlalu banyak tautan dalam satu pesan.',
      sanitizedText: trimmed,
    };
  }

  return { allowed: true, sanitizedText: trimmed };
}

export const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  '.pdf', '.docx', '.doc', '.pptx', '.ppt', '.xlsx', '.xls',
  '.txt', '.csv', '.md', '.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', '.gif', '.bmp'
]);

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export function isAllowedExtension(filename: string): boolean {
  const lower = filename.trim().toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx === -1) return false;
  return ALLOWED_UPLOAD_EXTENSIONS.has(lower.slice(dotIdx));
}
