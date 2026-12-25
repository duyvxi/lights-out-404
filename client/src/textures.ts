import * as THREE from 'three';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w = 128, h = 128): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function toRetroTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function addPixelGrime(ctx: CanvasRenderingContext2D, seed: number, intensity = 22, block = 2): void {
  const { width: w, height: h } = ctx.canvas;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const rng = mulberry32(seed);
  for (let y = 0; y < h; y += block) {
    for (let x = 0; x < w; x += block) {
      const n = (rng() - 0.5) * intensity;
      for (let by = 0; by < block && y + by < h; by++) {
        for (let bx = 0; bx < block && x + bx < w; bx++) {
          const idx = ((y + by) * w + (x + bx)) * 4;
          d[idx] = Math.max(0, Math.min(255, d[idx] + n));
          d[idx + 1] = Math.max(0, Math.min(255, d[idx + 1] + n));
          d[idx + 2] = Math.max(0, Math.min(255, d[idx + 2] + n));
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

export interface TexturePack {
  concreteWall: THREE.CanvasTexture;
  washroomTile: THREE.CanvasTexture;
  darkWood: THREE.CanvasTexture;
  rustyIron: THREE.CanvasTexture;
  blood404Wall: THREE.CanvasTexture;
  stairConcrete: THREE.CanvasTexture;
  dormFloor: THREE.CanvasTexture;
  ceiling: THREE.CanvasTexture;
  campusWall: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  teachingWall: THREE.CanvasTexture;
  blackboard: THREE.CanvasTexture;
  canteenTile: THREE.CanvasTexture;
  boilerRust: THREE.CanvasTexture;
  glassBridge: THREE.CanvasTexture;
  woodDesk: THREE.CanvasTexture;
  hedge: THREE.CanvasTexture;
  teachingFloor: THREE.CanvasTexture;
  tileFloor: THREE.CanvasTexture;
  boilerFloor: THREE.CanvasTexture;
  glassFloor: THREE.CanvasTexture;
}

export function createSignpostTexture(text: string, hexColor: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 64);
  ctx.fillStyle = '#090f0c';
  ctx.fillRect(0, 0, 256, 64);
  const cssColor = `#${hexColor.toString(16).padStart(6, '0')}`;
  ctx.strokeStyle = cssColor;
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, 250, 58);
  ctx.fillStyle = cssColor;
  ctx.font = 'bold 21px "Courier New", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * AC-63: All 21 environment textures upgraded to deterministic 128x128 crisp PS1 pixel art
 * (NearestFilter + no mipmap blur) designed for world-space meter-tiled UVs!
 */
export function createRetroTexturePack(): TexturePack {
  // 1. Old Chinese dorm wall (peeling aged plaster + dark-green institutional oil-paint dado + baseboard)
  const [c1, ctx1] = makeCanvas(128, 128);
  ctx1.fillStyle = '#92907f';
  ctx1.fillRect(0, 0, 128, 66);
  // Peeling plaster patches & damp ceiling streaks
  ctx1.fillStyle = '#757363';
  ctx1.fillRect(14, 0, 10, 44);
  ctx1.fillRect(88, 6, 12, 36);
  ctx1.fillStyle = '#a4a191';
  ctx1.fillRect(36, 18, 22, 14);
  // Classic Chinese dark-green lower wall dado (墙裙)
  ctx1.fillStyle = '#2d473a';
  ctx1.fillRect(0, 68, 128, 52);
  ctx1.fillStyle = '#182921';
  ctx1.fillRect(0, 65, 128, 4);
  // Dark concrete baseboard skirting at very bottom
  ctx1.fillStyle = '#222624';
  ctx1.fillRect(0, 118, 128, 10);
  // Vertical water drip stains
  ctx1.fillStyle = 'rgba(28, 24, 18, 0.34)';
  ctx1.fillRect(22, 12, 6, 86);
  ctx1.fillRect(96, 20, 4, 72);
  addPixelGrime(ctx1, 1001, 22, 2);

  // 2. Yellowed cracked washroom ceramic tiles (128px crisp 4x4 tile grid + cracks + damp base)
  const [c2, ctx2] = makeCanvas(128, 128);
  ctx2.fillStyle = '#848b7c';
  ctx2.fillRect(0, 0, 128, 128);
  ctx2.fillStyle = '#2b3229';
  for (let i = 0; i < 128; i += 32) {
    ctx2.fillRect(i, 0, 2, 128);
    ctx2.fillRect(0, i, 128, 2);
  }
  // Subtle specular highlights & mildew variation per tile
  ctx2.fillStyle = 'rgba(220, 226, 210, 0.14)';
  ctx2.fillRect(4, 4, 24, 4);
  ctx2.fillRect(68, 36, 24, 4);
  // Cracked tile diagonal & damp floor mold
  ctx2.strokeStyle = '#1d221c';
  ctx2.lineWidth = 2;
  ctx2.beginPath();
  ctx2.moveTo(34, 34);
  ctx2.lineTo(52, 50);
  ctx2.lineTo(62, 60);
  ctx2.stroke();
  ctx2.fillStyle = 'rgba(38, 30, 16, 0.42)';
  ctx2.fillRect(0, 96, 128, 32);
  addPixelGrime(ctx2, 1002, 20, 2);

  // 3. Dark scratched Chinese dorm wood (paneled door / wardrobe grain)
  const [c3, ctx3] = makeCanvas(128, 128);
  ctx3.fillStyle = '#4e3524';
  ctx3.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 4) {
    ctx3.fillStyle = x % 8 === 0 ? 'rgba(20, 10, 4, 0.14)' : 'rgba(130, 88, 52, 0.08)';
    ctx3.fillRect(x, 0, 2, 128);
  }
  ctx3.strokeStyle = '#26160c';
  ctx3.lineWidth = 4;
  ctx3.strokeRect(6, 6, 116, 116);
  ctx3.strokeRect(18, 16, 92, 42);
  ctx3.strokeRect(18, 68, 92, 44);
  // Subtle wood scratches
  ctx3.fillStyle = '#6a4b34';
  ctx3.fillRect(28, 78, 18, 2);
  ctx3.fillRect(72, 34, 22, 2);
  addPixelGrime(ctx3, 1003, 18, 2);

  // 4. Rusty corrugated iron shutter / blast gate
  const [c4, ctx4] = makeCanvas(128, 128);
  ctx4.fillStyle = '#363d42';
  ctx4.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 16) {
    ctx4.fillStyle = '#23282c';
    ctx4.fillRect(0, y, 128, 4);
    ctx4.fillStyle = '#485057';
    ctx4.fillRect(0, y + 4, 128, 3);
  }
  // Rivets & rust crusts
  ctx4.fillStyle = '#1b1f22';
  for (let y = 8; y < 128; y += 32) {
    ctx4.fillRect(10, y, 4, 4);
    ctx4.fillRect(114, y, 4, 4);
  }
  ctx4.fillStyle = 'rgba(118, 50, 22, 0.44)';
  ctx4.fillRect(16, 20, 34, 44);
  ctx4.fillRect(78, 58, 30, 42);
  addPixelGrime(ctx4, 1004, 22, 2);

  // 5. Blood-stained 404 dorm wall
  const [c5, ctx5] = makeCanvas(128, 128);
  ctx5.drawImage(c1, 0, 0);
  ctx5.fillStyle = 'rgba(128, 14, 20, 0.78)';
  ctx5.font = 'bold 38px monospace';
  ctx5.fillText('404', 24, 52);
  // Dripping dark rust-crimson streaks
  ctx5.fillRect(36, 54, 4, 42);
  ctx5.fillRect(58, 52, 3, 28);
  ctx5.fillRect(82, 54, 4, 52);
  ctx5.fillStyle = 'rgba(84, 10, 14, 0.55)';
  ctx5.fillRect(18, 72, 28, 18);
  addPixelGrime(ctx5, 1005, 18, 2);

  // 6. Stair concrete with worn anti-slip grooves
  const [c6, ctx6] = makeCanvas(128, 128);
  ctx6.fillStyle = '#5a5f5c';
  ctx6.fillRect(0, 0, 128, 128);
  ctx6.fillStyle = '#3c403d';
  ctx6.fillRect(0, 92, 128, 36);
  ctx6.fillStyle = '#737874';
  ctx6.fillRect(0, 86, 128, 6);
  for (let y = 16; y < 80; y += 16) {
    ctx6.fillStyle = 'rgba(20, 24, 22, 0.25)';
    ctx6.fillRect(0, y, 128, 3);
  }
  addPixelGrime(ctx6, 1006, 24, 2);

  // 7. Old Chinese terrazzo dorm floor (classic square brass-divider grid with aggregate speckles)
  const [c7, ctx7] = makeCanvas(128, 128);
  ctx7.fillStyle = '#444845';
  ctx7.fillRect(0, 0, 128, 128);
  ctx7.fillStyle = '#2a2d2b';
  ctx7.fillRect(0, 0, 128, 3);
  ctx7.fillRect(0, 64, 128, 3);
  ctx7.fillRect(0, 0, 3, 128);
  ctx7.fillRect(64, 0, 3, 128);
  // Subtle terrazzo stone chips
  const tRng = mulberry32(1007);
  for (let i = 0; i < 160; i++) {
    ctx7.fillStyle = tRng() > 0.5 ? '#666b66' : '#2d312e';
    ctx7.fillRect(Math.floor(tRng() * 124), Math.floor(tRng() * 124), 3, 3);
  }
  addPixelGrime(ctx7, 1008, 18, 2);

  // 8. Stained concrete acoustic ceiling panels
  const [c8, ctx8] = makeCanvas(128, 128);
  ctx8.fillStyle = '#343836';
  ctx8.fillRect(0, 0, 128, 128);
  ctx8.strokeStyle = '#222624';
  ctx8.lineWidth = 2;
  ctx8.strokeRect(2, 2, 60, 60);
  ctx8.strokeRect(66, 2, 60, 60);
  ctx8.strokeRect(2, 66, 60, 60);
  ctx8.strokeRect(66, 66, 60, 60);
  ctx8.fillStyle = 'rgba(26, 22, 16, 0.35)';
  ctx8.fillRect(14, 16, 36, 28);
  addPixelGrime(ctx8, 1009, 20, 2);

  // 9. Campus outer perimeter weathered masonry brick wall
  const [c9, ctx9] = makeCanvas(128, 128);
  ctx9.fillStyle = '#4f5256';
  ctx9.fillRect(0, 0, 128, 128);
  for (let row = 0; row < 8; row++) {
    const y = row * 16;
    ctx9.fillStyle = '#2e3136';
    ctx9.fillRect(0, y, 128, 2);
    const offset = row % 2 === 0 ? 0 : 16;
    for (let x = offset; x < 128; x += 32) {
      ctx9.fillRect(x, y, 2, 16);
      if ((row + x) % 3 === 0) {
        ctx9.fillStyle = '#5c5f63';
        ctx9.fillRect(x + 2, y + 2, 28, 12);
        ctx9.fillStyle = '#2e3136';
      }
    }
  }
  // Damp moss stain at ground base
  ctx9.fillStyle = 'rgba(26, 52, 32, 0.42)';
  ctx9.fillRect(0, 94, 128, 34);
  addPixelGrime(ctx9, 1010, 22, 2);

  // 10. Wet dusk campus courtyard asphalt
  const [c10, ctx10] = makeCanvas(128, 128);
  ctx10.fillStyle = '#242931';
  ctx10.fillRect(0, 0, 128, 128);
  // Subtle tarmac cracks & damp sheen patches
  ctx10.strokeStyle = '#151920';
  ctx10.lineWidth = 2;
  ctx10.beginPath();
  ctx10.moveTo(8, 22);
  ctx10.lineTo(52, 56);
  ctx10.lineTo(108, 42);
  ctx10.stroke();
  ctx10.fillStyle = 'rgba(60, 74, 92, 0.16)';
  ctx10.fillRect(20, 72, 48, 24);
  addPixelGrime(ctx10, 1011, 24, 2);

  // 11. Abandoned teaching building pale-green plaster & institutional dado
  const [c11, ctx11] = makeCanvas(128, 128);
  ctx11.fillStyle = '#7c8982';
  ctx11.fillRect(0, 0, 128, 68);
  ctx11.fillStyle = '#28423f';
  ctx11.fillRect(0, 70, 128, 50);
  ctx11.fillStyle = '#162926';
  ctx11.fillRect(0, 67, 128, 4);
  ctx11.fillStyle = '#1f2625';
  ctx11.fillRect(0, 118, 128, 10);
  // Subtle vertical seam & water marks
  ctx11.fillStyle = 'rgba(24, 34, 32, 0.25)';
  ctx11.fillRect(62, 0, 3, 128);
  addPixelGrime(ctx11, 1012, 20, 2);

  // 12. Classroom chalkboard with faint dusty chalk lines & wood frame
  const [c12, ctx12] = makeCanvas(128, 128);
  ctx12.fillStyle = '#1c352a';
  ctx12.fillRect(0, 0, 128, 128);
  ctx12.strokeStyle = '#5a3f28';
  ctx12.lineWidth = 8;
  ctx12.strokeRect(4, 4, 120, 120);
  // Faint chalk dust & equations
  ctx12.fillStyle = 'rgba(220, 232, 224, 0.24)';
  ctx12.fillRect(18, 24, 42, 4);
  ctx12.fillRect(18, 38, 68, 3);
  ctx12.fillRect(22, 54, 52, 3);
  ctx12.fillRect(72, 76, 32, 4);
  addPixelGrime(ctx12, 1013, 14, 2);

  // 13. Canteen & Bathhouse damp ceramic tile
  const [c13, ctx13] = makeCanvas(128, 128);
  ctx13.fillStyle = '#779396';
  ctx13.fillRect(0, 0, 128, 128);
  ctx13.fillStyle = '#334a4e';
  for (let i = 0; i < 128; i += 32) {
    ctx13.fillRect(i, 0, 2, 128);
    ctx13.fillRect(0, i, 128, 2);
  }
  ctx13.fillStyle = 'rgba(20, 36, 40, 0.36)';
  ctx13.fillRect(0, 96, 128, 32);
  addPixelGrime(ctx13, 1014, 20, 2);

  // 14. B1 corroded rust boiler iron plating with rivets
  const [c14, ctx14] = makeCanvas(128, 128);
  ctx14.fillStyle = '#4e2e24';
  ctx14.fillRect(0, 0, 128, 128);
  ctx14.fillStyle = '#2d1914';
  ctx14.fillRect(0, 60, 128, 8);
  ctx14.fillRect(60, 0, 6, 128);
  ctx14.fillStyle = '#703d2a';
  ctx14.fillRect(16, 14, 34, 32);
  ctx14.fillRect(76, 78, 38, 28);
  ctx14.fillStyle = '#20120e';
  for (const [rx, ry] of [
    [10, 10],
    [50, 10],
    [74, 10],
    [114, 10],
    [10, 74],
    [50, 74],
    [74, 74],
    [114, 74],
  ]) {
    ctx14.fillRect(rx, ry, 5, 5);
  }
  addPixelGrime(ctx14, 1015, 26, 2);

  // 15. Skybridge wire-reinforced foggy glass
  const [c15, ctx15] = makeCanvas(128, 128);
  ctx15.fillStyle = '#3d5a64';
  ctx15.fillRect(0, 0, 128, 128);
  ctx15.strokeStyle = '#1b2c32';
  ctx15.lineWidth = 4;
  ctx15.strokeRect(2, 2, 124, 124);
  ctx15.beginPath();
  ctx15.moveTo(64, 0);
  ctx15.lineTo(64, 128);
  ctx15.moveTo(0, 64);
  ctx15.lineTo(128, 64);
  ctx15.stroke();
  // Diagonal glass glare streak
  ctx15.fillStyle = 'rgba(180, 215, 228, 0.14)';
  ctx15.fillRect(14, 14, 36, 12);
  ctx15.fillRect(76, 76, 36, 12);
  addPixelGrime(ctx15, 1016, 14, 2);

  // 16. Scratched school desk / canteen table wood
  const [c16, ctx16] = makeCanvas(128, 128);
  ctx16.fillStyle = '#705236';
  ctx16.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 6) {
    ctx16.fillStyle = y % 12 === 0 ? 'rgba(40, 24, 12, 0.16)' : 'rgba(155, 118, 76, 0.08)';
    ctx16.fillRect(0, y, 128, 3);
  }
  ctx16.fillStyle = '#4c3520';
  ctx16.fillRect(0, 114, 128, 14);
  addPixelGrime(ctx16, 1017, 18, 2);

  // 17. Dark dusk pine hedge foliage
  const [c17, ctx17] = makeCanvas(128, 128);
  ctx17.fillStyle = '#1c3322';
  ctx17.fillRect(0, 0, 128, 128);
  const hRng = mulberry32(1018);
  for (let i = 0; i < 140; i++) {
    ctx17.fillStyle = hRng() > 0.45 ? '#112116' : '#2a4731';
    ctx17.fillRect(Math.floor(hRng() * 120), Math.floor(hRng() * 120), 8, 6);
  }
  addPixelGrime(ctx17, 1019, 20, 2);

  // 18. Teaching building terrazzo floor
  const [c18, ctx18] = makeCanvas(128, 128);
  ctx18.fillStyle = '#4c534f';
  ctx18.fillRect(0, 0, 128, 128);
  ctx18.fillStyle = '#303633';
  ctx18.fillRect(0, 0, 128, 3);
  ctx18.fillRect(0, 64, 128, 3);
  ctx18.fillRect(0, 0, 3, 128);
  ctx18.fillRect(64, 0, 3, 128);
  addPixelGrime(ctx18, 1020, 22, 2);

  // 19. Bathhouse & canteen wet mosaic tile floor
  const [c19, ctx19] = makeCanvas(128, 128);
  ctx19.fillStyle = '#566b70';
  ctx19.fillRect(0, 0, 128, 128);
  ctx19.fillStyle = '#2d3b3f';
  for (let i = 0; i < 128; i += 32) {
    ctx19.fillRect(i, 0, 2, 128);
    ctx19.fillRect(0, i, 128, 2);
  }
  ctx19.fillStyle = 'rgba(130, 165, 175, 0.16)';
  ctx19.fillRect(34, 34, 28, 28);
  ctx19.fillRect(98, 98, 28, 28);
  addPixelGrime(ctx19, 1021, 20, 2);

  // 20. B1 industrial steel grating floor
  const [c20, ctx20] = makeCanvas(128, 128);
  ctx20.fillStyle = '#2d231f';
  ctx20.fillRect(0, 0, 128, 128);
  ctx20.fillStyle = '#523b31';
  for (let i = 0; i < 128; i += 16) {
    ctx20.fillRect(i, 0, 3, 128);
    ctx20.fillRect(0, i, 128, 3);
  }
  addPixelGrime(ctx20, 1022, 18, 2);

  // 21. Skybridge walkway floor
  const [c21, ctx21] = makeCanvas(128, 128);
  ctx21.fillStyle = '#384b53';
  ctx21.fillRect(0, 0, 128, 128);
  ctx21.strokeStyle = '#202e34';
  ctx21.lineWidth = 4;
  ctx21.strokeRect(4, 4, 120, 120);
  addPixelGrime(ctx21, 1023, 16, 2);

  // All world-tiled geometries scale their own UVs in meters -> keep base repeat (1, 1)!
  return {
    concreteWall: toRetroTexture(c1, 1, 1),
    washroomTile: toRetroTexture(c2, 1, 1),
    darkWood: toRetroTexture(c3, 1, 1),
    rustyIron: toRetroTexture(c4, 1, 1),
    blood404Wall: toRetroTexture(c5, 1, 1),
    stairConcrete: toRetroTexture(c6, 1, 1),
    dormFloor: toRetroTexture(c7, 1, 1),
    ceiling: toRetroTexture(c8, 1, 1),
    campusWall: toRetroTexture(c9, 1, 1),
    asphalt: toRetroTexture(c10, 1, 1),
    teachingWall: toRetroTexture(c11, 1, 1),
    blackboard: toRetroTexture(c12, 1, 1),
    canteenTile: toRetroTexture(c13, 1, 1),
    boilerRust: toRetroTexture(c14, 1, 1),
    glassBridge: toRetroTexture(c15, 1, 1),
    woodDesk: toRetroTexture(c16, 1, 1),
    hedge: toRetroTexture(c17, 1, 1),
    teachingFloor: toRetroTexture(c18, 1, 1),
    tileFloor: toRetroTexture(c19, 1, 1),
    boilerFloor: toRetroTexture(c20, 1, 1),
    glassFloor: toRetroTexture(c21, 1, 1),
  };
}
