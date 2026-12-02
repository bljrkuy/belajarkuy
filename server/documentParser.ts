import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';

export interface ParsedSourceInput {
  textContent?: string;
  fileBuffer?: Buffer;
  mimeType?: string;
  sourceType: 'pdf' | 'docx' | 'pptx' | 'xlsx' | 'image' | 'text' | 'topic';
}

export async function parseUploadedFile(
  buffer: Buffer,
  fileName: string,
  mimeType: string
): Promise<ParsedSourceInput> {
  const lower = fileName.trim().toLowerCase();

  if (lower.endsWith('.pdf') || mimeType === 'application/pdf') {
    return {
      fileBuffer: buffer,
      mimeType: 'application/pdf',
      sourceType: 'pdf',
    };
  }

  if (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.heic') ||
    lower.endsWith('.heif') ||
    lower.endsWith('.gif') ||
    lower.endsWith('.bmp') ||
    mimeType.startsWith('image/')
  ) {
    const safeMime =
      mimeType === 'image/png' ||
      mimeType === 'image/jpeg' ||
      mimeType === 'image/webp' ||
      mimeType === 'image/heic' ||
      mimeType === 'image/heif' ||
      mimeType === 'image/gif'
        ? mimeType
        : lower.endsWith('.png')
          ? 'image/png'
          : lower.endsWith('.webp')
            ? 'image/webp'
            : lower.endsWith('.heic')
              ? 'image/heic'
              : lower.endsWith('.heif')
                ? 'image/heif'
                : lower.endsWith('.gif')
                  ? 'image/gif'
                  : 'image/jpeg';
    return {
      fileBuffer: buffer,
      mimeType: safeMime,
      sourceType: 'image',
    };
  }

  if (lower.endsWith('.docx')) {
    try {
      const result = await mammoth.extractRawText({ buffer });
      return {
        textContent: result.value?.trim() || `(Dokumen DOCX "${fileName}" tidak berisi teks yang terbaca — kemungkinan hanya gambar.)`,
        sourceType: 'docx',
      };
    } catch {
      throw new Error('File DOCX tidak dapat dibaca. Pastikan file tidak rusak atau terproteksi kata sandi.');
    }
  }

  if (lower.endsWith('.doc')) {
    const raw = buffer.toString('utf8').replace(/[^\x20-\x7E\n\r\t\u00C0-\u024F]/g, ' ').replace(/\s{2,}/g, ' ');
    return {
      textContent: raw.trim() || 'Format .doc biner lama — silakan simpan sebagai .docx atau .pdf untuk hasil ekstraksi optimal.',
      sourceType: 'docx',
    };
  }

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    try {
      const workbook = XLSX.read(buffer, { type: 'buffer' });
      const sheetsText = workbook.SheetNames.map((name) => {
        const sheet = workbook.Sheets[name];
        const csv = XLSX.utils.sheet_to_csv(sheet);
        return `=== Sheet: ${name} ===\n${csv}`;
      }).join('\n\n');
      return {
        textContent: sheetsText.trim() || '(Spreadsheet kosong)',
        sourceType: 'xlsx',
      };
    } catch {
      throw new Error('File Excel tidak dapat dibaca. Pastikan file .xlsx/.xls tidak rusak atau terenkripsi.');
    }
  }

  if (lower.endsWith('.pptx')) {
    try {
      const zip = await JSZip.loadAsync(buffer);
      const slideFiles = Object.keys(zip.files)
        .filter((path) => /^ppt\/slides\/slide\d+\.xml$/i.test(path))
        .sort((a, b) => {
          const numA = Number(a.match(/\d+/)?.[0] ?? 0);
          const numB = Number(b.match(/\d+/)?.[0] ?? 0);
          return numA - numB;
        });
      const slideTexts: string[] = [];
      for (const slidePath of slideFiles) {
        const xml = await zip.files[slidePath].async('string');
        const matches = xml.match(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g) ?? [];
        const cleaned = matches
          .map((tag) => tag.replace(/<[^>]+>/g, '').trim())
          .filter(Boolean)
          .join(' ');
        if (cleaned) {
          slideTexts.push(`[${slidePath.split('/').pop()}] ${cleaned}`);
        }
      }
      return {
        textContent: slideTexts.join('\n\n') || `(Slide PPTX "${fileName}" tidak memiliki teks terdeteksi — kemungkinan berisi gambar slide.)`,
        sourceType: 'pptx',
      };
    } catch {
      throw new Error('File PPTX tidak dapat dibaca. Pastikan file valid dan tidak terproteksi kata sandi.');
    }
  }

  if (lower.endsWith('.ppt')) {
    const raw = buffer.toString('utf8').replace(/[^\x20-\x7E\n\r\t\u00C0-\u024F]/g, ' ').replace(/\s{2,}/g, ' ');
    return {
      textContent: raw.trim() || 'Format .ppt biner lama — silakan simpan sebagai .pptx atau .pdf untuk ekstraksi penuh.',
      sourceType: 'pptx',
    };
  }

  // TXT, CSV, MD fallback
  return {
    textContent: buffer.toString('utf8').trim() || '(File teks kosong)',
    sourceType: 'text',
  };
}
