export async function readApiJson<T = Record<string, unknown>>(resp: Response): Promise<T> {
  const raw = await resp.text();
  if (!raw) {
    if (!resp.ok) {
      throw new Error(`Permintaan gagal dengan status ${resp.status}.`);
    }
    return {} as T;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    if (resp.status === 413) {
      throw new Error('Ukuran file atau teks terlalu besar. Maksimal ukuran file adalah 10 MB.');
    }
    throw new Error(`Server mengembalikan respons tidak terduga (HTTP ${resp.status}). Silakan coba lagi.`);
  }

  if (!resp.ok) {
    const errObj = parsed as { error?: string; reason?: string; message?: string };
    throw new Error(errObj.error || errObj.reason || errObj.message || `Terjadi kesalahan (HTTP ${resp.status}).`);
  }

  return parsed as T;
}
