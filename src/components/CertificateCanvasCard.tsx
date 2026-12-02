import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Download, FileText, Printer } from 'lucide-react';
import {
  downloadCertificatePdf,
  downloadCertificatePng,
  printCertificateCanvas,
  renderCertificateCanvas,
} from '../lib/certificateCanvas';
import type { CertificateRecord } from '../types/belajarkuy';

interface CertificateCanvasCardProps {
  cert: CertificateRecord;
  qrDataUrl?: string;
  onNotify?: (title: string, description: string, tone?: 'info' | 'success' | 'error') => void;
}

export function CertificateCanvasCard({
  cert,
  qrDataUrl,
  onNotify,
}: CertificateCanvasCardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [localQrUrl, setLocalQrUrl] = useState<string>(qrDataUrl || '');
  const [rendering, setRendering] = useState(true);
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (qrDataUrl) {
      setLocalQrUrl(qrDataUrl);
      return;
    }
    let active = true;
    const verifyUrl = `${window.location.origin}/?verifyCert=${encodeURIComponent(cert.certId)}`;
    void QRCode.toDataURL(verifyUrl, { width: 220, margin: 1 })
      .then((url) => {
        if (active) setLocalQrUrl(url);
      })
      .catch(() => {
        // Ignore fallback
      });
    return () => {
      active = false;
    };
  }, [cert.certId, qrDataUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    setRendering(true);
    void renderCertificateCanvas(canvas, cert, { qrDataUrl: localQrUrl || undefined }).finally(() => {
      if (!cancelled) setRendering(false);
    });
    return () => {
      cancelled = true;
    };
  }, [cert, localQrUrl]);

  const handlePrint = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setPrinting(true);
    try {
      const result = await printCertificateCanvas(canvas, cert);
      if (result === 'fallback_pdf') {
        onNotify?.(
          'Sertifikat Disimpan ke PDF',
          'Browser tidak mendukung cetak langsung di panel ini, sehingga sertifikat otomatis diunduh sebagai PDF.',
          'info'
        );
      } else {
        onNotify?.('Siap Dicetak', 'Dialog cetak sertifikat telah dibuka.', 'success');
      }
    } finally {
      setPrinting(false);
    }
  };

  const handleDownloadPdf = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    downloadCertificatePdf(canvas, cert);
    onNotify?.('PDF Tersimpan', `Sertifikat ${cert.certId}.pdf berhasil diunduh.`, 'success');
  };

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    downloadCertificatePng(canvas, cert);
    onNotify?.('Gambar PNG Tersimpan', `Sertifikat ${cert.certId}.png berhasil diunduh.`, 'success');
  };

  const handleCopyVerifyLink = async () => {
    const link = `${window.location.origin}/?verifyCert=${encodeURIComponent(cert.certId)}`;
    try {
      await navigator.clipboard.writeText(link);
      onNotify?.('Tautan Disalin', 'Link verifikasi keaslian sertifikat disalin ke clipboard.', 'success');
    } catch {
      onNotify?.('Salin Manual', `ID Sertifikat: ${cert.certId}`, 'info');
    }
  };

  return (
    <div className="bk-surface rounded-3xl p-4 sm:p-6 space-y-4">
      {/* Live Canvas Certificate Preview */}
      <div className="relative w-full overflow-hidden rounded-2xl border border-amber-400/30 shadow-2xl bg-[#050e24]">
        <canvas
          ref={canvasRef}
          aria-label={`Sertifikat BelajarKuy milik ${cert.recipientName} (${cert.certId})`}
          className="w-full h-auto block"
        />
        {rendering && (
          <div className="absolute inset-0 bg-[#050e24]/60 flex items-center justify-center text-xs text-cyan-200 font-medium">
            Merender kanvas sertifikat...
          </div>
        )}
      </div>

      {/* Working Print, PDF, PNG, and Share Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="text-xs bk-text-muted font-mono-tabular">
          ID Verifikasi: <span className="text-amber-300 font-semibold">{cert.certId}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={rendering || printing}
            onClick={() => void handlePrint()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bk-accent-bg text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" />
            {printing ? 'Menyiapkan...' : 'Cetak'}
          </button>
          <button
            type="button"
            disabled={rendering}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bk-surface-elevated hover:bg-white/10 text-xs font-semibold bk-text-primary whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <FileText className="w-3.5 h-3.5 text-amber-400" />
            Simpan PDF
          </button>
          <button
            type="button"
            disabled={rendering}
            onClick={handleDownloadPng}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bk-surface-elevated hover:bg-white/10 text-xs font-semibold bk-text-primary whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            Simpan PNG
          </button>
          <button
            type="button"
            onClick={() => void handleCopyVerifyLink()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bk-surface-elevated hover:bg-white/10 text-xs font-medium bk-text-secondary whitespace-nowrap cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Salin Link
          </button>
        </div>
      </div>
    </div>
  );
}
