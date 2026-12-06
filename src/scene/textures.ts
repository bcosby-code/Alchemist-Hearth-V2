import * as THREE from 'three';

export interface TexturePair {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function createStoneCooktopTextures(maxAnisotropy = 4): TexturePair {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const rand = seededRandom(101);

  // Base warm slate stone
  ctx.fillStyle = '#5c5852';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#888888';
  bctx.fillRect(0, 0, size, size);

  // Carved stone slabs with bevelled mortar seams
  const cols = 4;
  const rows = 4;
  const cellW = size / cols;
  const cellH = size / rows;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cellW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * cellW + offset;
      const y = r * cellH;
      const shade = 78 + Math.floor(rand() * 26);
      const warm = Math.floor(rand() * 10);
      ctx.fillStyle = `rgb(${shade + warm}, ${shade + Math.floor(warm * 0.5)}, ${shade - 4})`;
      ctx.fillRect(x + 3, y + 3, cellW - 6, cellH - 6);

      // Subtle bevel edge highlight
      ctx.strokeStyle = 'rgba(220, 210, 195, 0.14)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 4, y + 4, cellW - 8, cellH - 8);

      // Mortar groove in bump map
      bctx.fillStyle = '#b4b4b4';
      bctx.fillRect(x + 3, y + 3, cellW - 6, cellH - 6);
      bctx.strokeStyle = '#303030';
      bctx.lineWidth = 5;
      bctx.strokeRect(x + 1, y + 1, cellW - 2, cellH - 2);
    }
  }

  // Fine mineral grain & arcane chisel speckle
  for (let i = 0; i < 2800; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 1 + rand() * 3.5;
    const h = 1 + rand() * 3.5;
    const light = rand() > 0.5;
    ctx.fillStyle = light ? 'rgba(215, 205, 190, 0.09)' : 'rgba(25, 22, 18, 0.12)';
    ctx.fillRect(x, y, w, h);

    bctx.fillStyle = light ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.14)';
    bctx.fillRect(x, y, w, h);
  }

  // Subtle carved brass-dust rune circle near cooktop center
  ctx.strokeStyle = 'rgba(232, 190, 108, 0.22)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(size * 0.5, size * 0.5, size * 0.28, 0, Math.PI * 2);
  ctx.stroke();

  return {
    map: configureTexture(colorCanvas, true, 2, 1, maxAnisotropy),
    bumpMap: configureTexture(bumpCanvas, false, 2, 1, maxAnisotropy),
  };
}

export function createStoneWallTextures(maxAnisotropy = 4): TexturePair {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const rand = seededRandom(202);

  ctx.fillStyle = '#3a3531';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#282828';
  bctx.fillRect(0, 0, size, size);

  const rows = 8;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    let x = -((r % 2) * 48);
    while (x < size) {
      const blockW = 72 + Math.floor(rand() * 56);
      const base = 66 + Math.floor(rand() * 28);
      const rCol = base + 8;
      const gCol = base + 2;
      const bCol = base - 5;
      ctx.fillStyle = `rgb(${rCol}, ${gCol}, ${bCol})`;
      ctx.fillRect(x + 3, r * rowH + 3, blockW - 6, rowH - 6);

      bctx.fillStyle = `rgb(${150 + Math.floor(rand() * 50)}, ${150 + Math.floor(rand() * 50)}, ${150 + Math.floor(rand() * 50)})`;
      bctx.fillRect(x + 3, r * rowH + 3, blockW - 6, rowH - 6);

      x += blockW;
    }
  }

  for (let i = 0; i < 2400; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const s = 1 + rand() * 3;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,240,215,0.06)' : 'rgba(12,10,8,0.12)';
    ctx.fillRect(px, py, s, s);
  }

  return {
    map: configureTexture(colorCanvas, true, 3, 2, maxAnisotropy),
    bumpMap: configureTexture(bumpCanvas, false, 3, 2, maxAnisotropy),
  };
}

export function createWoodTextures(maxAnisotropy = 4): TexturePair {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const rand = seededRandom(303);

  ctx.fillStyle = '#4e331e';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#787878';
  bctx.fillRect(0, 0, size, size);

  // Wood grain streaks
  for (let i = 0; i < 160; i++) {
    const y = (i / 160) * size;
    const h = 2 + rand() * 5;
    const dark = rand() > 0.45;
    ctx.fillStyle = dark ? 'rgba(34, 20, 10, 0.25)' : 'rgba(130, 88, 52, 0.16)';
    ctx.fillRect(0, y, size, h);
    bctx.fillStyle = dark ? 'rgba(40,40,40,0.3)' : 'rgba(200,200,200,0.22)';
    bctx.fillRect(0, y, size, h);
  }

  // Plank seams
  for (let p = 1; p < 4; p++) {
    const y = (p / 4) * size;
    ctx.fillStyle = 'rgba(18, 10, 5, 0.65)';
    ctx.fillRect(0, y - 2, size, 4);
    bctx.fillStyle = '#141414';
    bctx.fillRect(0, y - 2, size, 4);
  }

  return {
    map: configureTexture(colorCanvas, true, 2, 1, maxAnisotropy),
    bumpMap: configureTexture(bumpCanvas, false, 2, 1, maxAnisotropy),
  };
}

export function createFloorTextures(maxAnisotropy = 4): TexturePair {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const rand = seededRandom(404);
  ctx.fillStyle = '#2d2926';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#303030';
  bctx.fillRect(0, 0, size, size);

  const tiles = 4;
  const tileS = size / tiles;
  for (let r = 0; r < tiles; r++) {
    for (let c = 0; c < tiles; c++) {
      const shade = 52 + Math.floor(rand() * 20);
      ctx.fillStyle = `rgb(${shade + 5}, ${shade + 1}, ${shade - 3})`;
      ctx.fillRect(c * tileS + 4, r * tileS + 4, tileS - 8, tileS - 8);
      bctx.fillStyle = '#a8a8a8';
      bctx.fillRect(c * tileS + 4, r * tileS + 4, tileS - 8, tileS - 8);
    }
  }

  return {
    map: configureTexture(colorCanvas, true, 5, 5, maxAnisotropy),
    bumpMap: configureTexture(bumpCanvas, false, 5, 5, maxAnisotropy),
  };
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.48,
  );
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createStarrySkyTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRandom(777);

  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0, '#091026');
  skyGrad.addColorStop(0.6, '#182449');
  skyGrad.addColorStop(1, '#31325a');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // Soft moon glow
  const moonGrad = ctx.createRadialGradient(340, 140, 12, 340, 140, 95);
  moonGrad.addColorStop(0, 'rgba(255, 245, 200, 0.95)');
  moonGrad.addColorStop(0.3, 'rgba(255, 232, 165, 0.35)');
  moonGrad.addColorStop(1, 'rgba(255, 232, 165, 0)');
  ctx.fillStyle = moonGrad;
  ctx.fillRect(240, 40, 200, 200);

  // Crescent moon disc
  ctx.fillStyle = '#fff5cc';
  ctx.beginPath();
  ctx.arc(340, 140, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#111b3a';
  ctx.beginPath();
  ctx.arc(352, 134, 24, 0, Math.PI * 2);
  ctx.fill();

  // Twinkling stars
  for (let i = 0; i < 120; i++) {
    const sx = rand() * w;
    const sy = rand() * h * 0.85;
    const sr = 0.8 + rand() * 2.1;
    ctx.fillStyle = rand() > 0.3 ? 'rgba(255, 250, 220, 0.9)' : 'rgba(170, 225, 255, 0.85)';
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Painterly Astroneer-inspired sunset sky dome texture:
 * warm golden-apricot horizon, stylized rose-coral cloud banks,
 * dusty mauve-plum mid-sky, and deep twilight zenith with crisp stars.
 */
export function createAstroneerSkyTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRandom(8842);

  // Full equirectangular vertical gradient (y=0 zenith -> y=0.52 horizon -> y=1 nadir)
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0.0, '#2e2058');
  skyGrad.addColorStop(0.18, '#58387c');
  skyGrad.addColorStop(0.35, '#a8578a');
  skyGrad.addColorStop(0.46, '#e8797e');
  skyGrad.addColorStop(0.52, '#ffbe73');
  skyGrad.addColorStop(0.58, '#f07c7c');
  skyGrad.addColorStop(0.72, '#99477c');
  skyGrad.addColorStop(1.0, '#2d1c4c');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // Soft golden sun glow near horizon
  const sunX = w * 0.62;
  const sunY = h * 0.49;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, 175);
  sunGlow.addColorStop(0, 'rgba(255, 248, 210, 0.92)');
  sunGlow.addColorStop(0.28, 'rgba(255, 210, 130, 0.55)');
  sunGlow.addColorStop(0.65, 'rgba(255, 135, 120, 0.2)');
  sunGlow.addColorStop(1, 'rgba(255, 135, 120, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, w, h);

  // Painterly stylized puffy cloud bands (matching astroneer reference)
  const drawCloudPuff = (cx: number, cy: number, rx: number, ry: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };

  // Upper mauve/rose clouds
  for (let i = 0; i < 34; i++) {
    const cx = rand() * w;
    const cy = h * (0.2 + rand() * 0.26);
    const rx = 38 + rand() * 88;
    const ry = 14 + rand() * 28;
    const col =
      rand() > 0.45 ? 'rgba(232, 132, 162, 0.34)' : 'rgba(155, 86, 148, 0.32)';
    drawCloudPuff(cx, cy, rx, ry, col);
    if (cx + rx > w) drawCloudPuff(cx - w, cy, rx, ry, col);
    if (cx - rx < 0) drawCloudPuff(cx + w, cy, rx, ry, col);
  }

  // Warm peach/apricot sunlit cloud rims near horizon
  for (let i = 0; i < 28; i++) {
    const cx = rand() * w;
    const cy = h * (0.43 + rand() * 0.12);
    const rx = 44 + rand() * 96;
    const ry = 10 + rand() * 22;
    const col =
      rand() > 0.5 ? 'rgba(255, 216, 152, 0.36)' : 'rgba(255, 164, 142, 0.34)';
    drawCloudPuff(cx, cy, rx, ry, col);
    if (cx + rx > w) drawCloudPuff(cx - w, cy, rx, ry, col);
    if (cx - rx < 0) drawCloudPuff(cx + w, cy, rx, ry, col);
  }

  // Lower sky mist clouds beneath the floating islands
  for (let i = 0; i < 24; i++) {
    const cx = rand() * w;
    const cy = h * (0.62 + rand() * 0.24);
    const rx = 50 + rand() * 110;
    const ry = 14 + rand() * 30;
    const col = 'rgba(182, 92, 145, 0.22)';
    drawCloudPuff(cx, cy, rx, ry, col);
  }

  // Crisp stylized stars in upper hemisphere
  for (let i = 0; i < 220; i++) {
    const sx = rand() * w;
    const sy = rand() * h * 0.42;
    const sr = 0.8 + rand() * 2.0;
    const alpha = Math.max(0.2, 1 - sy / (h * 0.44));
    ctx.fillStyle =
      rand() > 0.35
        ? `rgba(255, 249, 224, ${alpha.toFixed(2)})`
        : `rgba(145, 236, 255, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Clean stylized Astroneer modular habitat deck texture (warm matte cream tiles,
 * soft cobalt panel seams, subtle cyan-gold energy accents).
 */
export function createAstroneerDeckTextures(maxAnisotropy = 4): TexturePair {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  // Warm cream Astroneer base
  ctx.fillStyle = '#e7dfd4';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#9c9c9c';
  bctx.fillRect(0, 0, size, size);

  // Clean modular beveled panels
  const cols = 4;
  const rows = 2;
  const cellW = size / cols;
  const cellH = size / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cellW;
      const y = r * cellH;
      ctx.fillStyle = (r + c) % 2 === 0 ? '#eee7dc' : '#e4dbd0';
      ctx.fillRect(x + 6, y + 6, cellW - 12, cellH - 12);

      // Subtle cool-indigo bevel seam
      ctx.strokeStyle = 'rgba(72, 99, 214, 0.22)';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 6, y + 6, cellW - 12, cellH - 12);

      // Corner rivet dots
      ctx.fillStyle = 'rgba(72, 99, 214, 0.32)';
      for (const [rx, ry] of [
        [x + 15, y + 15],
        [x + cellW - 15, y + 15],
        [x + 15, y + cellH - 15],
        [x + cellW - 15, y + cellH - 15],
      ]) {
        ctx.beginPath();
        ctx.arc(rx, ry, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      bctx.fillStyle = '#bababa';
      bctx.fillRect(x + 6, y + 6, cellW - 12, cellH - 12);
      bctx.strokeStyle = '#363636';
      bctx.lineWidth = 5;
      bctx.strokeRect(x + 4, y + 4, cellW - 8, cellH - 8);
    }
  }

  // Subtle holographic cyan energy conduit line across deck
  ctx.strokeStyle = 'rgba(56, 232, 255, 0.28)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.5);
  ctx.lineTo(size, size * 0.5);
  ctx.stroke();

  return {
    map: configureTexture(colorCanvas, true, 2, 1, maxAnisotropy),
    bumpMap: configureTexture(bumpCanvas, false, 2, 1, maxAnisotropy),
  };
}

/**
 * Medieval tavern oak plank texture rendered in the vibrant Astroneer warm
 * spiced-walnut / rose-plum color palette with subtle wrought-iron studs.
 */
export function createAstroneerTavernWoodTextures(
  maxAnisotropy = 4,
  repeatX = 3,
  repeatY = 2,
): TexturePair {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const rand = seededRandom(519);

  // Warm spiced-walnut / rose-mahogany base
  ctx.fillStyle = '#734548';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#888888';
  bctx.fillRect(0, 0, size, size);

  const planks = 5;
  const plankH = size / planks;
  const plankTones = ['#7d4b4b', '#6d4048', '#89544e', '#76464c', '#824f49'];

  for (let p = 0; p < planks; p++) {
    const y = p * plankH;
    ctx.fillStyle = plankTones[p % plankTones.length];
    ctx.fillRect(0, y + 2, size, plankH - 4);
    bctx.fillStyle = '#a8a8a8';
    bctx.fillRect(0, y + 2, size, plankH - 4);

    // Stylized wood grain strokes
    for (let g = 0; g < 18; g++) {
      const gy = y + 6 + rand() * (plankH - 12);
      const gh = 2 + rand() * 3.5;
      ctx.fillStyle =
        rand() > 0.45 ? 'rgba(46, 22, 34, 0.22)' : 'rgba(244, 178, 132, 0.14)';
      ctx.fillRect(0, gy, size, gh);
    }

    // Plank seam groove
    ctx.fillStyle = 'rgba(38, 19, 34, 0.72)';
    ctx.fillRect(0, y, size, 3);
    bctx.fillStyle = '#222222';
    bctx.fillRect(0, y, size, 4);

    // Cross-board joint + brass nail studs
    const jointX = Math.floor(((p * 173 + 96) % (size - 80)) + 40);
    ctx.fillStyle = 'rgba(38, 19, 34, 0.65)';
    ctx.fillRect(jointX, y, 3, plankH);
    bctx.fillStyle = '#262626';
    bctx.fillRect(jointX, y, 4, plankH);

    ctx.fillStyle = 'rgba(247, 201, 72, 0.45)';
    for (const ny of [y + 18, y + plankH - 18]) {
      ctx.beginPath();
      ctx.arc(jointX - 10, ny, 3, 0, Math.PI * 2);
      ctx.arc(jointX + 12, ny, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return {
    map: configureTexture(colorCanvas, true, repeatX, repeatY, maxAnisotropy),
    bumpMap: configureTexture(bumpCanvas, false, repeatX, repeatY, maxAnisotropy),
  };
}

/**
 * Checkered medieval tavern stone terrace tile texture inspired by the
 * sunken tavern dining floor, colored in Astroneer coral-terracotta and warm
 * cream sandstone with dusty-plum mortar joints.
 */
export function createAstroneerTerraceTileTextures(
  maxAnisotropy = 4,
  repeatX = 4,
  repeatY = 4,
): TexturePair {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const rand = seededRandom(612);

  // Dusty plum-mauve mortar bed
  ctx.fillStyle = '#5a3a58';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#2c2c2c';
  bctx.fillRect(0, 0, size, size);

  const tiles = 4;
  const tileS = size / tiles;
  for (let r = 0; r < tiles; r++) {
    for (let c = 0; c < tiles; c++) {
      const isWarmCoral = (r + c) % 2 === 0;
      const x = c * tileS;
      const y = r * tileS;
      const jitter = Math.floor((rand() - 0.5) * 14);
      ctx.fillStyle = isWarmCoral
        ? `rgb(${216 + jitter}, ${124 + jitter}, ${102 + jitter})`
        : `rgb(${238 + jitter}, ${222 + jitter}, ${204 + jitter})`;
      ctx.fillRect(x + 5, y + 5, tileS - 10, tileS - 10);

      // Soft top-left stone bevel highlight
      ctx.strokeStyle = isWarmCoral
        ? 'rgba(255, 224, 185, 0.25)'
        : 'rgba(255, 252, 245, 0.35)';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 7, y + 7, tileS - 14, tileS - 14);

      bctx.fillStyle = '#b6b6b6';
      bctx.fillRect(x + 5, y + 5, tileS - 10, tileS - 10);
    }
  }

  // Subtle carved stone mineral speckle
  for (let i = 0; i < 1200; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const s = 1.5 + rand() * 3;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 244, 224, 0.1)' : 'rgba(65, 32, 60, 0.11)';
    ctx.fillRect(px, py, s, s);
  }

  return {
    map: configureTexture(colorCanvas, true, repeatX, repeatY, maxAnisotropy),
    bumpMap: configureTexture(bumpCanvas, false, repeatX, repeatY, maxAnisotropy),
  };
}

