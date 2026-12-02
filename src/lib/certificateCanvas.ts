import { formatFirestoreTime } from './firestoreHelpers';
import type { CertificateRecord } from '../types/belajarkuy';

export const CERTIFICATE_CANVAS_WIDTH = 1600;
export const CERTIFICATE_CANVAS_HEIGHT = 1130;
export const CERTIFICATE_SEAL_IMAGE = '/src/assets/images/certificate_seal_emblem_1796183029991.jpg';

const BKUY_CANVAS_LETTERS: Array<{ char: string; c1: string; c2: string }> = [
  { char: 'B', c1: '#60a5fa', c2: '#67e8f9' },
  { char: 'K', c1: '#67e8f9', c2: '#5eead4' },
  { char: 'U', c1: '#38bdf8', c2: '#a5b4fc' },
  { char: 'Y', c1: '#22d3ee', c2: '#93c5fd' },
  { char: '!', c1: '#fcd34d', c2: '#fb923c' },
];

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawBkuyWordmarkOnCanvas(ctx: CanvasRenderingContext2D, x: number, y: number, fontSize: number) {
  ctx.save();
  ctx.font = `800 ${fontSize}px Outfit, "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  let cursorX = x;
  for (const item of BKUY_CANVAS_LETTERS) {
    const charWidth = ctx.measureText(item.char).width;
    const grad = ctx.createLinearGradient(cursorX, y - fontSize, cursorX + charWidth, y);
    grad.addColorStop(0, item.c1);
    grad.addColorStop(1, item.c2);
    ctx.fillStyle = grad;
    ctx.fillText(item.char, cursorX, y);
    cursorX += charWidth + 2;
  }
  ctx.restore();
  return cursorX;
}

function drawCornerFiligree(ctx: CanvasRenderingContext2D, x: number, y: number, sx: number, sy: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sx, sy);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
  ctx.lineWidth = 2.5;

  ctx.beginPath();
  ctx.moveTo(0, 44);
  ctx.lineTo(0, 0);
  ctx.lineTo(44, 0);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(10, 34);
  ctx.lineTo(10, 10);
  ctx.lineTo(34, 10);
  ctx.stroke();

  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(10, 10, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export async function renderCertificateCanvas(
  canvas: HTMLCanvasElement,
  cert: CertificateRecord,
  options?: {
    qrDataUrl?: string;
    sealUrl?: string;
  }
): Promise<void> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts
    }
  }

  const w = CERTIFICATE_CANVAS_WIDTH;
  const h = CERTIFICATE_CANVAS_HEIGHT;
  canvas.width = w;
  canvas.height = h;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const [sealImg, qrImg] = await Promise.all([
    loadImageSafe(options?.sealUrl || CERTIFICATE_SEAL_IMAGE),
    options?.qrDataUrl ? loadImageSafe(options.qrDataUrl) : Promise.resolve(null),
  ]);

  ctx.clearRect(0, 0, w, h);

  // Outer clipped card container
  ctx.save();
  drawRoundedRectPath(ctx, 0, 0, w, h, 36);
  ctx.clip();

  // Deep BelajarKuy Navy gradient background
  const bgGrad = ctx.createLinearGradient(0, 0, w, h);
  bgGrad.addColorStop(0, '#050e24');
  bgGrad.addColorStop(0.5, '#0b214d');
  bgGrad.addColorStop(1, '#06132e');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Ambient cyan & royal blue glow accents
  const glowTop = ctx.createRadialGradient(w * 0.18, h * 0.14, 20, w * 0.18, h * 0.14, 540);
  glowTop.addColorStop(0, 'rgba(37, 99, 235, 0.28)');
  glowTop.addColorStop(1, 'rgba(37, 99, 235, 0)');
  ctx.fillStyle = glowTop;
  ctx.fillRect(0, 0, w, h);

  const glowBottom = ctx.createRadialGradient(w * 0.84, h * 0.82, 20, w * 0.84, h * 0.82, 520);
  glowBottom.addColorStop(0, 'rgba(6, 182, 212, 0.20)');
  glowBottom.addColorStop(1, 'rgba(6, 182, 212, 0)');
  ctx.fillStyle = glowBottom;
  ctx.fillRect(0, 0, w, h);

  // Signature BelajarKuy geometric wave lines
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.075)';
  ctx.lineWidth = 1.6;
  for (let i = -120; i < h + 120; i += 34) {
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.bezierCurveTo(w * 0.33, i + 64, w * 0.67, i - 64, w, i + 18);
    ctx.stroke();
  }

  // Subtle architectural grid dots along top & bottom edges
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  for (let gx = 92; gx <= w - 92; gx += 48) {
    ctx.beginPath();
    ctx.arc(gx, 66, 1.5, 0, Math.PI * 2);
    ctx.arc(gx, h - 66, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Outer Gold Border & Inner Cyan Hairline
  drawRoundedRectPath(ctx, 28, 28, w - 56, h - 56, 26);
  const frameGrad = ctx.createLinearGradient(28, 28, w - 28, h - 28);
  frameGrad.addColorStop(0, 'rgba(251, 191, 36, 0.72)');
  frameGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.55)');
  frameGrad.addColorStop(1, 'rgba(251, 191, 36, 0.72)');
  ctx.strokeStyle = frameGrad;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  drawRoundedRectPath(ctx, 44, 44, w - 88, h - 88, 18);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Four corner ornaments
  drawCornerFiligree(ctx, 56, 56, 1, 1);
  drawCornerFiligree(ctx, w - 56, 56, -1, 1);
  drawCornerFiligree(ctx, 56, h - 56, 1, -1);
  drawCornerFiligree(ctx, w - 56, h - 56, -1, -1);

  // Header Row: BKUY! Logo on top-left + Seal Emblem on top-right
  const logoEndX = drawBkuyWordmarkOnCanvas(ctx, 96, 146, 52);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 22px Outfit, "Plus Jakarta Sans", sans-serif';
  ctx.fillText('BelajarKuy', logoEndX + 14, 130);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 15px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('No One Is Left Behind · belajarkuy.id', logoEndX + 14, 154);

  // Official Gold/Cyan Medallion Seal on top-right
  const sealCx = w - 156;
  const sealCy = 138;
  const sealRadius = 46;

  ctx.save();
  ctx.beginPath();
  ctx.arc(sealCx, sealCy, sealRadius + 8, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 5]);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.beginPath();
  ctx.arc(sealCx, sealCy, sealRadius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 34, 75, 0.92)';
  ctx.fill();
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 3;
  ctx.stroke();

  if (sealImg) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(sealCx, sealCy, sealRadius - 3, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(
      sealImg,
      sealCx - (sealRadius - 3),
      sealCy - (sealRadius - 3),
      (sealRadius - 3) * 2,
      (sealRadius - 3) * 2
    );
    ctx.restore();
  } else {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 20px Outfit, sans-serif';
    ctx.fillText('BKUY!', sealCx, sealCy - 6);
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '600 10px "IBM Plex Mono", monospace';
    ctx.fillText('RESMI', sealCx, sealCy + 14);
  }
  ctx.restore();

  // Official Header Tag beside seal
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fbbf24';
  ctx.font = '700 15px "IBM Plex Mono", monospace';
  ctx.fillText('SERTIFIKAT PENCAPAIAN RESMI', sealCx - sealRadius - 24, 130);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '500 15px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Terverifikasi Secara Digital', sealCx - sealRadius - 24, 154);

  // Header divider line
  const hdrLineGrad = ctx.createLinearGradient(96, 206, w - 96, 206);
  hdrLineGrad.addColorStop(0, 'rgba(56, 189, 248, 0.05)');
  hdrLineGrad.addColorStop(0.25, 'rgba(56, 189, 248, 0.4)');
  hdrLineGrad.addColorStop(0.5, 'rgba(251, 191, 36, 0.55)');
  hdrLineGrad.addColorStop(0.75, 'rgba(56, 189, 248, 0.4)');
  hdrLineGrad.addColorStop(1, 'rgba(56, 189, 248, 0.05)');
  ctx.strokeStyle = hdrLineGrad;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(96, 206);
  ctx.lineTo(w - 96, 206);
  ctx.stroke();

  // Center Certificate Title & Recipient Block
  ctx.textAlign = 'center';
  ctx.fillStyle = '#38bdf8';
  ctx.font = '700 20px "IBM Plex Mono", monospace';
  ctx.fillText('S E R T I F I K A T   K O N S I S T E N S I   &   P R E S T A S I', w / 2, 278);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Dengan bangga diberikan kepada:', w / 2, 336);

  // Dynamic font sizing for recipientName so long names never overflow
  const recipient = (cert.recipientName || 'Pelajar BelajarKuy').trim();
  let nameFontSize = 72;
  ctx.font = `800 ${nameFontSize}px Outfit, "Plus Jakarta Sans", sans-serif`;
  while (ctx.measureText(recipient).width > w - 260 && nameFontSize > 40) {
    nameFontSize -= 4;
    ctx.font = `800 ${nameFontSize}px Outfit, "Plus Jakarta Sans", sans-serif`;
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillText(recipient, w / 2, 424);

  // Accent underline under recipient name
  const nameBarGrad = ctx.createLinearGradient(w / 2 - 260, 452, w / 2 + 260, 452);
  nameBarGrad.addColorStop(0, 'rgba(251, 191, 36, 0)');
  nameBarGrad.addColorStop(0.5, 'rgba(251, 191, 36, 0.85)');
  nameBarGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.strokeStyle = nameBarGrad;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 280, 452);
  ctx.lineTo(w / 2 + 280, 452);
  ctx.stroke();

  ctx.fillStyle = '#7dd3fc';
  ctx.font = '600 20px "IBM Plex Mono", monospace';
  ctx.fillText(`Student ID: ${cert.studentId}`, w / 2, 496);

  // Achievement citation body
  const citation = `Atas dedikasi dan konsistensi dalam menyelesaikan "${cert.achievementTitle}" pada periode ${cert.periodLabel}, dengan capaian ${cert.totalActivities} aktivitas pembelajaran terverifikasi di ekosistem BelajarKuy.`;
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '400 25px "Plus Jakarta Sans", sans-serif';
  const citationLines = wrapTextLines(ctx, citation, w - 340, 4);
  let citationY = 564;
  for (const line of citationLines) {
    ctx.fillText(line, w / 2, citationY);
    citationY += 38;
  }

  // Three clean typographic stat columns (no pill boxes!)
  const bandY = 740;
  const colPositions = [w * 0.25, w * 0.5, w * 0.75];
  const issuedLabel = formatFirestoreTime(cert.issuedAt) || '-';
  const metrics = [
    { label: 'AKTIVITAS TERVERIFIKASI', value: `${cert.totalActivities} Aktivitas` },
    { label: 'PERIODE PENCAPAIAN', value: cert.periodLabel || 'Konsistensi Belajar' },
    { label: 'TANGGAL TERBIT', value: issuedLabel },
  ];

  // Subtle horizontal rule above & below metrics band
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(180, bandY - 24);
  ctx.lineTo(w - 180, bandY - 24);
  ctx.moveTo(180, bandY + 66);
  ctx.lineTo(w - 180, bandY + 66);
  ctx.stroke();

  metrics.forEach((m, idx) => {
    const cx = colPositions[idx];
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 14px "IBM Plex Mono", monospace';
    ctx.fillText(m.label, cx, bandY + 6);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 22px Outfit, "Plus Jakarta Sans", sans-serif';
    ctx.fillText(m.value.slice(0, 32), cx, bandY + 40);

    if (idx < metrics.length - 1) {
      const divX = (colPositions[idx] + colPositions[idx + 1]) / 2;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.beginPath();
      ctx.moveTo(divX, bandY - 10);
      ctx.lineTo(divX, bandY + 52);
      ctx.stroke();
    }
  });

  // Footer Row: Left CEO Signature Block + Center Instagram Verification + Right QR Card
  const footerBaseY = h - 116;

  // Handwritten-style vector CEO signature flourish (Bukhrrhndi)
  ctx.save();
  ctx.strokeStyle = '#f8fafc';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  // Capital "B" & flowing cursive stroke for Bukhrrhndi
  ctx.moveTo(118, footerBaseY - 46);
  ctx.bezierCurveTo(114, footerBaseY - 96, 128, footerBaseY - 102, 134, footerBaseY - 62);
  ctx.bezierCurveTo(148, footerBaseY - 96, 174, footerBaseY - 88, 152, footerBaseY - 66);
  ctx.bezierCurveTo(182, footerBaseY - 66, 180, footerBaseY - 42, 138, footerBaseY - 46);
  // Flowing cursive mid-strokes
  ctx.bezierCurveTo(164, footerBaseY - 52, 178, footerBaseY - 72, 192, footerBaseY - 54);
  ctx.bezierCurveTo(202, footerBaseY - 42, 214, footerBaseY - 84, 224, footerBaseY - 52);
  ctx.bezierCurveTo(234, footerBaseY - 40, 246, footerBaseY - 66, 258, footerBaseY - 50);
  ctx.bezierCurveTo(270, footerBaseY - 42, 286, footerBaseY - 76, 298, footerBaseY - 52);
  ctx.bezierCurveTo(312, footerBaseY - 44, 330, footerBaseY - 60, 354, footerBaseY - 54);
  ctx.stroke();

  // Signature underline swoop
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.78)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(124, footerBaseY - 38);
  ctx.bezierCurveTo(210, footerBaseY - 48, 290, footerBaseY - 34, 376, footerBaseY - 44);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = 'rgba(251, 191, 36, 0.62)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(110, footerBaseY - 26);
  ctx.lineTo(420, footerBaseY - 26);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 20px Outfit, "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Bukhrrhndi', 110, footerBaseY + 2);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('CEO BKUY! (BelajarKuy)', 110, footerBaseY + 24);

  ctx.fillStyle = '#fbbf24';
  ctx.font = '600 14px "IBM Plex Mono", monospace';
  ctx.fillText(`ID Verifikasi: ${cert.certId}`, 110, footerBaseY + 48);

  // Center verification text (Instagram @belajarkuy.id)
  ctx.textAlign = 'center';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Cek keaslian sertifikat di Instagram:', w / 2, footerBaseY - 2);
  ctx.fillStyle = '#38bdf8';
  ctx.font = '700 18px "IBM Plex Mono", monospace';
  ctx.fillText('@belajarkuy.id', w / 2, footerBaseY + 24);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 13px "IBM Plex Mono", monospace';
  ctx.fillText('belajarkuy.id', w / 2, footerBaseY + 46);

  // QR Verification Box on bottom-right
  const qrBoxSize = 132;
  const qrX = w - 110 - qrBoxSize;
  const qrY = footerBaseY - 94;

  drawRoundedRectPath(ctx, qrX, qrY, qrBoxSize, qrBoxSize, 16);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.8)';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (qrImg) {
    ctx.drawImage(qrImg, qrX + 8, qrY + 8, qrBoxSize - 16, qrBoxSize - 16);
  } else {
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.font = '700 14px "IBM Plex Mono", monospace';
    ctx.fillText('QR VERIF', qrX + qrBoxSize / 2, qrY + qrBoxSize / 2 + 4);
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Scan QR atau cek @belajarkuy.id', w - 110, footerBaseY + 56);

  ctx.restore();
}

function safeFileSlug(cert: CertificateRecord): string {
  const cleanName = (cert.recipientName || 'Pelajar')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 28);
  return `${cert.certId}-${cleanName || 'sertifikat'}`;
}

export function downloadCertificatePng(canvas: HTMLCanvasElement, cert: CertificateRecord): void {
  const filename = `${safeFileSlug(cert)}.png`;
  if (typeof canvas.toBlob === 'function') {
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    }, 'image/png');
    return;
  }
  const link = document.createElement('a');
  link.download = filename;
  link.href = canvas.toDataURL('image/png');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Generates a real A4 landscape PDF (842 x 595 pt) directly in-browser from the high-res canvas JPEG,
 * ensuring "Simpan PDF" works reliably even in sandboxed iframe environments without popup blocking.
 */
export function downloadCertificatePdf(canvas: HTMLCanvasElement, cert: CertificateRecord): void {
  const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const imgBytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    imgBytes[i] = binary.charCodeAt(i);
  }

  const pageWidth = 842; // A4 Landscape width in pt
  const pageHeight = 595; // A4 Landscape height in pt
  const contentStream = `q\n${pageWidth} 0 0 ${pageHeight} 0 0 cm\n/Im0 Do\nQ\n`;

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteLength = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    byteLength += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    byteLength += b.length;
  };

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  // Obj 1: Catalog
  offsets.push(byteLength);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Obj 2: Pages
  offsets.push(byteLength);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  // Obj 3: Page
  offsets.push(byteLength);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  // Obj 4: JPEG Image XObject
  offsets.push(byteLength);
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgBytes.length} >>\nstream\n`
  );
  pushBytes(imgBytes);
  pushStr('\nendstream\nendobj\n');

  // Obj 5: Content stream
  offsets.push(byteLength);
  pushStr(`5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`);

  // Cross-reference table
  const xrefStart = byteLength;
  pushStr(`xref\n0 ${offsets.length}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`
  );

  const blob = new Blob(chunks as BlobPart[], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeFileSlug(cert)}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Prints strictly the rendered certificate canvas using an isolated hidden print iframe,
 * avoiding dashboard chrome, sidebar, or window.open popups.
 */
export function printCertificateCanvas(
  canvas: HTMLCanvasElement,
  cert: CertificateRecord
): Promise<'printed' | 'fallback_pdf'> {
  return new Promise((resolve) => {
    const dataUrl = canvas.toDataURL('image/png');
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');

    const cleanup = () => {
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1500);
    };

    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      cleanup();
      downloadCertificatePdf(canvas, cert);
      resolve('fallback_pdf');
      return;
    }

    doc.open();
    doc.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Sertifikat BelajarKuy - ${cert.certId}</title>
  <style>
    @page { size: A4 landscape; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      background: #050e24;
      display: flex;
      align-items: center;
      justify-content: center;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    img {
      max-width: 100vw;
      max-height: 100vh;
      width: 100%;
      height: auto;
      object-fit: contain;
      display: block;
    }
  </style>
</head>
<body>
  <img id="cert-img" src="${dataUrl}" alt="Sertifikat BelajarKuy ${cert.certId}" />
</body>
</html>`);
    doc.close();

    const triggerPrint = () => {
      try {
        const win = iframe.contentWindow;
        if (!win) {
          cleanup();
          downloadCertificatePdf(canvas, cert);
          resolve('fallback_pdf');
          return;
        }
        win.focus();
        win.print();
        cleanup();
        resolve('printed');
      } catch {
        cleanup();
        downloadCertificatePdf(canvas, cert);
        resolve('fallback_pdf');
      }
    };

    const imgEl = doc.getElementById('cert-img') as HTMLImageElement | null;
    if (imgEl && !imgEl.complete) {
      imgEl.onload = () => setTimeout(triggerPrint, 80);
      imgEl.onerror = () => {
        cleanup();
        downloadCertificatePdf(canvas, cert);
        resolve('fallback_pdf');
      };
    } else {
      setTimeout(triggerPrint, 80);
    }
  });
}
