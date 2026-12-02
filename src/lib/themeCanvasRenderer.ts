export type ThemeCanvasMode = 'card' | 'emblem';

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function drawStarPolygon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points: number,
  rotation = -Math.PI / 2
) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = rotation + (i * Math.PI) / points;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawFlamePath(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - 22 * scale);
  ctx.bezierCurveTo(
    cx + 15 * scale,
    cy - 8 * scale,
    cx + 18 * scale,
    cy + 10 * scale,
    cx,
    cy + 20 * scale
  );
  ctx.bezierCurveTo(
    cx - 18 * scale,
    cy + 10 * scale,
    cx - 15 * scale,
    cy - 6 * scale,
    cx - 4 * scale,
    cy - 10 * scale
  );
  ctx.bezierCurveTo(
    cx - 6 * scale,
    cy - 2 * scale,
    cx + 2 * scale,
    cy - 12 * scale,
    cx,
    cy - 22 * scale
  );
  ctx.closePath();
}

function drawSunflower(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, petals = 14) {
  ctx.save();
  for (let i = 0; i < petals; i++) {
    const angle = (i * Math.PI * 2) / petals;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.ellipse(r * 0.62, 0, r * 0.45, r * 0.17, 0, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? '#facc15' : '#f59e0b';
    ctx.fill();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.34, 0, Math.PI * 2);
  ctx.fillStyle = '#451a03';
  ctx.fill();
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = Math.max(1, r * 0.05);
  ctx.stroke();
  ctx.restore();
}

function drawCardArtwork(ctx: CanvasRenderingContext2D, w: number, h: number, themeId: string) {
  const rand = seededRand(themeId.split('').reduce((a, ch) => a + ch.charCodeAt(0) * 31, 7));

  switch (themeId) {
    case 'band-dongker': {
      // Ceriwis Necis / Bertaruh Pada Api: punk zine crimson-charcoal split + jagged halftone + flame
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#09090b');
      bg.addColorStop(1, '#3f0707');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Ripped punk zine diagonal red block
      ctx.beginPath();
      ctx.moveTo(w * 0.42, 0);
      for (let y = 0; y <= h; y += 14) {
        const jag = (rand() - 0.5) * 16;
        ctx.lineTo(w * 0.58 + (y / h) * w * 0.18 + jag, y);
      }
      ctx.lineTo(w, h);
      ctx.lineTo(w, 0);
      ctx.closePath();
      ctx.fillStyle = 'rgba(220, 38, 38, 0.42)';
      ctx.fill();

      // Xerox halftone grid dots
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      for (let x = 10; x < w; x += 14) {
        for (let y = 10; y < h; y += 14) {
          ctx.beginPath();
          ctx.arc(x, y, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Stylized flame emblem on right
      const fGlow = ctx.createRadialGradient(w * 0.8, h * 0.56, 4, w * 0.8, h * 0.56, w * 0.25);
      fGlow.addColorStop(0, 'rgba(248, 113, 113, 0.55)');
      fGlow.addColorStop(1, 'rgba(248, 113, 113, 0)');
      ctx.fillStyle = fGlow;
      ctx.fillRect(0, 0, w, h);

      drawFlamePath(ctx, w * 0.82, h * 0.56, Math.min(w, h) * 0.015);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.82)';
      ctx.fill();
      drawFlamePath(ctx, w * 0.82, h * 0.6, Math.min(w, h) * 0.0085);
      ctx.fillStyle = 'rgba(254, 240, 138, 0.9)';
      ctx.fill();
      break;
    }

    case 'band-panturas': {
      // Ombak Banyu Asmara: 70s surf-rock poster sun + retro striped horizon + curling ocean waves
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#0c2d48');
      bg.addColorStop(0.55, '#075985');
      bg.addColorStop(1, '#7c2d12');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Retro setting sun on right
      const sunX = w * 0.78;
      const sunY = h * 0.44;
      const sunR = Math.min(w, h) * 0.26;
      const sunGrad = ctx.createLinearGradient(sunX, sunY - sunR, sunX, sunY + sunR);
      sunGrad.addColorStop(0, '#fde047');
      sunGrad.addColorStop(0.55, '#fb923c');
      sunGrad.addColorStop(1, '#dc2626');
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
      ctx.fillStyle = sunGrad;
      ctx.fill();

      // Horizontal 70s stripes cutting lower sun
      ctx.fillStyle = '#075985';
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(sunX - sunR - 2, sunY + 4 + i * 8, sunR * 2 + 4, 3);
      }

      // Curling surf wave bands across bottom
      for (let layer = 0; layer < 3; layer++) {
        const baseY = h * (0.68 + layer * 0.11);
        ctx.beginPath();
        ctx.moveTo(0, h);
        ctx.lineTo(0, baseY);
        ctx.bezierCurveTo(w * 0.28, baseY - 26, w * 0.56, baseY + 22, w, baseY - 14);
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = layer === 0 ? 'rgba(14, 165, 233, 0.48)' : layer === 1 ? 'rgba(6, 182, 212, 0.55)' : 'rgba(12, 45, 72, 0.85)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      break;
    }

    case 'band-changcuters': {
      // Racun Dunia: crimson garage stage + checkered racing band + bold electric yellow lightning bolt
      const bg = ctx.createRadialGradient(w * 0.72, h * 0.35, 10, w * 0.5, h * 0.5, w * 0.9);
      bg.addColorStop(0, '#b91c1c');
      bg.addColorStop(0.6, '#450a0a');
      bg.addColorStop(1, '#111827');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Subtle checkered stripe at bottom
      const sq = 12;
      for (let x = 0; x < w; x += sq) {
        for (let row = 0; row < 2; row++) {
          if (((x / sq) + row) % 2 === 0) {
            ctx.fillStyle = 'rgba(250, 204, 21, 0.14)';
            ctx.fillRect(x, h - 24 + row * sq, sq, sq);
          }
        }
      }

      // Electric lightning bolt on right
      ctx.save();
      ctx.translate(w * 0.8, h * 0.5);
      ctx.beginPath();
      ctx.moveTo(8, -42);
      ctx.lineTo(-18, 4);
      ctx.lineTo(-2, 4);
      ctx.lineTo(-14, 44);
      ctx.lineTo(22, -6);
      ctx.lineTo(4, -6);
      ctx.closePath();
      ctx.fillStyle = 'rgba(250, 204, 21, 0.85)';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'band-hindia': {
      // Menari Dengan Bayangan: poetic charcoal monochrome + amber window light beam + eclipsed shadow
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#09090b');
      bg.addColorStop(0.65, '#18181b');
      bg.addColorStop(1, '#291c09');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Diagonal amber window shaft of light
      ctx.beginPath();
      ctx.moveTo(w * 0.65, 0);
      ctx.lineTo(w, 0);
      ctx.lineTo(w * 0.52, h);
      ctx.lineTo(w * 0.25, h);
      ctx.closePath();
      const beam = ctx.createLinearGradient(w * 0.8, 0, w * 0.35, h);
      beam.addColorStop(0, 'rgba(245, 158, 11, 0.28)');
      beam.addColorStop(1, 'rgba(245, 158, 11, 0.02)');
      ctx.fillStyle = beam;
      ctx.fill();

      // Eclipsed moon / shadow disc
      ctx.beginPath();
      ctx.arc(w * 0.82, h * 0.45, Math.min(w, h) * 0.22, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(226, 232, 240, 0.22)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(w * 0.79, h * 0.47, Math.min(w, h) * 0.2, 0, Math.PI * 2);
      ctx.fillStyle = '#09090b';
      ctx.fill();
      break;
    }

    case 'band-dipha-barus': {
      // No One Can Stop Us: ultraviolet electronic synth + neon sonic rings + equalizer spectrum bars
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#1e0b36');
      bg.addColorStop(0.55, '#3b0764');
      bg.addColorStop(1, '#083344');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Concentric neon pulse rings
      for (let i = 1; i <= 4; i++) {
        ctx.beginPath();
        ctx.arc(w * 0.78, h * 0.44, i * 24, 0, Math.PI * 2);
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(6, 182, 212, 0.35)' : 'rgba(236, 72, 153, 0.35)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Equalizer waveform bars along bottom
      const bars = 24;
      const bw = w / bars;
      for (let i = 0; i < bars; i++) {
        const bh = 16 + Math.abs(Math.sin(i * 0.55)) * (h * 0.38);
        const barGrad = ctx.createLinearGradient(0, h - bh, 0, h);
        barGrad.addColorStop(0, 'rgba(34, 211, 238, 0.65)');
        barGrad.addColorStop(1, 'rgba(168, 85, 247, 0.25)');
        ctx.fillStyle = barGrad;
        ctx.fillRect(i * bw + 2, h - bh, Math.max(2, bw - 4), bh);
      }
      break;
    }

    case 'band-sal-priadi': {
      // Gala Bunga Matahari / Markers & Such: cobalt painterly sky + hand-painted sunflower
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#0c2240');
      bg.addColorStop(0.55, '#1d4ed8');
      bg.addColorStop(1, '#451a03');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Soft painterly marker strokes
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.16)';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(16, 24 + i * 32);
        ctx.quadraticCurveTo(w * 0.4, 14 + i * 28, w * 0.65, 36 + i * 24);
        ctx.stroke();
      }

      drawSunflower(ctx, w * 0.8, h * 0.54, Math.min(w, h) * 0.3, 14);
      break;
    }

    case 'band-nadin-amizah': {
      // Selamat Ulang Tahun: warm nostalgic sepia/rose + birthday candle light halo + vintage film border
      const bg = ctx.createRadialGradient(w * 0.78, h * 0.45, 6, w * 0.6, h * 0.5, w * 0.9);
      bg.addColorStop(0, '#7f1d1d');
      bg.addColorStop(0.55, '#3b151e');
      bg.addColorStop(1, '#1c1012');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Soft concentric petal curves
      for (let i = 1; i <= 4; i++) {
        ctx.beginPath();
        ctx.arc(w * 0.8, h * 0.58, i * 22, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(253, 164, 175, 0.18)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // Candle body & glowing flame
      const cx = w * 0.8;
      const cy = h * 0.58;
      const glow = ctx.createRadialGradient(cx, cy - 22, 2, cx, cy - 22, 48);
      glow.addColorStop(0, 'rgba(254, 243, 199, 0.75)');
      glow.addColorStop(1, 'rgba(254, 243, 199, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(cx - 5, cy - 10, 10, 38);
      drawFlamePath(ctx, cx, cy - 24, 0.7);
      ctx.fillStyle = '#fbbf24';
      ctx.fill();

      // Vintage film sprocket edge
      ctx.fillStyle = 'rgba(254, 243, 199, 0.12)';
      for (let x = 14; x < w; x += 26) {
        ctx.fillRect(x, 6, 12, 4);
        ctx.fillRect(x, h - 10, 12, 4);
      }
      break;
    }

    case 'band-fstvlst': {
      // Hits Kitsch / Tanah Indah: Yogyakarta industrial hazard yellow & sharp charcoal stencil blocks
      ctx.fillStyle = '#18181b';
      ctx.fillRect(0, 0, w, h);

      // Diagonal hazard bars on right
      ctx.save();
      ctx.beginPath();
      ctx.rect(w * 0.62, 0, w * 0.38, h);
      ctx.clip();
      ctx.fillStyle = 'rgba(234, 179, 8, 0.25)';
      for (let x = -h; x < w + h; x += 22) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 11, 0);
        ctx.lineTo(x - h + 11, h);
        ctx.lineTo(x - h, h);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Bold geometric diamond & horizon lines
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(w * 0.78, h * 0.24);
      ctx.lineTo(w * 0.9, h * 0.5);
      ctx.lineTo(w * 0.78, h * 0.76);
      ctx.lineTo(w * 0.66, h * 0.5);
      ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
      ctx.fill();
      break;
    }

    case 'band-lomba-sihir': {
      // Selamat Datang di Ujung Dunia: metropolitan Jakarta twilight purple-magenta skyline
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#1e1b4b');
      bg.addColorStop(0.55, '#581c87');
      bg.addColorStop(1, '#9d174d');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Glowing neon city sunset sun
      ctx.beginPath();
      ctx.arc(w * 0.78, h * 0.42, 34, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.45)';
      ctx.fill();

      // City skyscraper silhouettes
      const buildings = [
        { x: 0.48, bw: 0.08, bh: 0.36 },
        { x: 0.57, bw: 0.09, bh: 0.52 },
        { x: 0.67, bw: 0.07, bh: 0.4 },
        { x: 0.75, bw: 0.1, bh: 0.62 },
        { x: 0.86, bw: 0.08, bh: 0.45 },
        { x: 0.94, bw: 0.06, bh: 0.34 },
      ];
      buildings.forEach((b) => {
        const bx = w * b.x;
        const bw = w * b.bw;
        const bh = h * b.bh;
        ctx.fillStyle = '#0f0a24';
        ctx.fillRect(bx, h - bh, bw, bh);
        // Pixel neon windows
        ctx.fillStyle = 'rgba(244, 114, 182, 0.65)';
        for (let wy = h - bh + 8; wy < h - 8; wy += 10) {
          for (let wx = bx + 4; wx < bx + bw - 5; wx += 7) {
            if (rand() > 0.4) ctx.fillRect(wx, wy, 3, 4);
          }
        }
      });
      break;
    }

    case 'band-alkateri': {
      // Di Antara Bintang: cosmic starfield constellation & analog cassette silhouette
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#0b1026');
      bg.addColorStop(0.6, '#1e1b4b');
      bg.addColorStop(1, '#312e81');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Constellation stars & golden connecting lines
      const pts: Array<[number, number]> = [
        [w * 0.55, h * 0.24],
        [w * 0.68, h * 0.34],
        [w * 0.78, h * 0.2],
        [w * 0.88, h * 0.38],
        [w * 0.76, h * 0.58],
      ];
      ctx.strokeStyle = 'rgba(252, 211, 77, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      pts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();

      for (let i = 0; i < 24; i++) {
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath();
        ctx.arc(rand() * w, rand() * h, rand() * 1.4 + 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      pts.forEach(([x, y]) => {
        drawStarPolygon(ctx, x, y, 6, 2, 4, 0);
        ctx.fillStyle = '#fcd34d';
        ctx.fill();
      });

      // Analog cassette outline on bottom-right
      const cx = w * 0.78;
      const cy = h * 0.72;
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(cx - 28, cy - 16, 56, 32);
      ctx.beginPath();
      ctx.arc(cx - 12, cy, 6, 0, Math.PI * 2);
      ctx.arc(cx + 12, cy, 6, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'independence-day': {
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#450a0a');
      bg.addColorStop(0.55, '#991b1b');
      bg.addColorStop(1, '#1f2937');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Flowing red & white ribbon waves
      ctx.beginPath();
      ctx.moveTo(w * 0.42, 0);
      ctx.bezierCurveTo(w * 0.65, h * 0.35, w * 0.55, h * 0.7, w * 0.85, h);
      ctx.lineTo(w, h);
      ctx.lineTo(w, 0);
      ctx.closePath();
      ctx.fillStyle = 'rgba(248, 250, 252, 0.2)';
      ctx.fill();

      drawStarPolygon(ctx, w * 0.8, h * 0.48, 28, 12, 8);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.75)';
      ctx.fill();
      break;
    }

    case 'halloween': {
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#130724');
      bg.addColorStop(0.6, '#3b0764');
      bg.addColorStop(1, '#431407');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Moon
      ctx.beginPath();
      ctx.arc(w * 0.78, h * 0.36, 30, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(254, 240, 138, 0.3)';
      ctx.fill();

      // Carved pumpkin silhouette
      const px = w * 0.79;
      const py = h * 0.64;
      ctx.fillStyle = '#ea580c';
      ctx.beginPath();
      ctx.ellipse(px, py, 26, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      // Triangle eyes
      ctx.beginPath();
      ctx.moveTo(px - 10, py - 4);
      ctx.lineTo(px - 4, py - 4);
      ctx.lineTo(px - 7, py - 10);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(px + 4, py - 4);
      ctx.lineTo(px + 10, py - 4);
      ctx.lineTo(px + 7, py - 10);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'merry-christmas': {
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#052e16');
      bg.addColorStop(0.6, '#14532d');
      bg.addColorStop(1, '#450a0a');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Snowflakes
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 14; i++) {
        const sx = rand() * w;
        const sy = rand() * h;
        for (let a = 0; a < 3; a++) {
          const ang = (a * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(sx - Math.cos(ang) * 5, sy - Math.sin(ang) * 5);
          ctx.lineTo(sx + Math.cos(ang) * 5, sy + Math.sin(ang) * 5);
          ctx.stroke();
        }
      }

      // Pine tree + gold star
      const tx = w * 0.8;
      const ty = h * 0.78;
      ctx.fillStyle = 'rgba(34, 197, 94, 0.55)';
      [0, 1, 2].forEach((tier) => {
        ctx.beginPath();
        ctx.moveTo(tx, ty - 58 + tier * 16);
        ctx.lineTo(tx - (14 + tier * 8), ty - 34 + tier * 17);
        ctx.lineTo(tx + (14 + tier * 8), ty - 34 + tier * 17);
        ctx.closePath();
        ctx.fill();
      });
      drawStarPolygon(ctx, tx, ty - 64, 9, 4, 5);
      ctx.fillStyle = '#fde047';
      ctx.fill();
      break;
    }

    case 'ramadan-lentera': {
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#022c22');
      bg.addColorStop(1, '#064e3b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Crescent moon
      ctx.beginPath();
      ctx.arc(w * 0.78, h * 0.34, 22, 0, Math.PI * 2);
      ctx.fillStyle = '#fcd34d';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(w * 0.81, h * 0.32, 19, 0, Math.PI * 2);
      ctx.fillStyle = '#043c2e';
      ctx.fill();

      // Fanous lantern
      const lx = w * 0.8;
      const ly = h * 0.68;
      const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 36);
      glow.addColorStop(0, 'rgba(252, 211, 77, 0.65)');
      glow.addColorStop(1, 'rgba(252, 211, 77, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#fcd34d';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(lx - 9, ly - 14, 18, 24);
      break;
    }

    case 'casual-senja': {
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#291d14');
      bg.addColorStop(1, '#452c1a');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Espresso cup crema rings
      const cx = w * 0.79;
      const cy = h * 0.56;
      [34, 26, 18].forEach((r, idx) => {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = idx === 1 ? 'rgba(254, 243, 199, 0.35)' : 'rgba(251, 191, 36, 0.25)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      });
      break;
    }

    case 'casual-mint': {
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#062b26');
      bg.addColorStop(1, '#0f3f4a');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(110, 231, 183, 0.32)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(0, h * (0.45 + i * 0.14));
        ctx.bezierCurveTo(w * 0.35, h * (0.2 + i * 0.1), w * 0.7, h * (0.8 - i * 0.08), w, h * (0.35 + i * 0.12));
        ctx.stroke();
      }
      break;
    }

    default: {
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#0f172a');
      bg.addColorStop(1, '#1e293b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.lineWidth = 1.5;
      [26, 44, 62].forEach((r) => {
        ctx.beginPath();
        ctx.arc(w * 0.82, h * 0.5, r, 0, Math.PI * 2);
        ctx.stroke();
      });
      break;
    }
  }

  // Subtle dark readability vignette on left side for crisp foreground typography
  const vignette = ctx.createLinearGradient(0, 0, w * 0.75, 0);
  vignette.addColorStop(0, 'rgba(6, 10, 20, 0.58)');
  vignette.addColorStop(1, 'rgba(6, 10, 20, 0)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);
}

function drawEmblemArtwork(ctx: CanvasRenderingContext2D, size: number, themeId: string) {
  const cx = size / 2;
  const cy = size / 2;
  ctx.fillStyle = '#090d1a';
  ctx.fillRect(0, 0, size, size);

  switch (themeId) {
    case 'band-dongker':
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(0, 0, size, size);
      drawFlamePath(ctx, cx, cy + 1, size * 0.025);
      ctx.fillStyle = '#fef08a';
      ctx.fill();
      break;
    case 'band-panturas':
      ctx.fillStyle = '#0369a1';
      ctx.fillRect(0, 0, size, size);
      ctx.beginPath();
      ctx.arc(cx, cy - 1, size * 0.27, 0, Math.PI * 2);
      ctx.fillStyle = '#fb923c';
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(0, cy + size * 0.12, size, size * 0.4);
      break;
    case 'band-changcuters':
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(0, 0, size, size);
      ctx.beginPath();
      ctx.moveTo(cx + 2, cy - size * 0.34);
      ctx.lineTo(cx - size * 0.2, cy + 1);
      ctx.lineTo(cx, cy + 1);
      ctx.lineTo(cx - 2, cy + size * 0.34);
      ctx.lineTo(cx + size * 0.2, cy - 1);
      ctx.lineTo(cx, cy - 1);
      ctx.closePath();
      ctx.fillStyle = '#facc15';
      ctx.fill();
      break;
    case 'band-hindia':
      ctx.fillStyle = '#18181b';
      ctx.fillRect(0, 0, size, size);
      ctx.beginPath();
      ctx.arc(cx + 1.5, cy, size * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = '#f59e0b';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx - 1.5, cy + 1, size * 0.24, 0, Math.PI * 2);
      ctx.fillStyle = '#09090b';
      ctx.fill();
      break;
    case 'band-dipha-barus':
      ctx.fillStyle = '#3b0764';
      ctx.fillRect(0, 0, size, size);
      [0.24, 0.44, 0.64, 0.38].forEach((hRatio, idx) => {
        ctx.fillStyle = idx % 2 === 0 ? '#22d3ee' : '#e879f9';
        const bw = size * 0.14;
        const bh = size * hRatio;
        ctx.fillRect(size * 0.14 + idx * (bw + 1.5), size * 0.82 - bh, bw, bh);
      });
      break;
    case 'band-sal-priadi':
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(0, 0, size, size);
      drawSunflower(ctx, cx, cy, size * 0.36, 10);
      break;
    case 'band-nadin-amizah':
      ctx.fillStyle = '#4c1d24';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(cx - 2, cy, 4, size * 0.34);
      drawFlamePath(ctx, cx, cy - 3, size * 0.015);
      ctx.fillStyle = '#fda4af';
      ctx.fill();
      break;
    case 'band-fstvlst':
      ctx.fillStyle = '#18181b';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy - size * 0.3);
      ctx.lineTo(cx + size * 0.3, cy);
      ctx.lineTo(cx, cy + size * 0.3);
      ctx.lineTo(cx - size * 0.3, cy);
      ctx.closePath();
      ctx.stroke();
      break;
    case 'band-lomba-sihir':
      ctx.fillStyle = '#4c1d95';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#f472b6';
      ctx.fillRect(size * 0.18, size * 0.44, size * 0.18, size * 0.42);
      ctx.fillStyle = '#c084fc';
      ctx.fillRect(size * 0.42, size * 0.25, size * 0.2, size * 0.61);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(size * 0.67, size * 0.38, size * 0.16, size * 0.48);
      break;
    case 'band-alkateri':
      ctx.fillStyle = '#1e1b4b';
      ctx.fillRect(0, 0, size, size);
      drawStarPolygon(ctx, cx, cy, size * 0.32, size * 0.1, 4, 0);
      ctx.fillStyle = '#fcd34d';
      ctx.fill();
      break;
    case 'independence-day':
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(0, 0, size, size / 2);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, size / 2, size, size / 2);
      break;
    case 'halloween':
      ctx.fillStyle = '#3b0764';
      ctx.fillRect(0, 0, size, size);
      ctx.beginPath();
      ctx.ellipse(cx, cy + 1, size * 0.32, size * 0.25, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#f97316';
      ctx.fill();
      break;
    case 'merry-christmas':
      ctx.fillStyle = '#14532d';
      ctx.fillRect(0, 0, size, size);
      drawStarPolygon(ctx, cx, cy, size * 0.34, size * 0.14, 5);
      ctx.fillStyle = '#fde047';
      ctx.fill();
      break;
    case 'ramadan-lentera':
      ctx.fillStyle = '#064e3b';
      ctx.fillRect(0, 0, size, size);
      ctx.beginPath();
      ctx.arc(cx - 1, cy, size * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = '#fcd34d';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx + 2.5, cy - 1, size * 0.23, 0, Math.PI * 2);
      ctx.fillStyle = '#064e3b';
      ctx.fill();
      break;
    case 'casual-senja':
      ctx.fillStyle = '#452c1a';
      ctx.fillRect(0, 0, size, size);
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.27, 0, Math.PI * 2);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.stroke();
      break;
    case 'casual-mint':
      ctx.fillStyle = '#0f3f4a';
      ctx.fillRect(0, 0, size, size);
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.26, 0, Math.PI * 2);
      ctx.fillStyle = '#6ee7b7';
      ctx.fill();
      break;
    default:
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, size, size);
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.26, 0, Math.PI * 2);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.stroke();
      break;
  }
}

export function renderThemeCanvas(
  canvas: HTMLCanvasElement,
  themeId: string,
  mode: ThemeCanvasMode
) {
  const rect = canvas.getBoundingClientRect();
  const logicalW = Math.max(16, Math.round(rect.width || canvas.width || 300));
  const logicalH = Math.max(16, Math.round(rect.height || canvas.height || 180));
  const dpr = Math.min(2, window.devicePixelRatio || 1);

  if (canvas.width !== logicalW * dpr || canvas.height !== logicalH * dpr) {
    canvas.width = logicalW * dpr;
    canvas.height = logicalH * dpr;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(dpr, dpr);
  if (mode === 'emblem') {
    drawEmblemArtwork(ctx, Math.min(logicalW, logicalH), themeId);
  } else {
    drawCardArtwork(ctx, logicalW, logicalH, themeId);
  }
  ctx.restore();
}
