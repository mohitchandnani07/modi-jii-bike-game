import * as THREE from 'three';
import type { TimeOfDay, TrackTheme } from './types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export function createRoadTexture(theme: TrackTheme, time: TimeOfDay): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);

  // Base asphalt
  const baseColor =
    theme === 'rally'
      ? time === 'night'
        ? '#282534'
        : '#3d3948'
      : theme === 'city'
        ? time === 'night'
          ? '#1e222b'
          : '#383d46'
        : time === 'night'
          ? '#202229'
          : '#36383e';
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle asphalt grain noise
  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = Math.random() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${Math.random() * 0.055})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Tire wear streaks inside each of the 4 lanes
  const laneCenters = [64, 192, 320, 448];
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (const cx of laneCenters) {
    ctx.fillRect(cx - 28, 0, 12, 512);
    ctx.fillRect(cx + 16, 0, 12, 512);
  }

  // Subtle festive rally carpet strip in center of Rally theme
  if (theme === 'rally') {
    ctx.fillStyle = 'rgba(255, 110, 0, 0.22)';
    ctx.fillRect(244, 0, 24, 512);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(252, 0, 8, 512);
  }

  // Edge shoulder curbs (saffron/white or black/yellow Indian style)
  for (let y = 0; y < 512; y += 64) {
    const alt = (y / 64) % 2 === 0;
    const curbA = theme === 'rally' ? '#ff7b00' : '#f5b700';
    const curbB = theme === 'rally' ? '#138808' : '#18181b';
    ctx.fillStyle = alt ? curbA : curbB;
    ctx.fillRect(0, y, 18, 64);
    ctx.fillRect(494, y, 18, 64);
  }

  // Solid white outer lines
  ctx.fillStyle = time === 'night' ? '#d4d8e0' : '#f8fafc';
  ctx.fillRect(24, 0, 6, 512);
  ctx.fillRect(482, 0, 6, 512);

  // Dashed lane lines at x=128 and x=384
  ctx.fillStyle = '#e5e7eb';
  for (let y = 16; y < 512; y += 96) {
    ctx.fillRect(124, y, 8, 52);
    ctx.fillRect(380, y, 8, 52);
  }

  // Center double yellow line
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(248, 0, 6, 512);
  ctx.fillRect(258, 0, 6, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 24);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createGroundTexture(theme: TrackTheme, time: TimeOfDay): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);

  if (theme === 'city') {
    ctx.fillStyle = time === 'night' ? '#242933' : '#7a7e84';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle =
      theme === 'rally'
        ? time === 'night'
          ? '#1e3522'
          : '#4b8f3e'
        : time === 'night'
          ? '#22311f'
          : '#688f44';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle =
        Math.random() > 0.5 ? 'rgba(255,220,120,0.08)' : 'rgba(20,40,10,0.12)';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 6, 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 28);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTruckBackTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);

  // Classic colorful Indian truck rear panel
  ctx.fillStyle = '#e63946';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#ffb703';
  ctx.fillRect(14, 14, 228, 228);

  ctx.fillStyle = '#023047';
  ctx.fillRect(26, 26, 204, 204);

  // Decorative arch
  ctx.strokeStyle = '#ff9f1c';
  ctx.lineWidth = 8;
  ctx.strokeRect(34, 34, 188, 188);

  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 34px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HORN', 128, 86);

  ctx.fillStyle = '#00f5d4';
  ctx.font = '900 58px "Outfit", sans-serif';
  ctx.fillText('OK', 128, 148);

  ctx.fillStyle = '#ff6b6b';
  ctx.font = 'bold 30px "Outfit", sans-serif';
  ctx.fillText('PLEASE', 128, 198);

  // Small lotus/flower dots
  ctx.fillStyle = '#ffbe0b';
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.arc(44 + i * 33, 214, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createIndianFlagTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(192, 128);
  ctx.fillStyle = '#ff9933';
  ctx.fillRect(0, 0, 192, 43);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 43, 192, 42);
  ctx.fillStyle = '#138808';
  ctx.fillRect(0, 85, 192, 43);

  // Ashoka Chakra
  ctx.strokeStyle = '#000080';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(96, 64, 14, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    ctx.beginPath();
    ctx.moveTo(96, 64);
    ctx.lineTo(96 + Math.cos(a) * 14, 64 + Math.sin(a) * 14);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBannerTexture(
  title: string,
  subtitle: string,
  bgColor = '#ff7b00',
  accent = '#138808'
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 128);
  const g = ctx.createLinearGradient(0, 0, 512, 0);
  g.addColorStop(0, bgColor);
  g.addColorStop(0.5, '#ffb703');
  g.addColorStop(1, accent);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 128);

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 112);

  ctx.fillStyle = '#111827';
  ctx.font = '900 44px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 62);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px "Outfit", sans-serif';
  ctx.fillText(subtitle, 256, 102);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCheckeredTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 64);
  const size = 16;
  for (let y = 0; y < 64; y += size) {
    for (let x = 0; x < 256; x += size) {
      ctx.fillStyle = ((x / size + y / size) % 2 === 0) ? '#ffffff' : '#111111';
      ctx.fillRect(x, y, size, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBoostPadTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 256);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 128, 256);

  const drawChevron = (y: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(20, y + 40);
    ctx.lineTo(64, y);
    ctx.lineTo(108, y + 40);
    ctx.stroke();
  };

  drawChevron(28, '#00f5d4');
  drawChevron(96, '#ffbe0b');
  drawChevron(164, '#ff6b00');

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createGlowSpriteTexture(color = '#ffd166'): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 60);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.25, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBillboardTextures(): THREE.CanvasTexture[] {
  return [
    createBannerTexture('CHAI & SPEED', 'NH-420 EXPRESS', '#ff7b00', '#e63946'),
    createBannerTexture('MODI JII RACE', 'MITRON NITRO ON!', '#f59e0b', '#138808'),
    createBannerTexture('JANTA GARAGE', 'TURBO CHAPPAL FIT', '#1d4ed8', '#00b4d8'),
    createBannerTexture('VOTE FOR SPEED', 'RALLY ARENA 2026', '#db2777', '#7c3aed'),
  ];
}
