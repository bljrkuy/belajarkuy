import type {
  VisualCharacterSpec,
  VisualPrimitive,
  VisualSceneSpec,
} from '../types/belajarkuy';

export interface VisualRenderState {
  timeSec: number;
  rotX: number;
  rotY: number;
  stepParam: number; // 0..100 slider value (e.g. triangle size, focus step, speed/scale)
  showLabels: boolean;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  lineWidth = 2.5,
  headLen = 10
) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawLabelTag(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  fg = '#f8fafc',
  bg = 'rgba(11, 25, 54, 0.88)',
  border = 'rgba(56, 189, 248, 0.45)',
  fontSize = 12
) {
  if (!text) return;
  ctx.save();
  ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
  const metrics = ctx.measureText(text);
  const padX = 9;
  const boxW = metrics.width + padX * 2;
  const boxH = fontSize + 10;
  drawRoundedRect(ctx, cx - boxW / 2, cy - boxH / 2, boxW, boxH, 7);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + 0.5);
  ctx.restore();
}

function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  backdrop: VisualSceneSpec['backdrop'] = 'blueprint'
) {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  if (backdrop === 'nature') {
    grad.addColorStop(0, '#071b2d');
    grad.addColorStop(0.65, '#0b2c3f');
    grad.addColorStop(1, '#092421');
  } else if (backdrop === 'space') {
    grad.addColorStop(0, '#040818');
    grad.addColorStop(0.6, '#0a1435');
    grad.addColorStop(1, '#120f2d');
  } else if (backdrop === 'history') {
    grad.addColorStop(0, '#18110c');
    grad.addColorStop(0.6, '#231812');
    grad.addColorStop(1, '#140f0b');
  } else if (backdrop === 'market') {
    grad.addColorStop(0, '#0a162c');
    grad.addColorStop(0.6, '#132443');
    grad.addColorStop(1, '#0e1d36');
  } else if (backdrop === 'lab') {
    grad.addColorStop(0, '#061529');
    grad.addColorStop(0.6, '#0a2540');
    grad.addColorStop(1, '#071c2e');
  } else if (backdrop === 'classroom') {
    grad.addColorStop(0, '#071426');
    grad.addColorStop(0.6, '#0d2238');
    grad.addColorStop(1, '#081829');
  } else {
    grad.addColorStop(0, '#061229');
    grad.addColorStop(0.55, '#0b1e42');
    grad.addColorStop(1, '#071530');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Blueprint / grid lines
  if (backdrop === 'blueprint' || backdrop === 'lab' || backdrop === 'market') {
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.065)';
    ctx.lineWidth = 1;
    const step = 32;
    for (let x = step; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = step; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  } else if (backdrop === 'space') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    for (let i = 0; i < 42; i++) {
      const sx = ((i * 197 + 43) % 97) * (w / 100);
      const sy = ((i * 131 + 29) % 93) * (h / 100);
      const r = i % 5 === 0 ? 1.8 : 1.0;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (backdrop === 'nature') {
    // Rolling hills + soft sky glow
    ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.78);
    ctx.quadraticCurveTo(w * 0.3, h * 0.68, w * 0.6, h * 0.78);
    ctx.quadraticCurveTo(w * 0.85, h * 0.85, w, h * 0.74);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
  } else if (backdrop === 'classroom') {
    // Subtle chalkboard frame
    drawRoundedRect(ctx, w * 0.08, h * 0.09, w * 0.84, h * 0.62, 14);
    ctx.fillStyle = 'rgba(16, 62, 46, 0.55)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(217, 119, 6, 0.45)';
    ctx.lineWidth = 4;
    ctx.stroke();
  } else if (backdrop === 'history') {
    // Arch frame / parchment scroll glow
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.15)';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 20, 20, w - 40, h - 40, 18);
    ctx.stroke();
  }
}

function renderGeometry2D(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: VisualSceneSpec,
  state: VisualRenderState
) {
  const shape = scene.shapeName || 'segitiga_siku';
  const cx = w * 0.5;
  const cy = h * 0.52;
  const scaleFactor = 0.75 + (state.stepParam / 100) * 0.45; // 0.75 .. 1.2
  const pulse = 1 + Math.sin(state.timeSec * 2) * 0.012;

  ctx.save();
  if (shape === 'segitiga_siku') {
    const a = 150 * scaleFactor;
    const b = 115 * (1.5 - (scaleFactor - 0.75) * 0.6);
    const x0 = cx - a * 0.42;
    const y0 = cy + b * 0.45;
    const xA = x0 + a;
    const yA = y0;
    const xB = x0;
    const yB = y0 - b;

    // Optional visual proof squares (Pythagoras)
    ctx.fillStyle = 'rgba(37, 99, 235, 0.16)';
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.45)';
    ctx.lineWidth = 1.5;
    // Square on bottom side a
    ctx.fillRect(x0, y0, a, a * 0.36);
    ctx.strokeRect(x0, y0, a, a * 0.36);

    // Square on left vertical side b
    ctx.fillStyle = 'rgba(6, 182, 212, 0.16)';
    ctx.fillRect(x0 - b * 0.42, yB, b * 0.42, b);
    ctx.strokeRect(x0 - b * 0.42, yB, b * 0.42, b);

    // Triangle fill
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(xA, yA);
    ctx.lineTo(xB, yB);
    ctx.closePath();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Right angle square marker
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.strokeRect(x0, y0 - 18, 18, 18);

    if (state.showLabels) {
      const aUnits = Math.round((a / 35) * 10) / 10;
      const bUnits = Math.round((b / 35) * 10) / 10;
      const cUnits = Math.round(Math.hypot(aUnits, bUnits) * 10) / 10;
      drawLabelTag(ctx, `alas (a) = ${aUnits}`, (x0 + xA) / 2, y0 + 20);
      drawLabelTag(ctx, `tinggi (b) = ${bUnits}`, x0 - 44, (y0 + yB) / 2);
      drawLabelTag(ctx, `sisi miring (c) = ${cUnits}`, (xA + xB) / 2 + 44, (yA + yB) / 2 - 12, '#fde68a', 'rgba(11,25,54,0.92)', 'rgba(251,191,36,0.55)');
      drawLabelTag(ctx, '90°', x0 + 34, y0 - 22, '#fbbf24');
    }
  } else if (shape === 'lingkaran') {
    const r = Math.min(w, h) * 0.27 * scaleFactor * pulse;
    const sweep = ((state.timeSec * 0.7) % (Math.PI * 2));

    // Sector highlight
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, -Math.PI / 4, -Math.PI / 4 + Math.PI / 3);
    ctx.closePath();
    ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
    ctx.fill();

    // Circle body
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(37, 99, 235, 0.18)';
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Diameter line
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.7)';
    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.stroke();
    ctx.setLineDash([]);

    // Rotating radius
    const rx = cx + Math.cos(sweep) * r;
    const ry = cy + Math.sin(sweep) * r;
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(rx, ry);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    ctx.fill();

    if (state.showLabels) {
      drawLabelTag(ctx, 'Pusat (O)', cx, cy + 20);
      drawLabelTag(ctx, scene.dimensions?.[0]?.label ? `${scene.dimensions[0].symbol} = ${scene.dimensions[0].value}` : 'Jari-jari (r)', (cx + rx) / 2, (cy + ry) / 2 - 14, '#fde68a');
      drawLabelTag(ctx, 'Diameter (d = 2r)', cx - r * 0.45, cy - 18);
    }
  } else if (shape === 'persegi' || shape === 'persegi_panjang') {
    const bw = (shape === 'persegi' ? 190 : 255) * scaleFactor;
    const bh = (shape === 'persegi' ? 190 : 155) * scaleFactor;
    const x = cx - bw / 2;
    const y = cy - bh / 2;

    ctx.fillStyle = 'rgba(37, 99, 235, 0.2)';
    ctx.fillRect(x, y, bw, bh);

    // Subtle unit grid inside
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.16)';
    ctx.lineWidth = 1;
    const cols = 5;
    const rows = shape === 'persegi' ? 5 : 3;
    for (let i = 1; i < cols; i++) {
      ctx.beginPath();
      ctx.moveTo(x + (bw / cols) * i, y);
      ctx.lineTo(x + (bw / cols) * i, y + bh);
      ctx.stroke();
    }
    for (let j = 1; j < rows; j++) {
      ctx.beginPath();
      ctx.moveTo(x, y + (bh / rows) * j);
      ctx.lineTo(x + bw, y + (bh / rows) * j);
      ctx.stroke();
    }

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, bw, bh);

    // Diagonal dashed
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
    ctx.beginPath();
    ctx.moveTo(x, y + bh);
    ctx.lineTo(x + bw, y);
    ctx.stroke();
    ctx.setLineDash([]);

    if (state.showLabels) {
      drawLabelTag(ctx, shape === 'persegi' ? 'Sisi (s)' : 'Panjang (p)', cx, y + bh + 20);
      drawLabelTag(ctx, shape === 'persegi' ? 'Sisi (s)' : 'Lebar (l)', x - 44, cy);
      drawLabelTag(ctx, 'Luas Daerah', cx, cy, '#bae6fd');
    }
  } else if (shape === 'trapesium' || shape === 'jajar_genjang' || shape === 'belah_ketupat') {
    const bw = 240 * scaleFactor;
    const bh = 145 * scaleFactor;
    ctx.beginPath();
    if (shape === 'trapesium') {
      const topW = bw * 0.58;
      ctx.moveTo(cx - topW / 2, cy - bh / 2);
      ctx.lineTo(cx + topW / 2, cy - bh / 2);
      ctx.lineTo(cx + bw / 2, cy + bh / 2);
      ctx.lineTo(cx - bw / 2, cy + bh / 2);
    } else if (shape === 'jajar_genjang') {
      const shift = 48 * scaleFactor;
      ctx.moveTo(cx - bw / 2 + shift, cy - bh / 2);
      ctx.lineTo(cx + bw / 2 + shift, cy - bh / 2);
      ctx.lineTo(cx + bw / 2 - shift, cy + bh / 2);
      ctx.lineTo(cx - bw / 2 - shift, cy + bh / 2);
    } else {
      ctx.moveTo(cx, cy - bh * 0.65);
      ctx.lineTo(cx + bw * 0.5, cy);
      ctx.lineTo(cx, cy + bh * 0.65);
      ctx.lineTo(cx - bw * 0.5, cy);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(6, 182, 212, 0.22)';
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Altitude or diagonals
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    if (shape === 'belah_ketupat') {
      ctx.beginPath();
      ctx.moveTo(cx, cy - bh * 0.65);
      ctx.lineTo(cx, cy + bh * 0.65);
      ctx.moveTo(cx - bw * 0.5, cy);
      ctx.lineTo(cx + bw * 0.5, cy);
      ctx.stroke();
    } else {
      const altX = shape === 'trapesium' ? cx - bw * 0.25 : cx - bw * 0.25;
      ctx.beginPath();
      ctx.moveTo(altX, cy - bh / 2);
      ctx.lineTo(altX, cy + bh / 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    if (state.showLabels) {
      if (shape === 'belah_ketupat') {
        drawLabelTag(ctx, 'd₁', cx + 18, cy - bh * 0.3, '#fde68a');
        drawLabelTag(ctx, 'd₂', cx + bw * 0.25, cy + 16, '#fde68a');
      } else {
        drawLabelTag(ctx, 'Alas (a)', cx, cy + bh / 2 + 20);
        if (shape === 'trapesium') drawLabelTag(ctx, 'Sisi atas (b)', cx, cy - bh / 2 - 20);
        drawLabelTag(ctx, 'Tinggi (t)', cx - bw * 0.25 - 40, cy, '#fde68a');
      }
    }
  } else {
    // General segitiga (sama kaki / sama sisi)
    const bw = 220 * scaleFactor;
    const bh = 175 * scaleFactor;
    const topX = cx;
    const topY = cy - bh * 0.52;
    const leftX = cx - bw / 2;
    const rightX = cx + bw / 2;
    const baseY = cy + bh * 0.48;

    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.lineTo(rightX, baseY);
    ctx.lineTo(leftX, baseY);
    ctx.closePath();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.lineTo(topX, baseY);
    ctx.stroke();
    ctx.setLineDash([]);

    if (state.showLabels) {
      drawLabelTag(ctx, 'Alas (a)', cx, baseY + 20);
      drawLabelTag(ctx, 'Tinggi (t)', topX + 36, (topY + baseY) / 2, '#fde68a');
    }
  }
  ctx.restore();
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function project3D(
  p: Vec3,
  rotX: number,
  rotY: number,
  cx: number,
  cy: number,
  scale: number
): { x: number; y: number; z: number } {
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const x1 = p.x * cosY - p.z * sinY;
  const z1 = p.x * sinY + p.z * cosY;

  const cosX = Math.cos(rotX);
  const sinX = Math.sin(rotX);
  const y2 = p.y * cosX - z1 * sinX;
  const z2 = p.y * sinX + z1 * cosX;

  const perspective = 5.5 / (5.5 + z2 * 0.35);
  return {
    x: cx + x1 * scale * perspective,
    y: cy + y2 * scale * perspective,
    z: z2,
  };
}

function renderGeometry3D(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: VisualSceneSpec,
  state: VisualRenderState
) {
  const shape = scene.shapeName || 'kubus';
  const cx = w * 0.5;
  const cy = h * 0.52;
  const baseScale = Math.min(w, h) * 0.26 * (0.85 + (state.stepParam / 100) * 0.3);
  const rx = state.rotX;
  const ry = state.rotY;

  const drawPolyFaces = (verts: Vec3[], faces: number[][], edges: Array<[number, number]>) => {
    const proj = verts.map((v) => project3D(v, rx, ry, cx, cy, baseScale));

    // Painter's algorithm sort back-to-front
    const sortedFaces = faces
      .map((f, idx) => {
        const avgZ = f.reduce((sum, vi) => sum + proj[vi].z, 0) / f.length;
        return { f, avgZ, idx };
      })
      .sort((a, b) => b.avgZ - a.avgZ);

    for (const { f, avgZ } of sortedFaces) {
      ctx.beginPath();
      f.forEach((vi, k) => {
        if (k === 0) ctx.moveTo(proj[vi].x, proj[vi].y);
        else ctx.lineTo(proj[vi].x, proj[vi].y);
      });
      ctx.closePath();
      const shade = avgZ < 0 ? 0.24 : 0.1;
      ctx.fillStyle = `rgba(56, 189, 248, ${shade})`;
      ctx.fill();
    }

    // Draw edges (back edges dashed, front edges solid)
    for (const [a, b] of edges) {
      const avgZ = (proj[a].z + proj[b].z) / 2;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(proj[a].x, proj[a].y);
      ctx.lineTo(proj[b].x, proj[b].y);
      if (avgZ > 0.32) {
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = 1.5;
      } else {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.6;
      }
      ctx.stroke();
      ctx.restore();
    }

    return proj;
  };

  if (shape === 'kubus' || shape === 'balok') {
    const sx = shape === 'balok' ? 1.25 : 0.85;
    const sy = shape === 'balok' ? 0.72 : 0.85;
    const sz = shape === 'balok' ? 0.82 : 0.85;
    const verts: Vec3[] = [
      { x: -sx, y: -sy, z: -sz },
      { x: sx, y: -sy, z: -sz },
      { x: sx, y: sy, z: -sz },
      { x: -sx, y: sy, z: -sz },
      { x: -sx, y: -sy, z: sz },
      { x: sx, y: -sy, z: sz },
      { x: sx, y: sy, z: sz },
      { x: -sx, y: sy, z: sz },
    ];
    const faces = [
      [0, 1, 2, 3],
      [4, 5, 6, 7],
      [0, 1, 5, 4],
      [2, 3, 7, 6],
      [0, 3, 7, 4],
      [1, 2, 6, 5],
    ];
    const edges: Array<[number, number]> = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    const proj = drawPolyFaces(verts, faces, edges);

    if (state.showLabels) {
      if (shape === 'kubus') {
        drawLabelTag(ctx, 'sisi (s)', (proj[2].x + proj[3].x) / 2, (proj[2].y + proj[3].y) / 2 + 18);
        drawLabelTag(ctx, 'V = s³', w * 0.84, h * 0.22, '#fde68a');
      } else {
        drawLabelTag(ctx, 'panjang (p)', (proj[2].x + proj[3].x) / 2, (proj[2].y + proj[3].y) / 2 + 18);
        drawLabelTag(ctx, 'tinggi (t)', proj[1].x + 34, (proj[1].y + proj[2].y) / 2, '#bae6fd');
        drawLabelTag(ctx, 'lebar (l)', (proj[2].x + proj[6].x) / 2 + 24, (proj[2].y + proj[6].y) / 2 + 8);
      }
    }
  } else if (shape === 'limas') {
    const s = 0.95;
    const verts: Vec3[] = [
      { x: -s, y: 0.72, z: -s },
      { x: s, y: 0.72, z: -s },
      { x: s, y: 0.72, z: s },
      { x: -s, y: 0.72, z: s },
      { x: 0, y: -0.95, z: 0 }, // apex
    ];
    const faces = [
      [0, 1, 2, 3],
      [0, 1, 4],
      [1, 2, 4],
      [2, 3, 4],
      [3, 0, 4],
    ];
    const edges: Array<[number, number]> = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [0, 4], [1, 4], [2, 4], [3, 4],
    ];
    const proj = drawPolyFaces(verts, faces, edges);

    // Center altitude line
    const baseCenter = project3D({ x: 0, y: 0.72, z: 0 }, rx, ry, cx, cy, baseScale);
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(proj[4].x, proj[4].y);
    ctx.lineTo(baseCenter.x, baseCenter.y);
    ctx.stroke();
    ctx.setLineDash([]);

    if (state.showLabels) {
      drawLabelTag(ctx, 'Puncak', proj[4].x, proj[4].y - 18, '#fde68a');
      drawLabelTag(ctx, 'Tinggi (t)', baseCenter.x + 34, (proj[4].y + baseCenter.y) / 2);
      drawLabelTag(ctx, 'Alas Limas', baseCenter.x, baseCenter.y + 24);
    }
  } else if (shape === 'prisma') {
    const verts: Vec3[] = [
      { x: -0.9, y: 0.75, z: -0.75 },
      { x: 0.9, y: 0.75, z: -0.75 },
      { x: 0, y: -0.78, z: -0.75 },
      { x: -0.9, y: 0.75, z: 0.75 },
      { x: 0.9, y: 0.75, z: 0.75 },
      { x: 0, y: -0.78, z: 0.75 },
    ];
    const faces = [
      [0, 1, 2],
      [3, 4, 5],
      [0, 1, 4, 3],
      [1, 2, 5, 4],
      [2, 0, 3, 5],
    ];
    const edges: Array<[number, number]> = [
      [0, 1], [1, 2], [2, 0],
      [3, 4], [4, 5], [5, 3],
      [0, 3], [1, 4], [2, 5],
    ];
    const proj = drawPolyFaces(verts, faces, edges);
    if (state.showLabels) {
      drawLabelTag(ctx, 'Tinggi Prisma', (proj[1].x + proj[4].x) / 2 + 44, (proj[1].y + proj[4].y) / 2);
      drawLabelTag(ctx, 'Alas Segitiga', (proj[0].x + proj[1].x) / 2, proj[0].y + 20);
    }
  } else if (shape === 'tabung') {
    const r = baseScale * 0.72;
    const hHalf = baseScale * 0.88;
    const tilt = Math.max(0.22, Math.min(0.45, Math.abs(Math.sin(rx)) * 0.42 + 0.24));
    const ryEll = r * tilt;

    // Cylinder curved body
    const bodyGrad = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
    bodyGrad.addColorStop(0, 'rgba(37, 99, 235, 0.35)');
    bodyGrad.addColorStop(0.45, 'rgba(56, 189, 248, 0.25)');
    bodyGrad.addColorStop(1, 'rgba(15, 23, 42, 0.45)');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy - hHalf, r, ryEll, 0, Math.PI, Math.PI * 2);
    ctx.lineTo(cx + r, cy + hHalf);
    ctx.ellipse(cx, cy + hHalf, r, ryEll, 0, 0, Math.PI);
    ctx.closePath();
    ctx.fill();

    // Side vertical walls
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx - r, cy - hHalf);
    ctx.lineTo(cx - r, cy + hHalf);
    ctx.moveTo(cx + r, cy - hHalf);
    ctx.lineTo(cx + r, cy + hHalf);
    ctx.stroke();

    // Top ellipse
    ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx, cy - hHalf, r, ryEll, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Bottom ellipse front arc & dashed back arc
    ctx.beginPath();
    ctx.ellipse(cx, cy + hHalf, r, ryEll, 0, 0, Math.PI);
    ctx.stroke();
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + hHalf, r, ryEll, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Radius & Height guide lines
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - hHalf);
    ctx.lineTo(cx + r, cy - hHalf);
    ctx.stroke();
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(cx, cy - hHalf);
    ctx.lineTo(cx, cy + hHalf);
    ctx.stroke();
    ctx.setLineDash([]);

    if (state.showLabels) {
      drawLabelTag(ctx, 'r', cx + r * 0.5, cy - hHalf - 16, '#fde68a');
      drawLabelTag(ctx, 'tinggi (t)', cx - 42, cy, '#bae6fd');
    }
  } else if (shape === 'kerucut') {
    const r = baseScale * 0.78;
    const baseY = cy + baseScale * 0.72;
    const apexY = cy - baseScale * 0.92;
    const ryEll = r * 0.28;

    const coneGrad = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
    coneGrad.addColorStop(0, 'rgba(37, 99, 235, 0.34)');
    coneGrad.addColorStop(0.4, 'rgba(56, 189, 248, 0.24)');
    coneGrad.addColorStop(1, 'rgba(15, 23, 42, 0.45)');
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(cx, apexY);
    ctx.lineTo(cx + r, baseY);
    ctx.ellipse(cx, baseY, r, ryEll, 0, 0, Math.PI);
    ctx.lineTo(cx - r, baseY);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx - r, baseY);
    ctx.lineTo(cx, apexY);
    ctx.lineTo(cx + r, baseY);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(cx, baseY, r, ryEll, 0, 0, Math.PI);
    ctx.stroke();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
    ctx.beginPath();
    ctx.ellipse(cx, baseY, r, ryEll, 0, Math.PI, Math.PI * 2);
    ctx.stroke();

    // Inner vertical t + radius r
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, apexY);
    ctx.lineTo(cx, baseY);
    ctx.lineTo(cx + r, baseY);
    ctx.stroke();
    ctx.setLineDash([]);

    if (state.showLabels) {
      drawLabelTag(ctx, 't', cx - 18, (apexY + baseY) / 2, '#fde68a');
      drawLabelTag(ctx, 'r', cx + r * 0.5, baseY + 18, '#fde68a');
      drawLabelTag(ctx, 's (pelukis)', cx + r * 0.56, (apexY + baseY) / 2 - 8);
    }
  } else {
    // Bola (Sphere)
    const r = baseScale * 0.92;
    const sphereGrad = ctx.createRadialGradient(cx - r * 0.32, cy - r * 0.32, r * 0.1, cx, cy, r);
    sphereGrad.addColorStop(0, 'rgba(125, 211, 252, 0.55)');
    sphereGrad.addColorStop(0.55, 'rgba(37, 99, 235, 0.35)');
    sphereGrad.addColorStop(1, 'rgba(6, 16, 36, 0.85)');

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = sphereGrad;
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Equator & meridian ellipses
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * 0.28, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(cx, cy, r * Math.max(0.22, Math.abs(Math.cos(ry))), r, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Radius line
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + r, cy);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();

    if (state.showLabels) {
      drawLabelTag(ctx, 'jari-jari (r)', cx + r * 0.52, cy - 18, '#fde68a');
      drawLabelTag(ctx, 'V = 4/3 πr³', w * 0.82, h * 0.22);
    }
  }
}

function renderCoordinateGraph(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: VisualSceneSpec,
  state: VisualRenderState
) {
  const padX = 72;
  const padY = 58;
  const gw = w - padX * 2;
  const gh = h - padY * 2;
  const ox = w * 0.5;
  const oy = h * 0.55;
  const gType = scene.graphType || 'linear';

  // Axes
  drawArrowHead(ctx, padX, oy, w - padX, oy, 'rgba(203, 213, 225, 0.75)', 1.8, 8);
  drawArrowHead(ctx, ox, h - padY, ox, padY, 'rgba(203, 213, 225, 0.75)', 1.8, 8);
  if (state.showLabels) {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 12px "IBM Plex Mono", monospace';
    ctx.fillText('X', w - padX + 12, oy + 4);
    ctx.fillText('Y', ox - 4, padY - 10);
  }

  ctx.save();
  ctx.lineWidth = 3;

  if (gType === 'supply_demand') {
    // Q horizontal, P vertical inside quadrant I
    const q0 = padX + 35;
    const qMax = w - padX - 25;
    const pBot = h - padY - 20;
    const pTop = padY + 20;

    // Demand curve (downward)
    ctx.strokeStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(q0 + 20, pTop + 20);
    ctx.lineTo(qMax - 20, pBot - 20);
    ctx.stroke();

    // Supply curve (upward)
    ctx.strokeStyle = '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(q0 + 20, pBot - 20);
    ctx.lineTo(qMax - 20, pTop + 20);
    ctx.stroke();

    const ex = (q0 + qMax) / 2;
    const ey = (pTop + pBot) / 2;
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.arc(ex, ey, 6, 0, Math.PI * 2);
    ctx.fill();

    if (state.showLabels) {
      drawLabelTag(ctx, 'Permintaan (D)', qMax - 65, pBot - 40, '#bae6fd');
      drawLabelTag(ctx, 'Penawaran (S)', qMax - 65, pTop + 34, '#fde68a');
      drawLabelTag(ctx, 'Ekuilibrium (E)', ex, ey - 24, '#6ee7b7');
    }
  } else {
    ctx.strokeStyle = '#38bdf8';
    ctx.beginPath();
    const steps = 80;
    let traceX = 0;
    let traceY = 0;
    const phase = (state.timeSec * 0.45) % 1;
    const targetIdx = Math.floor(phase * steps);

    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * 2 - 1; // -1 .. 1
      const px = ox + t * (gw * 0.42);
      let normY = 0;
      if (gType === 'quadratic') {
        normY = -(t * t) * 0.8 + 0.35; // upward parabola y = x^2 shifted
      } else if (gType === 'sine') {
        normY = -Math.sin(t * Math.PI * 2 + state.timeSec) * 0.45;
      } else if (gType === 'growth') {
        normY = -Math.pow(1.8, t * 2 - 0.5) * 0.25 + 0.25;
      } else {
        // linear
        normY = -t * 0.65 - 0.15;
      }
      const py = oy + normY * (gh * 0.48);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
      if (i === targetIdx) {
        traceX = px;
        traceY = py;
      }
    }
    ctx.stroke();

    // Animated tracer dot
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(traceX, traceY, 6, 0, Math.PI * 2);
    ctx.fill();

    if (state.showLabels && scene.graphFormula) {
      drawLabelTag(ctx, scene.graphFormula, w * 0.76, padY + 26, '#fde68a');
    }
  }
  ctx.restore();
}

function renderPhysicsDiagram(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: VisualSceneSpec,
  state: VisualRenderState
) {
  const scenario = scene.physicsScenario || 'newton_push';
  const cx = w * 0.5;
  const cy = h * 0.56;

  if (scenario === 'wave') {
    const startX = w * 0.12;
    const endX = w * 0.88;
    const midY = cy - 10;
    const amp = 54 * (0.65 + (state.stepParam / 100) * 0.55);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(startX, midY);
    ctx.lineTo(endX, midY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    for (let x = startX; x <= endX; x += 3) {
      const u = (x - startX) / (endX - startX);
      const y = midY - Math.sin(u * Math.PI * 4 - state.timeSec * 3.2) * amp;
      if (x === startX) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    if (state.showLabels) {
      drawLabelTag(ctx, 'Amplitudo (A)', startX + (endX - startX) * 0.13, midY - amp - 18, '#fde68a');
      drawLabelTag(ctx, 'Panjang Gelombang (λ)', cx, midY + amp + 24);
    }
  } else if (scenario === 'circuit') {
    const bx = w * 0.24;
    const by = h * 0.28;
    const bw = w * 0.52;
    const bh = h * 0.46;

    // Loop wire
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3.2;
    ctx.strokeRect(bx, by, bw, bh);

    // Battery on left
    ctx.fillStyle = '#071530';
    ctx.fillRect(bx - 16, by + bh * 0.35, 32, bh * 0.3);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(bx - 18, by + bh * 0.44);
    ctx.lineTo(bx + 18, by + bh * 0.44);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(bx - 10, by + bh * 0.56);
    ctx.lineTo(bx + 10, by + bh * 0.56);
    ctx.stroke();

    // Glowing Lamp on right
    const lx = bx + bw;
    const ly = by + bh * 0.5;
    const glow = 0.4 + Math.sin(state.timeSec * 4) * 0.15;
    const lg = ctx.createRadialGradient(lx, ly, 4, lx, ly, 36);
    lg.addColorStop(0, `rgba(251, 191, 36, ${glow + 0.35})`);
    lg.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(lx, ly, 36, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(lx, ly, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Moving electron dots along perimeter
    const perimeter = 2 * (bw + bh);
    for (let i = 0; i < 8; i++) {
      const dist = ((i / 8 + state.timeSec * 0.18) % 1) * perimeter;
      let ex = bx;
      let ey = by;
      if (dist < bw) {
        ex = bx + dist;
        ey = by;
      } else if (dist < bw + bh) {
        ex = bx + bw;
        ey = by + (dist - bw);
      } else if (dist < 2 * bw + bh) {
        ex = bx + bw - (dist - bw - bh);
        ey = by + bh;
      } else {
        ex = bx;
        ey = by + bh - (dist - 2 * bw - bh);
      }
      ctx.fillStyle = '#67e8f9';
      ctx.beginPath();
      ctx.arc(ex, ey, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    if (state.showLabels) {
      drawLabelTag(ctx, 'Sumber Tegangan (V)', bx - 22, by + bh * 0.5 + 48, '#fde68a');
      drawLabelTag(ctx, 'Hambatan / Lampu (R)', lx - 10, by - 20);
      drawLabelTag(ctx, 'Arus Listrik (I = V/R)', cx, by + bh + 22);
    }
  } else if (scenario === 'inclined_plane') {
    const x1 = w * 0.22;
    const y1 = h * 0.74;
    const x2 = w * 0.78;
    const y2 = y1;
    const yTop = h * 0.32;

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x1, yTop);
    ctx.closePath();
    ctx.fillStyle = 'rgba(37, 99, 235, 0.22)';
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Sliding block along hypotenuse
    const angle = Math.atan2(y2 - yTop, x2 - x1);
    const slideT = 0.35 + ((Math.sin(state.timeSec * 1.4) + 1) * 0.5) * 0.22;
    const mx = x1 + (x2 - x1) * slideT;
    const my = yTop + (y2 - yTop) * slideT;

    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(angle);
    drawRoundedRect(ctx, -26, -40, 52, 38, 6);
    ctx.fillStyle = '#0ea5e9';
    ctx.fill();
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    drawArrowHead(ctx, mx, my - 20, mx, my + 55, '#f87171', 2.8);
    drawArrowHead(ctx, mx, my - 20, mx + Math.cos(angle) * 60, my - 20 + Math.sin(angle) * 60, '#fbbf24', 2.8);

    if (state.showLabels) {
      drawLabelTag(ctx, 'W = m·g', mx - 38, my + 48, '#fca5a5');
      drawLabelTag(ctx, 'W sin θ', mx + 64, my + 12, '#fde68a');
      drawLabelTag(ctx, 'θ', x2 - 48, y2 - 14);
    }
  } else {
    // newton_push / gravity_fall / lever default: Block pushed on surface with force vectors
    const floorY = h * 0.68;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(w * 0.12, floorY);
    ctx.lineTo(w * 0.88, floorY);
    ctx.stroke();

    const offset = Math.sin(state.timeSec * 1.6) * 28;
    const bx = cx - 48 + offset;
    const by = floorY - 76;
    drawRoundedRect(ctx, bx, by, 96, 74, 10);
    ctx.fillStyle = 'rgba(37, 99, 235, 0.45)';
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.8;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '700 16px Outfit, sans-serif';
    ctx.fillText('m', bx + 48, by + 42);

    // Push F arrow (right), Friction f (left), Normal N (up), Gravity W (down)
    drawArrowHead(ctx, bx - 78, by + 37, bx - 6, by + 37, '#34d399', 3.2);
    drawArrowHead(ctx, bx + 20, floorY, bx - 44, floorY, '#fbbf24', 2.5);
    drawArrowHead(ctx, bx + 48, by, bx + 48, by - 58, '#38bdf8', 2.5);
    drawArrowHead(ctx, bx + 48, floorY, bx + 48, floorY + 54, '#f87171', 2.5);

    if (state.showLabels) {
      drawLabelTag(ctx, 'Gaya Dorong (F)', bx - 88, by + 10, '#6ee7b7');
      drawLabelTag(ctx, 'Gaya Normal (N)', bx + 48, by - 72);
      drawLabelTag(ctx, 'Berat (W = m·g)', bx + 48, floorY + 70, '#fca5a5');
      drawLabelTag(ctx, 'Gesekan (f)', bx - 44, floorY + 22, '#fde68a');
    }
  }
}

function renderAtomMolecule(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: VisualSceneSpec,
  state: VisualRenderState
) {
  const cx = w * 0.5;
  const cy = h * 0.52;
  const shells = [
    { rx: 84, ry: 34, rot: 0.4, count: 2 },
    { rx: 146, ry: 58, rot: -0.45, count: Math.min(6, Math.max(2, (scene.atomElectrons || 6) - 2)) },
    { rx: 185, ry: 72, rot: 0.05, count: Math.max(0, (scene.atomElectrons || 6) - 8) },
  ].filter((s) => s.count > 0);

  // Orbital ellipses
  for (let sIdx = 0; sIdx < shells.length; sIdx++) {
    const sh = shells[sIdx];
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(sh.rot);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, sh.rx, sh.ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Electrons
    for (let e = 0; e < sh.count; e++) {
      const ang = (e / sh.count) * Math.PI * 2 + state.timeSec * (1.4 - sIdx * 0.3);
      const ex = Math.cos(ang) * sh.rx;
      const ey = Math.sin(ang) * sh.ry;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(ex, ey, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Nucleus cluster
  const nucCoords = [
    [-8, -6, '#f87171'],
    [8, -4, '#94a3b8'],
    [-2, 8, '#f87171'],
    [9, 7, '#fbbf24'],
    [0, -1, '#ef4444'],
  ] as const;
  for (const [dx, dy, color] of nucCoords) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx + dx, cy + dy, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  if (state.showLabels) {
    drawLabelTag(ctx, 'Inti Atom (Proton + Neutron)', cx, cy + 44, '#fca5a5');
    drawLabelTag(ctx, 'Elektron (e⁻) Mengorbit', cx + 135, cy - 84, '#bae6fd');
  }
}

function renderCellBiology(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: VisualSceneSpec,
  state: VisualRenderState
) {
  const cx = w * 0.5;
  const cy = h * 0.53;
  const rw = Math.min(w, h) * 0.48;
  const rh = Math.min(w, h) * 0.33;

  // Outer Cell Membrane
  ctx.beginPath();
  ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
  ctx.fill();
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Inner Cytoplasm glow
  ctx.beginPath();
  ctx.ellipse(cx, cy, rw - 8, rh - 8, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(6, 78, 59, 0.25)';
  ctx.fill();

  // Nucleus + Nucleolus
  const pulse = 1 + Math.sin(state.timeSec * 1.8) * 0.03;
  ctx.beginPath();
  ctx.arc(cx - 24, cy - 6, 44 * pulse, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(99, 102, 241, 0.36)';
  ctx.fill();
  ctx.strokeStyle = '#818cf8';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx - 24, cy - 6, 16, 0, Math.PI * 2);
  ctx.fillStyle = '#a5b4fc';
  ctx.fill();

  // Mitochondria (2 bean shapes)
  const drawMito = (mx: number, my: number, rot: number) => {
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, 0, 30, 14, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(249, 115, 22, 0.45)';
    ctx.fill();
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-20, 0);
    ctx.quadraticCurveTo(-10, -8, 0, 0);
    ctx.quadraticCurveTo(10, 8, 20, 0);
    ctx.stroke();
    ctx.restore();
  };
  drawMito(cx + 84, cy - 34, 0.35);
  drawMito(cx + 68, cy + 48, -0.25);

  // Vacuole / Ribosome dots
  ctx.beginPath();
  ctx.ellipse(cx - 108, cy + 28, 34, 22, -0.2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  if (state.showLabels) {
    drawLabelTag(ctx, 'Nukleus (Inti Sel)', cx - 24, cy - 66, '#c7d2fe');
    drawLabelTag(ctx, 'Mitokondria (Energi)', cx + 105, cy - 64, '#fed7aa');
    drawLabelTag(ctx, 'Membran Sel', cx, cy + rh + 16, '#6ee7b7');
    drawLabelTag(ctx, 'Vakuola', cx - 122, cy + 62, '#bae6fd');
  }
}

function renderSolarSystem(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: VisualRenderState
) {
  const cx = w * 0.5;
  const cy = h * 0.53;

  // Sun glow
  const sunGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 44);
  sunGrad.addColorStop(0, '#fef08a');
  sunGrad.addColorStop(0.55, '#f59e0b');
  sunGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = sunGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 44, 0, Math.PI * 2);
  ctx.fill();

  const planets = [
    { name: 'Merkurius', rx: 64, ry: 26, r: 5, speed: 1.5, color: '#94a3b8' },
    { name: 'Venus', rx: 98, ry: 40, r: 7.5, speed: 1.05, color: '#fbbf24' },
    { name: 'Bumi', rx: 142, ry: 58, r: 9, speed: 0.72, color: '#38bdf8' },
    { name: 'Mars', rx: 188, ry: 78, r: 7, speed: 0.52, color: '#f87171' },
    { name: 'Saturnus', rx: 244, ry: 102, r: 11, speed: 0.34, color: '#fde68a', ring: true },
  ];

  for (let i = 0; i < planets.length; i++) {
    const p = planets[i];
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, p.rx, p.ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    const ang = state.timeSec * p.speed + i * 1.3;
    const px = cx + Math.cos(ang) * p.rx;
    const py = cy + Math.sin(ang) * p.ry;

    if (p.ring) {
      ctx.strokeStyle = 'rgba(253, 230, 138, 0.7)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(px, py, 20, 6, -0.25, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(px, py, p.r, 0, Math.PI * 2);
    ctx.fill();

    if (state.showLabels && (p.name === 'Bumi' || p.name === 'Saturnus' || p.name === 'Mars')) {
      drawLabelTag(ctx, p.name, px, py - p.r - 14, '#f8fafc', 'rgba(4,8,24,0.85)', 'rgba(148,163,184,0.4)', 11);
    }
  }
  if (state.showLabels) {
    drawLabelTag(ctx, 'Matahari', cx, cy + 36, '#fde68a');
  }
}

function renderScienceCycleOrFlow(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: VisualSceneSpec,
  state: VisualRenderState
) {
  const steps =
    scene.cycleSteps && scene.cycleSteps.length >= 2
      ? scene.cycleSteps.slice(0, 6)
      : [
          { title: '1. Input / Awal', detail: 'Kondisi mula' },
          { title: '2. Proses Inti', detail: 'Perubahan utama' },
          { title: '3. Hasil', detail: 'Dampak akhir' },
        ];

  const activeIdx = Math.floor(state.timeSec * 0.75) % steps.length;

  if (scene.kind === 'science_cycle') {
    const cx = w * 0.5;
    const cy = h * 0.53;
    const rx = Math.min(w * 0.28, 195);
    const ry = Math.min(h * 0.27, 118);

    // Center cycle caption
    drawLabelTag(ctx, scene.title.slice(0, 26), cx, cy, '#7dd3fc', 'rgba(11,25,54,0.9)', 'rgba(56,189,248,0.5)', 13);

    const coords = steps.map((_, i) => {
      const a = -Math.PI / 2 + (i / steps.length) * Math.PI * 2;
      return { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry };
    });

    // Connecting curved/directed arrows
    for (let i = 0; i < coords.length; i++) {
      const a = coords[i];
      const b = coords[(i + 1) % coords.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;
      drawArrowHead(
        ctx,
        a.x + ux * 46,
        a.y + uy * 26,
        b.x - ux * 48,
        b.y - uy * 28,
        i === activeIdx ? '#fbbf24' : 'rgba(56, 189, 248, 0.65)',
        i === activeIdx ? 3 : 2
      );
    }

    // Step nodes
    coords.forEach((pt, idx) => {
      const isActive = idx === activeIdx;
      const bw = 148;
      const bh = 54;
      drawRoundedRect(ctx, pt.x - bw / 2, pt.y - bh / 2, bw, bh, 12);
      ctx.fillStyle = isActive ? 'rgba(37, 99, 235, 0.55)' : 'rgba(15, 23, 42, 0.88)';
      ctx.fill();
      ctx.strokeStyle = isActive ? '#fbbf24' : 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = isActive ? 2.5 : 1.6;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = '700 12px Outfit, sans-serif';
      ctx.fillText(steps[idx].title.slice(0, 20), pt.x, pt.y - (steps[idx].detail ? 5 : -4));
      if (steps[idx].detail) {
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '400 10.5px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(steps[idx].detail!.slice(0, 22), pt.x, pt.y + 13);
      }
    });
  } else {
    // flow_chart (horizontal 1 or 2 rows)
    const count = steps.length;
    const cols = count <= 4 ? count : Math.ceil(count / 2);
    const boxW = Math.min(162, (w - 90 - (cols - 1) * 32) / cols);
    const boxH = 66;
    const startY = count <= 4 ? h * 0.52 - boxH / 2 : h * 0.34 - boxH / 2;

    const getPos = (idx: number) => {
      const row = idx < cols ? 0 : 1;
      const col = idx < cols ? idx : idx - cols;
      const rowCount = row === 0 ? Math.min(cols, count) : count - cols;
      const rowW = rowCount * boxW + (rowCount - 1) * 34;
      const x0 = (w - rowW) / 2;
      return {
        x: x0 + col * (boxW + 34),
        y: startY + row * (boxH + 48),
      };
    };

    for (let i = 0; i < count; i++) {
      const p = getPos(i);
      if (i < count - 1) {
        const n = getPos(i + 1);
        if (Math.abs(p.y - n.y) < 10) {
          drawArrowHead(ctx, p.x + boxW + 2, p.y + boxH / 2, n.x - 4, n.y + boxH / 2, '#38bdf8', 2.4);
        } else {
          drawArrowHead(ctx, p.x + boxW / 2, p.y + boxH + 2, n.x + boxW / 2, n.y - 4, '#38bdf8', 2.4);
        }
      }

      const isActive = i === activeIdx;
      drawRoundedRect(ctx, p.x, p.y, boxW, boxH, 12);
      ctx.fillStyle = isActive ? 'rgba(37, 99, 235, 0.52)' : 'rgba(11, 25, 54, 0.88)';
      ctx.fill();
      ctx.strokeStyle = isActive ? '#fbbf24' : 'rgba(56, 189, 248, 0.5)';
      ctx.lineWidth = isActive ? 2.4 : 1.5;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = '700 12.5px Outfit, sans-serif';
      ctx.fillText(steps[i].title.slice(0, 19), p.x + boxW / 2, p.y + 26);
      if (steps[i].detail) {
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '400 11px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(steps[i].detail!.slice(0, 21), p.x + boxW / 2, p.y + 46);
      }
    }
  }
}

function renderBarChart(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: VisualSceneSpec,
  state: VisualRenderState
) {
  const bars =
    scene.chartBars && scene.chartBars.length > 0
      ? scene.chartBars.slice(0, 6)
      : [
          { label: 'Data A', value: 40 },
          { label: 'Data B', value: 75 },
          { label: 'Data C', value: 55 },
          { label: 'Data D', value: 90 },
        ];
  const padX = 80;
  const baseY = h * 0.78;
  const topY = h * 0.24;
  const maxVal = Math.max(10, ...bars.map((b) => Math.abs(b.value)));
  const slotW = (w - padX * 2) / bars.length;
  const barW = Math.min(64, slotW * 0.58);
  const grow = Math.min(1, 0.35 + (state.timeSec % 6) * 0.9);

  ctx.strokeStyle = 'rgba(203, 213, 225, 0.5)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(padX - 12, topY);
  ctx.lineTo(padX - 12, baseY);
  ctx.lineTo(w - padX + 12, baseY);
  ctx.stroke();

  bars.forEach((b, idx) => {
    const bx = padX + idx * slotW + (slotW - barW) / 2;
    const bh = ((Math.abs(b.value) / maxVal) * (baseY - topY)) * grow;
    const by = baseY - bh;

    drawRoundedRect(ctx, bx, by, barW, bh, 8);
    ctx.fillStyle = b.color || (idx % 2 === 0 ? '#3b82f6' : '#06b6d4');
    ctx.fill();

    if (state.showLabels) {
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.font = '700 12px "IBM Plex Mono", monospace';
      ctx.fillText(`${b.value}${b.unit ? ` ${b.unit}` : ''}`, bx + barW / 2, by - 10);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 11.5px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(b.label.slice(0, 12), bx + barW / 2, baseY + 18);
    }
  });
}

function drawCanvasCharacter(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  char: VisualCharacterSpec,
  timeSec: number,
  showLabels: boolean
) {
  const cx = (Math.min(88, Math.max(12, char.x)) / 100) * w;
  const cy = (Math.min(82, Math.max(28, char.y)) / 100) * h;
  const bob = Math.sin(timeSec * 2.2 + cx * 0.02) * 3;
  const y = cy + bob;

  ctx.save();
  // Soft shadow on ground
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 62, 26, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Legs
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  const walkSwing = char.pose === 'walking' ? Math.sin(timeSec * 4) * 8 : 0;
  ctx.beginPath();
  ctx.moveTo(cx - 10, y + 32);
  ctx.lineTo(cx - 12 - walkSwing, y + 58);
  ctx.moveTo(cx + 10, y + 32);
  ctx.lineTo(cx + 12 + walkSwing, y + 58);
  ctx.stroke();

  // Torso / outfit
  const shirt =
    char.shirtColor ||
    (char.role === 'teacher'
      ? '#2563eb'
      : char.role === 'mentor'
        ? '#0891b2'
        : char.role === 'scientist'
          ? '#e2e8f0'
          : char.role === 'historical'
            ? '#d97706'
            : char.role === 'astronaut'
              ? '#f1f5f9'
              : char.role === 'robot'
                ? '#475569'
                : '#3b82f6');

  drawRoundedRect(ctx, cx - 22, y - 6, 44, 42, 12);
  ctx.fillStyle = shirt;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Arms based on pose
  ctx.strokeStyle = shirt;
  ctx.lineWidth = 7;
  ctx.beginPath();
  if (char.pose === 'pointing' || char.pose === 'explaining') {
    ctx.moveTo(cx + 20, y + 4);
    ctx.lineTo(cx + 42, y - 10);
    ctx.moveTo(cx - 20, y + 4);
    ctx.lineTo(cx - 34, y + 22);
  } else if (char.pose === 'happy') {
    ctx.moveTo(cx + 20, y + 4);
    ctx.lineTo(cx + 36, y - 18);
    ctx.moveTo(cx - 20, y + 4);
    ctx.lineTo(cx - 36, y - 18);
  } else if (char.pose === 'thinking') {
    ctx.moveTo(cx + 20, y + 4);
    ctx.lineTo(cx + 14, y - 12);
    ctx.moveTo(cx - 20, y + 4);
    ctx.lineTo(cx - 32, y + 20);
  } else {
    ctx.moveTo(cx + 20, y + 4);
    ctx.lineTo(cx + 30, y + 24);
    ctx.moveTo(cx - 20, y + 4);
    ctx.lineTo(cx - 30, y + 24);
  }
  ctx.stroke();

  // Head
  const headY = y - 28;
  ctx.fillStyle = char.role === 'robot' ? '#94a3b8' : '#fed7aa';
  if (char.role === 'robot') {
    drawRoundedRect(ctx, cx - 19, headY - 19, 38, 36, 9);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(cx, headY, 20, 0, Math.PI * 2);
    ctx.fill();
  }

  // Role headgear / hair
  if (char.role === 'historical') {
    // Classic peci / ikat
    drawRoundedRect(ctx, cx - 15, headY - 24, 30, 12, 4);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
  } else if (char.role === 'astronaut') {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, headY, 24, 0, Math.PI * 2);
    ctx.stroke();
  } else if (char.role !== 'robot') {
    ctx.fillStyle = char.role === 'scientist' ? '#cbd5e1' : '#1e293b';
    ctx.beginPath();
    ctx.arc(cx, headY - 5, 20.5, Math.PI, Math.PI * 2);
    ctx.fill();
  }

  // Eyes & smile
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(cx - 6, headY - 2, 2.2, 0, Math.PI * 2);
  ctx.arc(cx + 6, headY - 2, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, headY + 4, 5, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  // Handheld prop
  if (char.prop && char.prop !== 'none') {
    const px = cx + 42;
    const py = y - 10;
    if (char.prop === 'book' || char.prop === 'scroll') {
      drawRoundedRect(ctx, px - 9, py - 10, 18, 22, 3);
      ctx.fillStyle = '#fbbf24';
      ctx.fill();
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else if (char.prop === 'globe') {
      ctx.fillStyle = '#0284c7';
      ctx.beginPath();
      ctx.arc(px, py, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      ctx.arc(px - 3, py - 2, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (char.prop === 'flask') {
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.moveTo(px - 4, py - 10);
      ctx.lineTo(px + 4, py - 10);
      ctx.lineTo(px + 10, py + 9);
      ctx.lineTo(px - 10, py + 9);
      ctx.closePath();
      ctx.fill();
    } else if (char.prop === 'apple') {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(px, py, 8, 0, Math.PI * 2);
      ctx.fill();
    } else if (char.prop === 'scale') {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px - 12, py);
      ctx.lineTo(px + 12, py);
      ctx.moveTo(px, py - 8);
      ctx.lineTo(px, py + 12);
      ctx.stroke();
    } else if (char.prop === 'calculator') {
      drawRoundedRect(ctx, px - 8, py - 10, 16, 20, 3);
      ctx.fillStyle = '#cbd5e1';
      ctx.fill();
    }
  }

  // Nameplate
  if (showLabels && char.name) {
    drawLabelTag(ctx, char.name.slice(0, 18), cx, cy + 78, '#f8fafc', 'rgba(11,25,54,0.9)', 'rgba(56,189,248,0.45)', 11);
  }

  // Speech bubble
  if (char.speech) {
    const bubbleText = char.speech.slice(0, 56);
    ctx.font = '600 11.5px "Plus Jakarta Sans", sans-serif';
    const textW = Math.min(210, Math.max(84, ctx.measureText(bubbleText).width + 20));
    const bx = Math.min(w - textW - 14, Math.max(14, cx - textW / 2));
    const by = Math.max(46, headY - 66);
    drawRoundedRect(ctx, bx, by, textW, 34, 10);
    ctx.fillStyle = 'rgba(248, 250, 252, 0.96)';
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bubbleText, bx + textW / 2, by + 17, textW - 14);
  }

  ctx.restore();
}

function renderPrimitivesLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  primitives: VisualPrimitive[],
  timeSec: number,
  showLabels: boolean
) {
  for (const p of primitives) {
    const floatDy = p.motion === 'float' ? Math.sin(timeSec * 2 + p.x) * 4 : 0;
    const pulseScale = p.motion === 'pulse' ? 1 + Math.sin(timeSec * 3) * 0.06 : 1;
    const orbitDx = p.motion === 'orbit' ? Math.cos(timeSec * 2) * 8 : 0;
    const orbitDy = p.motion === 'orbit' ? Math.sin(timeSec * 2) * 8 : 0;

    const px = (p.x / 100) * w + orbitDx;
    const py = (p.y / 100) * h + floatDy + orbitDy;
    const pw = ((p.w ?? 16) / 100) * w * pulseScale;
    const ph = ((p.h ?? 16) / 100) * h * pulseScale;
    const rad = ((p.radius ?? 8) / 100) * Math.min(w, h) * pulseScale;
    const fill = p.fill || 'rgba(56, 189, 248, 0.25)';
    const stroke = p.stroke || '#38bdf8';

    ctx.save();
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2.2;

    if (p.shape === 'rect' || p.shape === 'rounded_rect') {
      drawRoundedRect(ctx, px - pw / 2, py - ph / 2, pw, ph, p.shape === 'rounded_rect' ? 10 : 2);
      ctx.fill();
      ctx.stroke();
    } else if (p.shape === 'circle') {
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (p.shape === 'ellipse') {
      ctx.beginPath();
      ctx.ellipse(px, py, pw / 2, ph / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (p.shape === 'triangle') {
      ctx.beginPath();
      ctx.moveTo(px, py - ph / 2);
      ctx.lineTo(px + pw / 2, py + ph / 2);
      ctx.lineTo(px - pw / 2, py + ph / 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (p.shape === 'line' || p.shape === 'arrow') {
      const tx = ((p.x2 ?? p.x + 15) / 100) * w;
      const ty = ((p.y2 ?? p.y) / 100) * h;
      if (p.shape === 'arrow') {
        drawArrowHead(ctx, px, py, tx, ty, stroke, 2.5);
      } else {
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }
    } else if (p.shape === 'arc') {
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 1.4);
      ctx.stroke();
    } else if (p.shape === 'text' && p.label) {
      drawLabelTag(ctx, p.label, px, py);
    }

    if (showLabels && p.label && p.shape !== 'text') {
      drawLabelTag(ctx, p.label.slice(0, 24), px, p.shape === 'line' || p.shape === 'arrow' ? py - 14 : py);
    }
    ctx.restore();
  }
}

export function renderVisualSceneToCanvas(
  canvas: HTMLCanvasElement,
  scene: VisualSceneSpec,
  state: VisualRenderState
): void {
  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(320, Math.round(rect.width || 680));
  const cssH = Math.max(220, Math.round(rect.height || 410));
  const dpr = Math.min(2, window.devicePixelRatio || 1);

  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cssW, cssH);

  // 1. Backdrop
  drawBackdrop(ctx, cssW, cssH, scene.backdrop);

  // 2. Top-left minimal scene title banner
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e0f2fe';
  ctx.font = '700 14px Outfit, "Plus Jakarta Sans", sans-serif';
  ctx.fillText(scene.title.slice(0, 56), 18, 26);
  if (scene.subtitle) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 11.5px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(scene.subtitle.slice(0, 72), 18, 44);
  }

  // 3. Dispatch Domain Renderer
  switch (scene.kind) {
    case 'geometry_2d':
      renderGeometry2D(ctx, cssW, cssH, scene, state);
      break;
    case 'geometry_3d':
      renderGeometry3D(ctx, cssW, cssH, scene, state);
      break;
    case 'coordinate_graph':
      renderCoordinateGraph(ctx, cssW, cssH, scene, state);
      break;
    case 'physics_diagram':
      renderPhysicsDiagram(ctx, cssW, cssH, scene, state);
      break;
    case 'atom_molecule':
      renderAtomMolecule(ctx, cssW, cssH, scene, state);
      break;
    case 'cell_biology':
      renderCellBiology(ctx, cssW, cssH, scene, state);
      break;
    case 'solar_system':
      renderSolarSystem(ctx, cssW, cssH, state);
      break;
    case 'science_cycle':
    case 'flow_chart':
      renderScienceCycleOrFlow(ctx, cssW, cssH, scene, state);
      break;
    case 'bar_chart':
      renderBarChart(ctx, cssW, cssH, scene, state);
      break;
    case 'character_scene':
    case 'custom_primitives':
    default:
      if (scene.primitives && scene.primitives.length > 0) {
        renderPrimitivesLayer(ctx, cssW, cssH, scene.primitives, state.timeSec, state.showLabels);
      }
      if (scene.characters && scene.characters.length > 0) {
        for (const ch of scene.characters) {
          drawCanvasCharacter(ctx, cssW, cssH, ch, state.timeSec, state.showLabels);
        }
      } else if (!scene.primitives || scene.primitives.length === 0) {
        // Guaranteed illustrated fallback character explaining concept
        drawCanvasCharacter(
          ctx,
          cssW,
          cssH,
          {
            name: 'Mentor BKUY!',
            role: 'teacher',
            pose: 'explaining',
            x: 32,
            y: 62,
            speech: scene.title.slice(0, 42),
            prop: 'book',
          },
          state.timeSec,
          state.showLabels
        );
        renderScienceCycleOrFlow(
          ctx,
          cssW * 0.68,
          cssH,
          {
            ...scene,
            kind: 'flow_chart',
            cycleSteps: scene.cycleSteps || [
              { title: 'Konsep Inti', detail: 'Pahami dasar' },
              { title: 'Penerapan', detail: 'Contoh nyata' },
            ],
          },
          state
        );
      }
      break;
  }

  // 4. Layer extra primitives or characters if combined with geometry/physics
  if (scene.kind !== 'character_scene' && scene.kind !== 'custom_primitives') {
    if (scene.primitives && scene.primitives.length > 0) {
      renderPrimitivesLayer(ctx, cssW, cssH, scene.primitives, state.timeSec, state.showLabels);
    }
    if (scene.characters && scene.characters.length > 0) {
      for (const ch of scene.characters) {
        drawCanvasCharacter(ctx, cssW, cssH, ch, state.timeSec, state.showLabels);
      }
    }
  }

  ctx.restore();
}

export function inferVisualSceneFromTopic(
  title: string,
  subject = '',
  summary = '',
  deepExplanation = ''
): VisualSceneSpec {
  const hay = `${title} ${subject} ${summary} ${deepExplanation}`.toLowerCase();

  // 3D Geometry
  if (/\b(kubus)\b/.test(hay)) {
    return {
      kind: 'geometry_3d',
      shapeName: 'kubus',
      backdrop: 'blueprint',
      title: `Visual 3D: Kubus (${title})`,
      subtitle: 'Seret kanvas untuk memutar bangun ruang kubus secara interaktif',
      dimensions: [
        { symbol: 's', label: 'Rusuk / Sisi', value: 'sama panjang' },
        { symbol: 'V', label: 'Volume', value: 's³' },
        { symbol: 'L', label: 'Luas Permukaan', value: '6 × s²' },
      ],
      interactiveHint: 'Seret gambar 3D untuk memutar sudut pandang kubus.',
    };
  }
  if (/\b(balok|prisma segi empat)\b/.test(hay)) {
    return {
      kind: 'geometry_3d',
      shapeName: 'balok',
      backdrop: 'blueprint',
      title: `Visual 3D: Balok (${title})`,
      subtitle: 'Perhatikan ukuran panjang (p), lebar (l), dan tinggi (t)',
      dimensions: [
        { symbol: 'V', label: 'Volume', value: 'p × l × t' },
        { symbol: 'L', label: 'Luas Permukaan', value: '2(pl + pt + lt)' },
      ],
      interactiveHint: 'Seret untuk memutar balok dan amati rusuk yang sejajar.',
    };
  }
  if (/\b(tabung|silinder)\b/.test(hay)) {
    return {
      kind: 'geometry_3d',
      shapeName: 'tabung',
      backdrop: 'blueprint',
      title: `Visual 3D: Tabung (${title})`,
      subtitle: 'Alas dan tutup berbentuk lingkaran dengan tinggi (t)',
      dimensions: [
        { symbol: 'V', label: 'Volume', value: 'π × r² × t' },
        { symbol: 'L', label: 'Luas Selimut', value: '2 × π × r × t' },
      ],
    };
  }
  if (/\b(kerucut)\b/.test(hay)) {
    return {
      kind: 'geometry_3d',
      shapeName: 'kerucut',
      backdrop: 'blueprint',
      title: `Visual 3D: Kerucut (${title})`,
      subtitle: 'Memiliki alas lingkaran (r), tinggi tegak (t), dan garis pelukis (s)',
      dimensions: [
        { symbol: 'V', label: 'Volume', value: '1/3 × π × r² × t' },
        { symbol: 's', label: 'Garis Pelukis', value: '√(r² + t²)' },
      ],
    };
  }
  if (/\b(bola|sphere)\b/.test(hay)) {
    return {
      kind: 'geometry_3d',
      shapeName: 'bola',
      backdrop: 'blueprint',
      title: `Visual 3D: Bola (${title})`,
      subtitle: 'Bangun ruang lengkung sempurna dengan jari-jari (r)',
      dimensions: [
        { symbol: 'V', label: 'Volume', value: '4/3 × π × r³' },
        { symbol: 'L', label: 'Luas Permukaan', value: '4 × π × r²' },
      ],
    };
  }
  if (/\b(limas)\b/.test(hay)) {
    return {
      kind: 'geometry_3d',
      shapeName: 'limas',
      backdrop: 'blueprint',
      title: `Visual 3D: Limas (${title})`,
      subtitle: 'Sisi tegak bertemu di satu titik puncak',
      dimensions: [{ symbol: 'V', label: 'Volume', value: '1/3 × Luas Alas × t' }],
    };
  }
  if (/\b(prisma)\b/.test(hay)) {
    return {
      kind: 'geometry_3d',
      shapeName: 'prisma',
      backdrop: 'blueprint',
      title: `Visual 3D: Prisma (${title})`,
      subtitle: 'Alas dan tutup sejajar & kongruen',
      dimensions: [{ symbol: 'V', label: 'Volume', value: 'Luas Alas × Tinggi' }],
    };
  }

  // 2D Geometry
  if (/\b(pythagoras|siku-siku|hipotenusa)\b/.test(hay)) {
    return {
      kind: 'geometry_2d',
      shapeName: 'segitiga_siku',
      backdrop: 'blueprint',
      title: 'Visualisasi Teorema Pythagoras',
      subtitle: 'Geser slider skala untuk melihat hubungan a² + b² = c² secara nyata',
      dimensions: [
        { symbol: 'Rumus', label: 'Sisi Miring', value: 'c² = a² + b²' },
        { symbol: 'Sudut', label: 'Siku-siku', value: '90°' },
      ],
      interactiveHint: 'Geser slider ukuran di bawah untuk mengamati perubahan sisi segitiga.',
    };
  }
  if (/\b(lingkaran|diameter|jari-jari|keliling lingkaran)\b/.test(hay)) {
    return {
      kind: 'geometry_2d',
      shapeName: 'lingkaran',
      backdrop: 'blueprint',
      title: 'Visualisasi Bangun Datar Lingkaran',
      subtitle: 'Titik pusat O, jari-jari (r), diameter (d), dan juring lingkaran',
      dimensions: [
        { symbol: 'L', label: 'Luas', value: 'π × r²' },
        { symbol: 'K', label: 'Keliling', value: '2 × π × r' },
      ],
    };
  }
  if (/\b(trapesium)\b/.test(hay)) {
    return {
      kind: 'geometry_2d',
      shapeName: 'trapesium',
      backdrop: 'blueprint',
      title: 'Visualisasi Trapesium',
      dimensions: [{ symbol: 'L', label: 'Luas', value: '1/2 × (a + b) × t' }],
    };
  }
  if (/\b(jajar genjang|jajargenjang)\b/.test(hay)) {
    return {
      kind: 'geometry_2d',
      shapeName: 'jajar_genjang',
      backdrop: 'blueprint',
      title: 'Visualisasi Jajar Genjang',
      dimensions: [{ symbol: 'L', label: 'Luas', value: 'alas × tinggi' }],
    };
  }
  if (/\b(belah ketupat|layang-layang)\b/.test(hay)) {
    return {
      kind: 'geometry_2d',
      shapeName: 'belah_ketupat',
      backdrop: 'blueprint',
      title: 'Visualisasi Belah Ketupat',
      dimensions: [{ symbol: 'L', label: 'Luas', value: '1/2 × d₁ × d₂' }],
    };
  }
  if (/\b(persegi panjang)\b/.test(hay)) {
    return {
      kind: 'geometry_2d',
      shapeName: 'persegi_panjang',
      backdrop: 'blueprint',
      title: 'Visualisasi Persegi Panjang',
      dimensions: [{ symbol: 'L', label: 'Luas', value: 'p × l' }],
    };
  }
  if (/\b(segitiga)\b/.test(hay)) {
    return {
      kind: 'geometry_2d',
      shapeName: 'segitiga',
      backdrop: 'blueprint',
      title: 'Visualisasi Bangun Datar Segitiga',
      dimensions: [{ symbol: 'L', label: 'Luas', value: '1/2 × alas × tinggi' }],
    };
  }

  // Science & Physics
  if (/\b(newton|gaya|percepatan|gesek|hukum gerak)\b/.test(hay)) {
    return {
      kind: 'physics_diagram',
      physicsScenario: 'newton_push',
      backdrop: 'lab',
      title: 'Simulasi Gaya & Hukum Newton',
      subtitle: 'Arah gaya dorong (F), gesekan (f), gaya normal (N), dan berat (W)',
      dimensions: [{ symbol: 'F', label: 'Hukum II Newton', value: 'F = m × a' }],
    };
  }
  if (/\b(bidang miring)\b/.test(hay)) {
    return {
      kind: 'physics_diagram',
      physicsScenario: 'inclined_plane',
      backdrop: 'lab',
      title: 'Diagram Gaya pada Bidang Miring',
      dimensions: [{ symbol: 'Fx', label: 'Komponen Sejajar', value: 'W × sin θ' }],
    };
  }
  if (/\b(listrik|arus|ohm|rangkaian|tegangan)\b/.test(hay)) {
    return {
      kind: 'physics_diagram',
      physicsScenario: 'circuit',
      backdrop: 'lab',
      title: 'Simulasi Rangkaian Listrik Tertutup',
      subtitle: 'Aliran elektron dari sumber tegangan (V) menuju lampu/hambatan (R)',
      dimensions: [{ symbol: 'V', label: 'Hukum Ohm', value: 'V = I × R' }],
    };
  }
  if (/\b(gelombang|frekuensi|amplitudo|getaran|bunyi)\b/.test(hay)) {
    return {
      kind: 'physics_diagram',
      physicsScenario: 'wave',
      backdrop: 'lab',
      title: 'Visualisasi Gelombang Transversal',
      dimensions: [{ symbol: 'v', label: 'Cepat Rambat', value: 'v = λ × f' }],
    };
  }
  if (/\b(atom|elektron|proton|neutron|molekul|kimia)\b/.test(hay)) {
    return {
      kind: 'atom_molecule',
      atomElectrons: 6,
      backdrop: 'lab',
      title: 'Struktur Atom & Lintasan Elektron',
      subtitle: 'Inti atom (proton + neutron) dikelilingi elektron pada kulit orbital',
    };
  }
  if (/\b(sel |organel|mitokondria|nukleus|biologi)\b/.test(hay)) {
    return {
      kind: 'cell_biology',
      backdrop: 'lab',
      title: 'Struktur Organel Sel',
      subtitle: 'Nukleus, mitokondria penghasil energi, vakuola, dan membran sel',
    };
  }
  if (/\b(tata surya|planet|matahari|orbit|astronomi)\b/.test(hay)) {
    return {
      kind: 'solar_system',
      backdrop: 'space',
      title: 'Simulasi Orbit Tata Surya',
      subtitle: 'Revolusi planet mengelilingi matahari sesuai lintasan elips',
    };
  }
  if (/\b(siklus|daur air|fotosintesis|metamorfosis)\b/.test(hay)) {
    return {
      kind: 'science_cycle',
      backdrop: 'nature',
      title: title || 'Siklus Proses',
      cycleSteps: [
        { title: '1. Tahap Awal', detail: 'Sumber energi/bahan' },
        { title: '2. Transformasi', detail: 'Perubahan bentuk' },
        { title: '3. Akumulasi', detail: 'Puncak siklus' },
        { title: '4. Kembali', detail: 'Siklus berulang' },
      ],
    };
  }
  if (/\b(permintaan|penawaran|ekuilibrium|pasar|ekonomi)\b/.test(hay)) {
    return {
      kind: 'coordinate_graph',
      graphType: 'supply_demand',
      backdrop: 'market',
      title: 'Kurva Permintaan & Penawaran Ekonomi',
      subtitle: 'Titik temu antara jumlah permintaan (D) dan penawaran (S) membentuk harga pasar',
    };
  }
  if (/\b(kuadrat|parabola|fungsi)\b/.test(hay)) {
    return {
      kind: 'coordinate_graph',
      graphType: 'quadratic',
      graphFormula: 'f(x) = ax² + bx + c',
      backdrop: 'blueprint',
      title: 'Grafik Fungsi Kuadrat (Parabola)',
    };
  }
  if (/\b(linear|gradien|persamaan garis)\b/.test(hay)) {
    return {
      kind: 'coordinate_graph',
      graphType: 'linear',
      graphFormula: 'y = mx + c',
      backdrop: 'blueprint',
      title: 'Grafik Persamaan Garis Lurus',
    };
  }
  if (/\b(pecahan|fpb|kpk)\b/.test(hay)) {
    return {
      kind: 'custom_primitives',
      backdrop: 'classroom',
      title: 'Gambaran Visual Pecahan & Bagian Utuh',
      subtitle: 'Membandingkan 1 bagian utuh dan pembagian menjadi bagian sama besar',
      primitives: [
        { shape: 'circle', x: 30, y: 54, radius: 16, fill: 'rgba(56,189,248,0.35)', stroke: '#38bdf8', label: '1 Utuh (4/4)' },
        { shape: 'arrow', x: 46, y: 54, x2: 55, y2: 54, stroke: '#fbbf24' },
        { shape: 'circle', x: 71, y: 54, radius: 16, fill: 'rgba(251,191,36,0.22)', stroke: '#fbbf24', label: 'Bagian 1/4' },
        { shape: 'line', x: 71, y: 31, x2: 71, y2: 77, stroke: '#f8fafc' },
        { shape: 'line', x: 56, y: 54, x2: 86, y2: 54, stroke: '#f8fafc' },
      ],
    };
  }
  if (/\b(sejarah|kemerdekaan|pahlawan|kerajaan|peristiwa|pancasila|ppkn|sosial|ips)\b/.test(hay)) {
    return {
      kind: 'character_scene',
      backdrop: 'history',
      title: `Ilustrasi Konsep: ${title}`,
      subtitle: 'Gambaran tokoh & kronologi agar alur peristiwa mudah dibayangkan',
      characters: [
        {
          name: 'Tokoh Penggerak',
          role: 'historical',
          pose: 'explaining',
          x: 28,
          y: 62,
          speech: title.slice(0, 36),
          prop: 'scroll',
        },
        {
          name: 'Pelajar BKUY!',
          role: 'student',
          pose: 'happy',
          x: 72,
          y: 62,
          speech: 'Oh, sebab-akibatnya jelas!',
          prop: 'book',
        },
      ],
    };
  }

  // Default informative visual character + step-by-step concept scene
  return {
    kind: 'character_scene',
    backdrop: 'classroom',
    title: `Ilustrasi Materi: ${title}`,
    subtitle: 'Visualisasi alur gagasan utama agar langsung terbayang',
    characters: [
      {
        name: 'Bu Elina / Mentor',
        role: 'teacher',
        pose: 'explaining',
        x: 24,
        y: 62,
        speech: `Inti: ${title.slice(0, 28)}`,
        prop: 'book',
      },
    ],
    primitives: [
      { shape: 'rounded_rect', x: 56, y: 38, w: 28, h: 16, fill: 'rgba(37,99,235,0.42)', stroke: '#38bdf8', label: '1. Konsep Dasar' },
      { shape: 'arrow', x: 56, y: 47, x2: 56, y2: 54, stroke: '#fbbf24' },
      { shape: 'rounded_rect', x: 56, y: 64, w: 28, h: 16, fill: 'rgba(6,182,212,0.35)', stroke: '#34d399', label: '2. Contoh Nyata' },
      { shape: 'arrow', x: 70, y: 64, x2: 78, y2: 64, stroke: '#fbbf24' },
      { shape: 'rounded_rect', x: 86, y: 64, w: 18, h: 16, fill: 'rgba(251,191,36,0.28)', stroke: '#fbbf24', label: 'Paham!' },
    ],
  };
}
