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
  blindUniform: THREE.CanvasTexture;
  blindFace: THREE.CanvasTexture;
  survivorJacket: THREE.CanvasTexture;
  survivorFace: THREE.CanvasTexture;
  survivorJeans: THREE.CanvasTexture;
  minionJacket: THREE.CanvasTexture;
  minionFace: THREE.CanvasTexture;
  rustMetal: THREE.CanvasTexture;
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

  ctx.fillStyle = '#191e24';
  ctx.fillRect(0, 0, 512, 512);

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

  ctx.fillStyle = '#0e1316';
  ctx.fillRect(0, 0, 512, 42);
  ctx.fillStyle = '#9ee8a6';
  ctx.font = 'bold 16px "Consolas", "Courier New", monospace';
  ctx.fillText('CAM-04 // ENTITY HEIGHT CALIBRATION WALL', 18, 27);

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
  // 1. Warden Coat (worn faded 1990s Chinese dorm warden cotton jacket, mildew & damp collar)
  const [cWardenCoat, ctxWC] = makePixelCanvas(128);
  ctxWC.fillStyle = '#202b38';
  ctxWC.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 4) {
    ctxWC.fillStyle = x % 8 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.07)';
    ctxWC.fillRect(x, 0, 2, 128);
  }
  // Worn unbuttoned inner shirt & faded tie/collar shadow
  ctxWC.fillStyle = '#9b9687';
  ctxWC.fillRect(52, 0, 24, 22);
  ctxWC.fillStyle = '#151d28';
  ctxWC.fillRect(58, 18, 12, 110);
  // Subtle single-row tarnished buttons
  for (let row = 0; row < 5; row++) {
    const by = 28 + row * 19;
    ctxWC.fillStyle = '#7e6a40';
    ctxWC.fillRect(61, by, 6, 6);
    ctxWC.fillStyle = '#b69f6a';
    ctxWC.fillRect(62, by + 1, 2, 2);
  }
  // Chest pocket & faded cloth dorm security patch
  ctxWC.fillStyle = '#17202b';
  ctxWC.fillRect(16, 26, 26, 20);
  ctxWC.fillRect(86, 26, 26, 20);
  ctxWC.fillStyle = '#6f2929';
  ctxWC.fillRect(20, 22, 18, 6);
  // Damp mildew & rust grime near bottom hem
  ctxWC.fillStyle = 'rgba(54, 42, 28, 0.42)';
  ctxWC.fillRect(0, 98, 128, 30);
  ctxWC.fillStyle = 'rgba(28, 36, 30, 0.35)';
  ctxWC.fillRect(14, 86, 32, 28);
  applyPixelGrime(ctxWC, 101, 22, 2);

  // 2. Warden Face (UNCANNY VALLEY: bloated pale elder corpse face + bloodshot staring white eyes + pinpoint pupils + ear-to-ear stiff grin)
  const [cWardenFace, ctxWF] = makePixelCanvas(128);
  ctxWF.fillStyle = '#ccc5b7';
  ctxWF.fillRect(0, 0, 128, 128);
  // Pale forehead wrinkles & sunken tired grey-purple eye bags
  ctxWF.fillStyle = '#9c9487';
  ctxWF.fillRect(18, 12, 92, 4);
  ctxWF.fillRect(24, 20, 80, 3);
  ctxWF.fillStyle = '#7b7274';
  ctxWF.fillRect(16, 54, 38, 12);
  ctxWF.fillRect(74, 54, 38, 12);
  // Deep gaunt nasolabial smile folds carving cheeks
  ctxWF.fillStyle = '#8b8276';
  ctxWF.fillRect(14, 68, 8, 36);
  ctxWF.fillRect(106, 68, 8, 36);
  ctxWF.fillRect(8, 34, 10, 56);
  ctxWF.fillRect(110, 34, 10, 56);
  // Wide unblinking human eyes: dark lid rim + stark bloodshot white sclera + TINY staring black pinpoint pupils!
  ctxWF.fillStyle = '#2b2022';
  ctxWF.fillRect(20, 32, 34, 24);
  ctxWF.fillRect(74, 32, 34, 24);
  ctxWF.fillStyle = '#f2ede4';
  ctxWF.fillRect(23, 35, 28, 18);
  ctxWF.fillRect(77, 35, 28, 18);
  // Subtle bloodshot capillaries at sclera corners
  ctxWF.fillStyle = 'rgba(155, 34, 38, 0.55)';
  ctxWF.fillRect(23, 42, 6, 4);
  ctxWF.fillRect(46, 41, 5, 4);
  ctxWF.fillRect(77, 42, 5, 4);
  ctxWF.fillRect(99, 41, 6, 4);
  // Tiny lifeless staring pinpoint pupils
  ctxWF.fillStyle = '#080708';
  ctxWF.fillRect(35, 42, 5, 5);
  ctxWF.fillRect(88, 42, 5, 5);
  // Pale pinched elder nose shadow
  ctxWF.fillStyle = '#8c8376';
  ctxWF.fillRect(58, 52, 12, 20);
  ctxWF.fillStyle = '#4c453e';
  ctxWF.fillRect(56, 68, 5, 4);
  ctxWF.fillRect(67, 68, 5, 4);
  // Rigid ear-to-ear frozen uncanny smile curving UP toward cheekbones
  ctxWF.fillStyle = '#240f12';
  ctxWF.fillRect(18, 84, 92, 22);
  ctxWF.fillRect(12, 78, 10, 14);
  ctxWF.fillRect(106, 78, 10, 14);
  // Stretched pale gums + rigid clenched yellowed human teeth
  ctxWF.fillStyle = '#5c262b';
  ctxWF.fillRect(22, 86, 84, 18);
  ctxWF.fillStyle = '#dfd5b8';
  for (let tx = 24; tx <= 98; tx += 7) {
    ctxWF.fillRect(tx, 87, 5, 8);
    ctxWF.fillRect(tx, 96, 5, 7);
  }
  // Thin dark horizontal bite line between clenched teeth
  ctxWF.fillStyle = '#1b0b0c';
  ctxWF.fillRect(22, 95, 84, 2);
  applyPixelGrime(ctxWF, 102, 18, 2);

  // 3. Warden Cap (faded weathered navy peaked cap)
  const [cWardenCap, ctxWCap] = makePixelCanvas(128);
  ctxWCap.fillStyle = '#1b2432';
  ctxWCap.fillRect(0, 0, 128, 128);
  ctxWCap.fillStyle = '#11161f';
  ctxWCap.fillRect(0, 96, 128, 32);
  ctxWCap.fillStyle = '#6f5f3b';
  ctxWCap.fillRect(0, 90, 128, 6);
  ctxWCap.fillStyle = '#75342d';
  ctxWCap.fillRect(56, 50, 16, 16);
  applyPixelGrime(ctxWCap, 103, 20, 2);

  // 4. Mimic Uniform (PRESERVED — user praised 404 Mimic!)
  const [cMimicUni, ctxMU] = makePixelCanvas(128);
  ctxMU.fillStyle = '#404b56';
  ctxMU.fillRect(0, 0, 128, 128);
  ctxMU.fillStyle = '#9ca29a';
  ctxMU.fillRect(0, 26, 128, 12);
  ctxMU.fillStyle = '#252d36';
  ctxMU.fillRect(60, 0, 8, 128);
  ctxMU.fillStyle = 'rgba(78, 16, 20, 0.65)';
  ctxMU.fillRect(46, 14, 36, 48);
  ctxMU.fillRect(54, 62, 18, 34);
  ctxMU.fillStyle = 'rgba(20, 14, 16, 0.55)';
  ctxMU.fillRect(16, 78, 32, 42);
  ctxMU.fillRect(86, 66, 28, 50);
  applyPixelGrime(ctxMU, 201, 26, 2);

  // 5. Mimic Face (PRESERVED — user praised 404 Mimic!)
  const [cMimicFace, ctxMF] = makePixelCanvas(128);
  ctxMF.fillStyle = '#c4b8a6';
  ctxMF.fillRect(0, 0, 128, 128);
  ctxMF.fillStyle = '#8d7f6e';
  ctxMF.fillRect(8, 22, 22, 68);
  ctxMF.fillRect(98, 22, 22, 68);
  ctxMF.fillStyle = '#090708';
  ctxMF.fillRect(22, 22, 34, 24);
  ctxMF.fillRect(72, 34, 32, 20);
  ctxMF.fillStyle = '#e8e4d8';
  ctxMF.fillRect(26, 26, 26, 16);
  ctxMF.fillRect(76, 38, 24, 12);
  ctxMF.fillStyle = '#060506';
  ctxMF.fillRect(36, 32, 6, 6);
  ctxMF.fillRect(85, 42, 6, 6);
  ctxMF.fillStyle = '#180507';
  ctxMF.fillRect(24, 66, 80, 48);
  ctxMF.fillStyle = '#4c0d14';
  ctxMF.fillRect(28, 70, 72, 40);
  ctxMF.fillStyle = '#0c0304';
  ctxMF.fillRect(34, 78, 60, 24);
  ctxMF.fillStyle = '#dfd8c2';
  for (let x = 28; x <= 92; x += 8) {
    ctxMF.fillRect(x, 70, 5, 10 + (x % 3) * 2);
    ctxMF.fillRect(x + 2, 98, 5, 10);
  }
  ctxMF.fillStyle = 'rgba(130, 18, 24, 0.72)';
  ctxMF.fillRect(18, 62, 10, 18);
  ctxMF.fillRect(100, 60, 10, 20);
  applyPixelGrime(ctxMF, 202, 22, 2);

  // 6. Wraith Face (UNCANNY VALLEY: wet hair masks upper face completely -> bloated dead-white lower face with extreme rigid torn-upward grin!)
  const [cWraithFace, ctxWrF] = makePixelCanvas(128);
  // Bloated drowned corpse-white lower face
  ctxWrF.fillStyle = '#cdd6d4';
  ctxWrF.fillRect(0, 0, 128, 128);
  // Dark shadow under overhanging wet hair curtains (upper 52% completely shrouded in dark wet hair shadow — NO eyes!)
  ctxWrF.fillStyle = '#101417';
  ctxWrF.fillRect(0, 0, 128, 60);
  // Clumped jagged wet hair fringe overhanging brow/nose
  const wfRng = mulberry32(309);
  for (let x = 0; x < 128; x += 4) {
    const drop = 58 + Math.floor(wfRng() * 18);
    ctxWrF.fillStyle = x % 8 === 0 ? '#090c0f' : '#181e24';
    ctxWrF.fillRect(x, 0, 4, drop);
  }
  // Bloated pale bruised lower cheeks
  ctxWrF.fillStyle = '#9aa8aa';
  ctxWrF.fillRect(4, 74, 14, 48);
  ctxWrF.fillRect(110, 74, 14, 48);
  // Extreme rigid upward-curved torn grin across the entire lower face!
  ctxWrF.fillStyle = '#1d131a';
  ctxWrF.fillRect(14, 86, 100, 26);
  // Upward-hooked cheek smile tears climbing right into the wet hair shadow!
  ctxWrF.fillRect(8, 72, 10, 22);
  ctxWrF.fillRect(110, 72, 10, 22);
  ctxWrF.fillStyle = '#471c26';
  ctxWrF.fillRect(18, 88, 92, 22);
  // Gleaming tight dead-white teeth stretched wide across the frozen grin
  ctxWrF.fillStyle = '#e7ece8';
  for (let tx = 18; tx <= 104; tx += 7) {
    ctxWrF.fillRect(tx, 90, 5, 9);
    ctxWrF.fillRect(tx, 101, 5, 8);
  }
  ctxWrF.fillStyle = '#120b10';
  ctxWrF.fillRect(18, 99, 92, 2);
  // Subtle drowned bluish discoloration under chin
  ctxWrF.fillStyle = 'rgba(56, 70, 82, 0.35)';
  ctxWrF.fillRect(0, 114, 128, 14);
  applyPixelGrime(ctxWrF, 301, 16, 2);

  // 7. Wraith Gown (waterlogged clinging grey-white old dorm nightgown)
  const [cWraithGown, ctxWrG] = makePixelCanvas(128);
  ctxWrG.fillStyle = '#a2acab';
  ctxWrG.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 6) {
    ctxWrG.fillStyle = x % 12 === 0 ? 'rgba(30,40,46,0.24)' : 'rgba(215,225,228,0.12)';
    ctxWrG.fillRect(x, 0, 3, 128);
  }
  // Heavy dark wet water absorption from hem upward
  ctxWrG.fillStyle = 'rgba(22, 30, 34, 0.45)';
  ctxWrG.fillRect(0, 74, 128, 54);
  ctxWrG.fillStyle = 'rgba(14, 20, 24, 0.58)';
  ctxWrG.fillRect(0, 100, 128, 28);
  ctxWrG.fillStyle = 'rgba(40, 48, 44, 0.38)';
  ctxWrG.fillRect(24, 28, 28, 42);
  ctxWrG.fillRect(76, 44, 30, 38);
  applyPixelGrime(ctxWrG, 302, 22, 2);

  // 8. Wraith Hair (dense heavy clumped wet black hair curtains)
  const [cWraithHair, ctxWrH] = makePixelCanvas(128);
  ctxWrH.clearRect(0, 0, 128, 128);
  const hairRng = mulberry32(303);
  for (let x = 0; x < 128; x += 4) {
    const strandLen = 104 + Math.floor(hairRng() * 24);
    ctxWrH.fillStyle = hairRng() > 0.3 ? '#080a0d' : '#141a20';
    ctxWrH.fillRect(x, 0, 4, strandLen);
    if (hairRng() > 0.7) {
      ctxWrH.fillStyle = '#222b33';
      ctxWrH.fillRect(x + 1, 6, 1, strandLen - 18);
    }
  }
  applyPixelGrime(ctxWrH, 304, 12, 2, true);

  // 9. Blind Skin (gaunt bruised dead-pale human skin for elongated neck/wrists/ankles)
  const [cBlindSkin, ctxBS] = makePixelCanvas(128);
  ctxBS.fillStyle = '#b9b0a3';
  ctxBS.fillRect(0, 0, 128, 128);
  ctxBS.fillStyle = 'rgba(84, 72, 74, 0.32)';
  ctxBS.fillRect(0, 30, 128, 18);
  ctxBS.fillRect(0, 82, 128, 22);
  ctxBS.fillStyle = 'rgba(92, 28, 30, 0.28)';
  ctxBS.fillRect(28, 56, 32, 24);
  applyPixelGrime(ctxBS, 401, 20, 2);

  // 10. Blind Uniform (tattered dirty old Chinese school PE tracksuit stretched over gaunt frame)
  const [cBlindUni, ctxBU] = makePixelCanvas(128);
  ctxBU.fillStyle = '#48505a';
  ctxBU.fillRect(0, 0, 128, 128);
  // Faded dirty white campus PE jacket chest & shoulder stripes
  ctxBU.fillStyle = '#aeb3aa';
  ctxBU.fillRect(0, 18, 128, 18);
  ctxBU.fillStyle = '#2d3540';
  ctxBU.fillRect(60, 0, 8, 128);
  // Grime, mud & faded dark stains from dragging/crawling
  ctxBU.fillStyle = 'rgba(42, 34, 28, 0.52)';
  ctxBU.fillRect(10, 44, 42, 54);
  ctxBU.fillRect(76, 62, 40, 52);
  ctxBU.fillStyle = 'rgba(78, 20, 24, 0.44)';
  ctxBU.fillRect(46, 0, 36, 40);
  // Torn cloth holes showing pale skin beneath
  ctxBU.fillStyle = '#a89f92';
  ctxBU.fillRect(22, 86, 12, 10);
  ctxBU.fillRect(92, 38, 10, 14);
  applyPixelGrime(ctxBU, 405, 26, 2);

  // 11. Blind Face (UNCANNY VALLEY: smooth tight pale skin fused completely shut over deeply sunken eyeless orbits + wide torn mouth slit!)
  const [cBlindFace, ctxBF] = makePixelCanvas(128);
  ctxBF.fillStyle = '#c4bab0';
  ctxBF.fillRect(0, 0, 128, 128);
  // Hollow concave eyeless depressions — smooth stretched skin fused over empty skull sockets (NO eyes!)
  ctxBF.fillStyle = '#998e86';
  ctxBF.fillRect(16, 30, 38, 28);
  ctxBF.fillRect(74, 30, 38, 28);
  ctxBF.fillStyle = '#7e736d';
  ctxBF.fillRect(22, 36, 26, 16);
  ctxBF.fillRect(80, 36, 26, 16);
  // Subtle stretched skin dimple crease where eyelids fused smooth
  ctxBF.fillStyle = '#6b605c';
  ctxBF.fillRect(26, 43, 18, 2);
  ctxBF.fillRect(84, 43, 18, 2);
  // Gaunt sunken cheekbone hollows
  ctxBF.fillStyle = '#958a80';
  ctxBF.fillRect(6, 56, 16, 44);
  ctxBF.fillRect(106, 56, 16, 44);
  // Pinched pale nose bridge & tiny nostrils
  ctxBF.fillStyle = '#a4998e';
  ctxBF.fillRect(58, 52, 12, 22);
  ctxBF.fillStyle = '#534944';
  ctxBF.fillRect(56, 70, 5, 4);
  ctxBF.fillRect(67, 70, 5, 4);
  // Wide razor-thin dark mouth slit torn almost ear-to-ear (clamped shut in idle, splits wide via jawPivot!)
  ctxBF.fillStyle = '#240b0e';
  ctxBF.fillRect(12, 88, 104, 8);
  ctxBF.fillStyle = '#5a1920';
  ctxBF.fillRect(10, 86, 10, 12);
  ctxBF.fillRect(108, 86, 10, 12);
  // Faint clenched teeth peeking through the tight slit
  ctxBF.fillStyle = '#d4ccb8';
  for (let tx = 24; tx <= 98; tx += 8) {
    ctxBF.fillRect(tx, 90, 4, 4);
  }
  applyPixelGrime(ctxBF, 402, 18, 2);

  // 12. Survivor Jacket (PRESERVED!)
  const [cSurvJack, ctxSJ] = makePixelCanvas(128);
  ctxSJ.fillStyle = '#2e5163';
  ctxSJ.fillRect(0, 0, 128, 128);
  ctxSJ.fillStyle = '#cfd6cc';
  ctxSJ.fillRect(0, 32, 128, 16);
  ctxSJ.fillStyle = '#d49a3a';
  ctxSJ.fillRect(0, 48, 128, 6);
  ctxSJ.fillStyle = '#1b2d38';
  ctxSJ.fillRect(61, 0, 6, 128);
  ctxSJ.fillStyle = '#223e4d';
  ctxSJ.fillRect(14, 78, 34, 26);
  ctxSJ.fillRect(80, 78, 34, 26);
  ctxSJ.fillStyle = '#1b2c36';
  ctxSJ.fillRect(0, 114, 128, 14);
  applyPixelGrime(ctxSJ, 501, 14, 2);

  // 13. Survivor Face (PRESERVED!)
  const [cSurvFace, ctxSF] = makePixelCanvas(128);
  ctxSF.fillStyle = '#d7b89c';
  ctxSF.fillRect(0, 0, 128, 128);
  ctxSF.fillStyle = '#bc9a7e';
  ctxSF.fillRect(0, 0, 128, 22);
  ctxSF.fillRect(0, 108, 128, 20);
  ctxSF.fillStyle = '#261e1a';
  ctxSF.fillRect(26, 36, 26, 6);
  ctxSF.fillRect(76, 36, 26, 6);
  ctxSF.fillStyle = '#f2eee8';
  ctxSF.fillRect(28, 48, 22, 12);
  ctxSF.fillRect(78, 48, 22, 12);
  ctxSF.fillStyle = '#1a1a22';
  ctxSF.fillRect(36, 50, 10, 10);
  ctxSF.fillRect(82, 50, 10, 10);
  ctxSF.fillStyle = '#b48d72';
  ctxSF.fillRect(60, 62, 8, 18);
  ctxSF.fillStyle = '#8b5d4e';
  ctxSF.fillRect(48, 92, 32, 6);
  applyPixelGrime(ctxSF, 502, 10, 2);

  // 14. Survivor Jeans (PRESERVED!)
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

  // 15. Minion Jacket (SAME roommate windbreaker silhouette as Survivor, slightly damp & desaturated — familiar roommate Uncanny Valley!)
  const [cMinJack, ctxMJ] = makePixelCanvas(128);
  ctxMJ.fillStyle = '#2c4450';
  ctxMJ.fillRect(0, 0, 128, 128);
  ctxMJ.fillStyle = '#b4bbb0';
  ctxMJ.fillRect(0, 32, 128, 16);
  ctxMJ.fillStyle = '#a8813c';
  ctxMJ.fillRect(0, 48, 128, 6);
  ctxMJ.fillStyle = '#1a2730';
  ctxMJ.fillRect(61, 0, 6, 128);
  ctxMJ.fillStyle = '#213540';
  ctxMJ.fillRect(14, 78, 34, 26);
  ctxMJ.fillRect(80, 78, 34, 26);
  // Subtle damp dirt marks — NO cartoon purple/red aura!
  ctxMJ.fillStyle = 'rgba(34, 30, 26, 0.36)';
  ctxMJ.fillRect(20, 62, 28, 40);
  ctxMJ.fillRect(82, 20, 26, 36);
  applyPixelGrime(ctxMJ, 601, 18, 2);

  // 16. Minion Face (UNCANNY VALLEY: waxy jaundiced corpse-yellow roommate skin + livor spots + huge staring white eyes & dead pinpoint pupils + frozen extreme grin!)
  const [cMinFace, ctxMnF] = makePixelCanvas(128);
  ctxMnF.fillStyle = '#c8c09c';
  ctxMnF.fillRect(0, 0, 128, 128);
  // Corpse livor / pale blotchy cheek & temple shading
  ctxMnF.fillStyle = '#999278';
  ctxMnF.fillRect(0, 0, 128, 18);
  ctxMnF.fillRect(6, 56, 18, 42);
  ctxMnF.fillRect(104, 56, 18, 42);
  ctxMnF.fillStyle = 'rgba(104, 92, 108, 0.36)';
  ctxMnF.fillRect(18, 56, 34, 10);
  ctxMnF.fillRect(76, 56, 34, 10);
  // High arched frozen eyebrows (uncanny manic wide-eyed expression)
  ctxMnF.fillStyle = '#221d1a';
  ctxMnF.fillRect(22, 24, 30, 5);
  ctxMnF.fillRect(76, 24, 30, 5);
  // Wide unblinking stark-white human eyes + tiny dead staring pinpoint pupils!
  ctxMnF.fillStyle = '#251e1e';
  ctxMnF.fillRect(22, 34, 32, 22);
  ctxMnF.fillRect(74, 34, 32, 22);
  ctxMnF.fillStyle = '#f2f0e4';
  ctxMnF.fillRect(25, 37, 26, 16);
  ctxMnF.fillRect(77, 37, 26, 16);
  ctxMnF.fillStyle = '#070607';
  ctxMnF.fillRect(36, 43, 5, 5);
  ctxMnF.fillRect(88, 44, 5, 5);
  // Pinched nose shadow
  ctxMnF.fillStyle = '#9c9374';
  ctxMnF.fillRect(60, 56, 8, 16);
  // Unnaturally wide rigid frozen horror grin stretching across face
  ctxMnF.fillStyle = '#261114';
  ctxMnF.fillRect(20, 84, 88, 22);
  ctxMnF.fillRect(14, 78, 8, 12);
  ctxMnF.fillRect(106, 78, 8, 12);
  ctxMnF.fillStyle = '#5e2328';
  ctxMnF.fillRect(24, 86, 80, 18);
  ctxMnF.fillStyle = '#e4dec6';
  for (let tx = 26; tx <= 96; tx += 7) {
    ctxMnF.fillRect(tx, 87, 5, 8);
    ctxMnF.fillRect(tx, 96, 5, 7);
  }
  ctxMnF.fillStyle = '#1c0c0e';
  ctxMnF.fillRect(24, 95, 80, 2);
  applyPixelGrime(ctxMnF, 602, 16, 2);

  // 17. Rust Metal (keys, chains, breaker iron rod, old metal flashlight body)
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
    blindUniform: toCrispPixelTexture(cBlindUni),
    blindFace: toCrispPixelTexture(cBlindFace),
    survivorJacket: toCrispPixelTexture(cSurvJack),
    survivorFace: toCrispPixelTexture(cSurvFace),
    survivorJeans: toCrispPixelTexture(cSurvJeans),
    minionJacket: toCrispPixelTexture(cMinJack),
    minionFace: toCrispPixelTexture(cMinFace),
    rustMetal: toCrispPixelTexture(cRust),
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
