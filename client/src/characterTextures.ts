import * as THREE from 'three';

export interface CharacterTexturePack {
  wardenCoat: THREE.CanvasTexture;
  wardenFace: THREE.CanvasTexture;
  wardenCap: THREE.CanvasTexture;
  mimicUniform: THREE.CanvasTexture;
  mimicFace: THREE.CanvasTexture;
  wraithFace: THREE.CanvasTexture;
  wraithGown: THREE.CanvasTexture;
  wraithHair: THREE.CanvasTexture;
  blindSkin: THREE.CanvasTexture;
  blindFace: THREE.CanvasTexture;
  survivorJacket: THREE.CanvasTexture;
  survivorFace: THREE.CanvasTexture;
  survivorJeans: THREE.CanvasTexture;
  minionJacket: THREE.CanvasTexture;
  minionFace: THREE.CanvasTexture;
  rustMetal: THREE.CanvasTexture;
  talismanPaper: THREE.CanvasTexture;
  dispose: () => void;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makePixelCanvas(size = 128): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [canvas, ctx];
}

function applyPixelGrime(
  ctx: CanvasRenderingContext2D,
  seed: number,
  intensity = 18,
  pixelBlock = 2,
  preserveAlpha = false,
): void {
  const { width, height } = ctx.canvas;
  const img = ctx.getImageData(0, 0, width, height);
  const d = img.data;
  const rng = mulberry32(seed);
  for (let y = 0; y < height; y += pixelBlock) {
    for (let x = 0; x < width; x += pixelBlock) {
      const n = (rng() - 0.5) * intensity;
      for (let by = 0; by < pixelBlock && y + by < height; by++) {
        for (let bx = 0; bx < pixelBlock && x + bx < width; bx++) {
          const idx = ((y + by) * width + (x + bx)) * 4;
          if (preserveAlpha && d[idx + 3] < 20) continue;
          d[idx] = Math.max(0, Math.min(255, d[idx] + n));
          d[idx + 1] = Math.max(0, Math.min(255, d[idx + 1] + n));
          d[idx + 2] = Math.max(0, Math.min(255, d[idx + 2] + n));
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

function toCrispPixelTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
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

export function createHeightChartTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // Weathered dark dorm wall backing
  ctx.fillStyle = '#191e24';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle tile grid
  ctx.strokeStyle = 'rgba(130, 155, 145, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= 512; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }
  for (let y = 0; y <= 512; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Calibration header
  ctx.fillStyle = '#0e1316';
  ctx.fillRect(0, 0, 512, 42);
  ctx.fillStyle = '#9ee8a6';
  ctx.font = 'bold 16px "Consolas", "Courier New", monospace';
  ctx.fillText('CAM-04 // ENTITY HEIGHT CALIBRATION WALL', 18, 27);

  // Height lines from 0.0m (bottom y=512) to 2.8m (top y=0)
  const maxHeightM = 2.8;
  const marks = [0.5, 1.0, 1.5, 1.72, 2.0, 2.5];
  for (const m of marks) {
    const y = Math.round(512 - (m / maxHeightM) * 512);
    const isHuman = Math.abs(m - 1.72) < 0.01;
    ctx.strokeStyle = isHuman ? 'rgba(74, 222, 128, 0.65)' : 'rgba(245, 185, 66, 0.45)';
    ctx.lineWidth = isHuman ? 2 : 1.5;
    if (isHuman) ctx.setLineDash([8, 6]);
    else ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = isHuman ? '#4ade80' : '#f5b942';
    ctx.font = 'bold 14px "Consolas", monospace';
    const label = isHuman ? '1.72m 人类基准' : `${m.toFixed(1)}m`;
    ctx.fillText(label, 12, y - 5);
    ctx.fillText(label, 428, y - 5);
  }

  applyPixelGrime(ctx, 9091, 14, 4);
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createCharacterTexturePack(): CharacterTexturePack {
  // 1. Warden Coat (old navy dorm security winter coat + brass buttons + mildew/rust hem)
  const [cWardenCoat, ctxWC] = makePixelCanvas(128);
  ctxWC.fillStyle = '#1b2638';
  ctxWC.fillRect(0, 0, 128, 128);
  // Vertical fabric ribbing
  for (let x = 0; x < 128; x += 4) {
    ctxWC.fillStyle = x % 8 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
    ctxWC.fillRect(x, 0, 2, 128);
  }
  // Lapel & central placket
  ctxWC.fillStyle = '#121a28';
  ctxWC.fillRect(54, 0, 20, 128);
  ctxWC.fillStyle = '#25344c';
  ctxWC.fillRect(48, 0, 6, 46);
  ctxWC.fillRect(74, 0, 6, 46);
  // Double-row tarnished brass buttons
  for (let row = 0; row < 5; row++) {
    const by = 22 + row * 19;
    ctxWC.fillStyle = '#9a7b3c';
    ctxWC.fillRect(49, by, 6, 6);
    ctxWC.fillRect(73, by, 6, 6);
    ctxWC.fillStyle = '#d8b768';
    ctxWC.fillRect(50, by + 1, 2, 2);
    ctxWC.fillRect(74, by + 1, 2, 2);
  }
  // Pockets & red patrol badge patch
  ctxWC.fillStyle = '#131b26';
  ctxWC.fillRect(14, 72, 26, 20);
  ctxWC.fillRect(88, 72, 26, 20);
  ctxWC.fillStyle = '#7e1d1d';
  ctxWC.fillRect(18, 22, 22, 12);
  ctxWC.fillStyle = '#d6b768';
  ctxWC.fillRect(22, 26, 14, 4);
  // Damp mildew & rust grime at coat bottom
  ctxWC.fillStyle = 'rgba(72, 38, 20, 0.45)';
  ctxWC.fillRect(0, 102, 128, 26);
  ctxWC.fillStyle = 'rgba(28, 38, 26, 0.42)';
  ctxWC.fillRect(8, 92, 34, 24);
  ctxWC.fillRect(82, 88, 36, 32);
  applyPixelGrime(ctxWC, 101, 22, 2);

  // 2. Warden Face (gaunt pale face + sunken black eye sockets + crooked grimace + grime)
  const [cWardenFace, ctxWF] = makePixelCanvas(128);
  ctxWF.fillStyle = '#a8a296';
  ctxWF.fillRect(0, 0, 128, 128);
  // Gaunt cheekbone & brow shadows
  ctxWF.fillStyle = '#7a756a';
  ctxWF.fillRect(10, 14, 108, 18);
  ctxWF.fillRect(14, 62, 26, 36);
  ctxWF.fillRect(88, 62, 26, 36);
  // Deep sunken eye hollows
  ctxWF.fillStyle = '#0d090a';
  ctxWF.fillRect(24, 38, 30, 22);
  ctxWF.fillRect(74, 38, 30, 22);
  ctxWF.fillStyle = '#2d0d10';
  ctxWF.fillRect(28, 42, 22, 14);
  ctxWF.fillRect(78, 42, 22, 14);
  // Crooked bridge & grimace mouth with yellowed teeth
  ctxWF.fillStyle = '#625c52';
  ctxWF.fillRect(58, 52, 12, 24);
  ctxWF.fillStyle = '#1a0c0e';
  ctxWF.fillRect(36, 88, 56, 18);
  ctxWF.fillStyle = '#c8be9d';
  for (let tx = 40; tx <= 82; tx += 8) {
    ctxWF.fillRect(tx, 90, 5, 6);
    ctxWF.fillRect(tx + 2, 99, 5, 5);
  }
  // Dried rust/blood stains at mouth corner
  ctxWF.fillStyle = 'rgba(110, 18, 20, 0.55)';
  ctxWF.fillRect(84, 96, 8, 20);
  ctxWF.fillRect(34, 94, 6, 14);
  applyPixelGrime(ctxWF, 102, 24, 2);

  // 3. Warden Cap
  const [cWardenCap, ctxWCap] = makePixelCanvas(128);
  ctxWCap.fillStyle = '#182233';
  ctxWCap.fillRect(0, 0, 128, 128);
  ctxWCap.fillStyle = '#10151f';
  ctxWCap.fillRect(0, 96, 128, 32);
  ctxWCap.fillStyle = '#8b6f36';
  ctxWCap.fillRect(0, 90, 128, 6);
  ctxWCap.fillStyle = '#b4352c';
  ctxWCap.fillRect(52, 46, 24, 24);
  ctxWCap.fillStyle = '#d4b25e';
  ctxWCap.fillRect(58, 52, 12, 12);
  applyPixelGrime(ctxWCap, 103, 20, 2);

  // 4. Mimic Uniform (stretched grimy dorm tracksuit/hoodie with torn blood seepage)
  const [cMimicUni, ctxMU] = makePixelCanvas(128);
  ctxMU.fillStyle = '#404b56';
  ctxMU.fillRect(0, 0, 128, 128);
  // Faded cream campus tracksuit stripe
  ctxMU.fillStyle = '#9ca29a';
  ctxMU.fillRect(0, 26, 128, 12);
  ctxMU.fillStyle = '#252d36';
  ctxMU.fillRect(60, 0, 8, 128);
  // Torn dark seepage down chest
  ctxMU.fillStyle = 'rgba(78, 16, 20, 0.65)';
  ctxMU.fillRect(46, 14, 36, 48);
  ctxMU.fillRect(54, 62, 18, 34);
  ctxMU.fillStyle = 'rgba(20, 14, 16, 0.55)';
  ctxMU.fillRect(16, 78, 32, 42);
  ctxMU.fillRect(86, 66, 28, 50);
  applyPixelGrime(ctxMU, 201, 26, 2);

  // 5. Mimic Face (asymmetric distorted staring eyes + jagged split mouth with dense teeth)
  const [cMimicFace, ctxMF] = makePixelCanvas(128);
  ctxMF.fillStyle = '#c4b8a6';
  ctxMF.fillRect(0, 0, 128, 128);
  // Stretched pale cheek hollows
  ctxMF.fillStyle = '#8d7f6e';
  ctxMF.fillRect(8, 22, 22, 68);
  ctxMF.fillRect(98, 22, 22, 68);
  // Mismatched unsettling eyes (left higher & wide, right lower & narrow)
  ctxMF.fillStyle = '#090708';
  ctxMF.fillRect(22, 22, 34, 24);
  ctxMF.fillRect(72, 34, 32, 20);
  ctxMF.fillStyle = '#e8e4d8';
  ctxMF.fillRect(26, 26, 26, 16);
  ctxMF.fillRect(76, 38, 24, 12);
  // Tiny pinpoint pupils
  ctxMF.fillStyle = '#060506';
  ctxMF.fillRect(36, 32, 6, 6);
  ctxMF.fillRect(85, 42, 6, 6);
  // Jagged split-cheek mouth cavern
  ctxMF.fillStyle = '#180507';
  ctxMF.fillRect(24, 66, 80, 48);
  ctxMF.fillStyle = '#4c0d14';
  ctxMF.fillRect(28, 70, 72, 40);
  ctxMF.fillStyle = '#0c0304';
  ctxMF.fillRect(34, 78, 60, 24);
  // Dense uneven off-white teeth
  ctxMF.fillStyle = '#dfd8c2';
  for (let x = 28; x <= 92; x += 8) {
    ctxMF.fillRect(x, 70, 5, 10 + (x % 3) * 2);
    ctxMF.fillRect(x + 2, 98, 5, 10);
  }
  // Skin-tear red borders
  ctxMF.fillStyle = 'rgba(130, 18, 24, 0.72)';
  ctxMF.fillRect(18, 62, 10, 18);
  ctxMF.fillRect(100, 60, 10, 20);
  applyPixelGrime(ctxMF, 202, 22, 2);

  // 6. Wraith Face (drowned blue-white skin + wet tear streaks + hollow glowing sockets)
  const [cWraithFace, ctxWrF] = makePixelCanvas(128);
  ctxWrF.fillStyle = '#b4c4c8';
  ctxWrF.fillRect(0, 0, 128, 128);
  ctxWrF.fillStyle = '#7e939a';
  ctxWrF.fillRect(0, 0, 128, 24);
  // Hollow dark sockets + tear tracks
  ctxWrF.fillStyle = '#0b1014';
  ctxWrF.fillRect(26, 40, 26, 20);
  ctxWrF.fillRect(76, 40, 26, 20);
  ctxWrF.fillStyle = 'rgba(14, 24, 30, 0.65)';
  ctxWrF.fillRect(34, 60, 8, 44);
  ctxWrF.fillRect(84, 60, 8, 42);
  // Bruised parted lips
  ctxWrF.fillStyle = '#3c4854';
  ctxWrF.fillRect(46, 92, 36, 12);
  ctxWrF.fillStyle = '#121820';
  ctxWrF.fillRect(52, 96, 24, 6);
  applyPixelGrime(ctxWrF, 301, 20, 2);

  // 7. Wraith Gown (drenched grey-white dorm gown with dark water-soak hem)
  const [cWraithGown, ctxWrG] = makePixelCanvas(128);
  ctxWrG.fillStyle = '#aeb8ba';
  ctxWrG.fillRect(0, 0, 128, 128);
  // Vertical wet drapery pleats
  for (let x = 0; x < 128; x += 8) {
    ctxWrG.fillStyle = x % 16 === 0 ? 'rgba(40,56,64,0.22)' : 'rgba(220,235,240,0.14)';
    ctxWrG.fillRect(x, 0, 4, 128);
  }
  // Soaked heavy water stain climbing up from bottom
  ctxWrG.fillStyle = 'rgba(26, 38, 44, 0.45)';
  ctxWrG.fillRect(0, 68, 128, 60);
  ctxWrG.fillStyle = 'rgba(16, 26, 30, 0.58)';
  ctxWrG.fillRect(0, 96, 128, 32);
  // Damp mildew & rust blotches
  ctxWrG.fillStyle = 'rgba(42, 54, 46, 0.4)';
  ctxWrG.fillRect(22, 34, 26, 38);
  ctxWrG.fillRect(78, 48, 30, 32);
  applyPixelGrime(ctxWrG, 302, 22, 2);

  // 8. Wraith Hair (wet hanging black hair strands with ragged alpha gaps at bottom)
  const [cWraithHair, ctxWrH] = makePixelCanvas(128);
  ctxWrH.clearRect(0, 0, 128, 128);
  const hairRng = mulberry32(303);
  for (let x = 0; x < 128; x += 4) {
    const strandLen = 96 + Math.floor(hairRng() * 32);
    ctxWrH.fillStyle = hairRng() > 0.35 ? '#0b0e12' : '#182028';
    ctxWrH.fillRect(x, 0, 4, strandLen);
    if (hairRng() > 0.65) {
      ctxWrH.fillStyle = '#27343e';
      ctxWrH.fillRect(x + 1, 8, 1, strandLen - 20);
    }
  }
  applyPixelGrime(ctxWrH, 304, 14, 2, true);

  // 9. Blind Skin (sickly pale-grey flesh + muscle striations + dried crimson spatters)
  const [cBlindSkin, ctxBS] = makePixelCanvas(128);
  ctxBS.fillStyle = '#8b837e';
  ctxBS.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 6) {
    ctxBS.fillStyle = y % 12 === 0 ? 'rgba(60, 44, 44, 0.25)' : 'rgba(175, 165, 158, 0.14)';
    ctxBS.fillRect(0, y, 128, 3);
  }
  // Dried crimson spatters & chest scars
  ctxBS.fillStyle = 'rgba(116, 18, 22, 0.56)';
  ctxBS.fillRect(20, 28, 34, 26);
  ctxBS.fillRect(68, 56, 40, 34);
  ctxBS.fillRect(36, 86, 24, 30);
  ctxBS.fillStyle = 'rgba(42, 10, 12, 0.5)';
  ctxBS.fillRect(58, 16, 12, 88);
  applyPixelGrime(ctxBS, 401, 28, 2);

  // 10. Blind Face (eyeless stitched pale skin membrane + vertical crimson toothed maw)
  const [cBlindFace, ctxBF] = makePixelCanvas(128);
  ctxBF.fillStyle = '#998f88';
  ctxBF.fillRect(0, 0, 128, 128);
  // Eyeless brow scar sutures (horizontal suture scars where eyes would be)
  ctxBF.fillStyle = '#3b1c1f';
  ctxBF.fillRect(18, 36, 92, 6);
  ctxBF.fillStyle = '#180c0d';
  for (let sx = 24; sx <= 100; sx += 12) {
    ctxBF.fillRect(sx, 28, 4, 22);
  }
  // Vertical split bloody maw
  ctxBF.fillStyle = '#520b12';
  ctxBF.fillRect(42, 54, 44, 68);
  ctxBF.fillStyle = '#140305';
  ctxBF.fillRect(50, 60, 28, 56);
  // Sideways/vertical jagged ivory teeth lining the split jaw
  ctxBF.fillStyle = '#dcd4be';
  for (let ty = 62; ty <= 108; ty += 9) {
    ctxBF.fillRect(46, ty, 9, 5);
    ctxBF.fillRect(73, ty + 2, 9, 5);
  }
  // Blood smears around maw
  ctxBF.fillStyle = 'rgba(138, 16, 22, 0.65)';
  ctxBF.fillRect(32, 64, 12, 50);
  ctxBF.fillRect(84, 64, 12, 50);
  applyPixelGrime(ctxBF, 402, 24, 2);

  // 11. Survivor Jacket (early-2000s retro college windbreaker/hoodie)
  const [cSurvJack, ctxSJ] = makePixelCanvas(128);
  ctxSJ.fillStyle = '#2e5163';
  ctxSJ.fillRect(0, 0, 128, 128);
  // Retro cream & amber chest chevron band
  ctxSJ.fillStyle = '#cfd6cc';
  ctxSJ.fillRect(0, 32, 128, 16);
  ctxSJ.fillStyle = '#d49a3a';
  ctxSJ.fillRect(0, 48, 128, 6);
  // Central zipper & pockets
  ctxSJ.fillStyle = '#1b2d38';
  ctxSJ.fillRect(61, 0, 6, 128);
  ctxSJ.fillStyle = '#223e4d';
  ctxSJ.fillRect(14, 78, 34, 26);
  ctxSJ.fillRect(80, 78, 34, 26);
  // Elastic cuff ribbing
  ctxSJ.fillStyle = '#1b2c36';
  ctxSJ.fillRect(0, 114, 128, 14);
  applyPixelGrime(ctxSJ, 501, 14, 2);

  // 12. Survivor Face (clear retro PS1 student face)
  const [cSurvFace, ctxSF] = makePixelCanvas(128);
  ctxSF.fillStyle = '#d7b89c';
  ctxSF.fillRect(0, 0, 128, 128);
  // Soft shading under hair & jaw
  ctxSF.fillStyle = '#bc9a7e';
  ctxSF.fillRect(0, 0, 128, 22);
  ctxSF.fillRect(0, 108, 128, 20);
  // Eyebrows
  ctxSF.fillStyle = '#261e1a';
  ctxSF.fillRect(26, 36, 26, 6);
  ctxSF.fillRect(76, 36, 26, 6);
  // Eyes
  ctxSF.fillStyle = '#f2eee8';
  ctxSF.fillRect(28, 48, 22, 12);
  ctxSF.fillRect(78, 48, 22, 12);
  ctxSF.fillStyle = '#1a1a22';
  ctxSF.fillRect(36, 50, 10, 10);
  ctxSF.fillRect(82, 50, 10, 10);
  // Subtle nose & tense mouth
  ctxSF.fillStyle = '#b48d72';
  ctxSF.fillRect(60, 62, 8, 18);
  ctxSF.fillStyle = '#8b5d4e';
  ctxSF.fillRect(48, 92, 32, 6);
  applyPixelGrime(ctxSF, 502, 10, 2);

  // 13. Survivor Jeans
  const [cSurvJeans, ctxSJe] = makePixelCanvas(128);
  ctxSJe.fillStyle = '#24303e';
  ctxSJe.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 4) {
    ctxSJe.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
    ctxSJe.fillRect(0, y, 128, 2);
  }
  ctxSJe.fillStyle = '#324254';
  ctxSJe.fillRect(16, 48, 96, 22);
  applyPixelGrime(ctxSJe, 503, 18, 2);

  // 14. Minion Jacket (corrupted dark dorm hoodie with creeping shadow veins)
  const [cMinJack, ctxMJ] = makePixelCanvas(128);
  ctxMJ.fillStyle = '#2b2430';
  ctxMJ.fillRect(0, 0, 128, 128);
  ctxMJ.fillStyle = '#534c59';
  ctxMJ.fillRect(0, 34, 128, 12);
  ctxMJ.fillStyle = '#120a10';
  ctxMJ.fillRect(58, 0, 12, 128);
  // Creeping dark shadow rot & crimson streaks
  ctxMJ.fillStyle = 'rgba(130, 22, 38, 0.45)';
  ctxMJ.fillRect(18, 20, 22, 64);
  ctxMJ.fillRect(88, 38, 24, 58);
  applyPixelGrime(ctxMJ, 601, 24, 2);

  // 15. Minion Face (corrupted ashen grey-blue skin + dark veins + hollow eye sockets)
  const [cMinFace, ctxMnF] = makePixelCanvas(128);
  ctxMnF.fillStyle = '#a2abb2';
  ctxMnF.fillRect(0, 0, 128, 128);
  // Dark veins creeping from temples
  ctxMnF.fillStyle = '#2d1c26';
  ctxMnF.fillRect(8, 20, 18, 4);
  ctxMnF.fillRect(20, 24, 6, 18);
  ctxMnF.fillRect(102, 22, 18, 4);
  ctxMnF.fillRect(98, 26, 6, 18);
  // Hollow sockets & slack dark mouth
  ctxMnF.fillStyle = '#12080c';
  ctxMnF.fillRect(26, 42, 26, 18);
  ctxMnF.fillRect(76, 42, 26, 18);
  ctxMnF.fillStyle = '#24151c';
  ctxMnF.fillRect(42, 88, 44, 14);
  applyPixelGrime(ctxMnF, 602, 22, 2);

  // 16. Rust Metal (keys, chains, breaker knife, flashlight body)
  const [cRust, ctxRM] = makePixelCanvas(128);
  ctxRM.fillStyle = '#363c42';
  ctxRM.fillRect(0, 0, 128, 128);
  ctxRM.fillStyle = '#753d22';
  ctxRM.fillRect(12, 14, 38, 28);
  ctxRM.fillRect(70, 54, 44, 36);
  ctxRM.fillRect(24, 88, 40, 26);
  ctxRM.fillStyle = '#212529';
  for (let y = 0; y < 128; y += 16) {
    ctxRM.fillRect(0, y, 128, 3);
  }
  applyPixelGrime(ctxRM, 701, 30, 2);

  // 17. Yellow Attendance / Dorm Seal Paper (for Warden's face slip)
  const [cSeal, ctxSeal] = makePixelCanvas(128);
  ctxSeal.fillStyle = '#d4bd74';
  ctxSeal.fillRect(0, 0, 128, 128);
  ctxSeal.strokeStyle = '#7d201c';
  ctxSeal.lineWidth = 6;
  ctxSeal.strokeRect(8, 8, 112, 112);
  // Stylized red calligraphy / stamp marks ("封 / 404")
  ctxSeal.fillStyle = '#8b1e1a';
  ctxSeal.fillRect(58, 20, 12, 84);
  ctxSeal.fillRect(28, 34, 72, 10);
  ctxSeal.fillRect(34, 62, 60, 10);
  ctxSeal.fillRect(26, 88, 76, 10);
  applyPixelGrime(ctxSeal, 702, 22, 2);

  const pack: Omit<CharacterTexturePack, 'dispose'> = {
    wardenCoat: toCrispPixelTexture(cWardenCoat),
    wardenFace: toCrispPixelTexture(cWardenFace),
    wardenCap: toCrispPixelTexture(cWardenCap),
    mimicUniform: toCrispPixelTexture(cMimicUni),
    mimicFace: toCrispPixelTexture(cMimicFace),
    wraithFace: toCrispPixelTexture(cWraithFace),
    wraithGown: toCrispPixelTexture(cWraithGown),
    wraithHair: toCrispPixelTexture(cWraithHair),
    blindSkin: toCrispPixelTexture(cBlindSkin),
    blindFace: toCrispPixelTexture(cBlindFace),
    survivorJacket: toCrispPixelTexture(cSurvJack),
    survivorFace: toCrispPixelTexture(cSurvFace),
    survivorJeans: toCrispPixelTexture(cSurvJeans),
    minionJacket: toCrispPixelTexture(cMinJack),
    minionFace: toCrispPixelTexture(cMinFace),
    rustMetal: toCrispPixelTexture(cRust),
    talismanPaper: toCrispPixelTexture(cSeal),
  };

  return {
    ...pack,
    dispose: () => {
      for (const tex of Object.values(pack)) {
        tex.dispose();
      }
    },
  };
}
