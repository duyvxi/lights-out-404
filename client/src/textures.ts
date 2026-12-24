import * as THREE from 'three';

function makeCanvas(w = 64, h = 64): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function toRetroTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addGrimeNoise(ctx: CanvasRenderingContext2D, w: number, h: number, intensity = 22): void {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * intensity;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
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
}

export function createRetroTexturePack(): TexturePack {
  // 1. Old Chinese dorm wall: peeling cream top + dark institutional green dado bottom
  const [c1, ctx1] = makeCanvas(64, 64);
  ctx1.fillStyle = '#8b8a7a';
  ctx1.fillRect(0, 0, 64, 34);
  ctx1.fillStyle = '#2d4638';
  ctx1.fillRect(0, 34, 64, 30);
  ctx1.fillStyle = '#1b2b22';
  ctx1.fillRect(0, 33, 64, 2);
  // Water stains
  ctx1.fillStyle = 'rgba(30, 24, 18, 0.35)';
  ctx1.fillRect(10, 0, 6, 48);
  ctx1.fillRect(46, 8, 4, 40);
  addGrimeNoise(ctx1, 64, 64, 28);

  // 2. Yellowed cracked washroom tiles
  const [c2, ctx2] = makeCanvas(64, 64);
  ctx2.fillStyle = '#7e8474';
  ctx2.fillRect(0, 0, 64, 64);
  ctx2.strokeStyle = '#2a3028';
  ctx2.lineWidth = 1;
  for (let x = 0; x <= 64; x += 16) {
    ctx2.beginPath();
    ctx2.moveTo(x, 0);
    ctx2.lineTo(x, 64);
    ctx2.stroke();
  }
  for (let y = 0; y <= 64; y += 16) {
    ctx2.beginPath();
    ctx2.moveTo(0, y);
    ctx2.lineTo(64, y);
    ctx2.stroke();
  }
  ctx2.fillStyle = 'rgba(40, 32, 16, 0.38)';
  ctx2.fillRect(0, 44, 64, 20);
  addGrimeNoise(ctx2, 64, 64, 24);

  // 3. Dark scratched dorm wood door / wardrobe
  const [c3, ctx3] = makeCanvas(64, 64);
  ctx3.fillStyle = '#4a3222';
  ctx3.fillRect(0, 0, 64, 64);
  ctx3.strokeStyle = '#28180e';
  ctx3.lineWidth = 2;
  ctx3.strokeRect(4, 4, 56, 56);
  ctx3.strokeRect(10, 10, 44, 22);
  ctx3.strokeRect(10, 36, 44, 18);
  addGrimeNoise(ctx3, 64, 64, 22);

  // 4. Rusty iron shutter / gate
  const [c4, ctx4] = makeCanvas(64, 64);
  ctx4.fillStyle = '#33393e';
  ctx4.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    ctx4.fillStyle = y % 16 === 0 ? '#24292d' : '#3d444a';
    ctx4.fillRect(0, y, 64, 4);
  }
  ctx4.fillStyle = 'rgba(110, 48, 22, 0.38)';
  ctx4.fillRect(8, 12, 18, 26);
  ctx4.fillRect(42, 30, 14, 22);
  addGrimeNoise(ctx4, 64, 64, 26);

  // 5. Blood-stained 404 dorm wall
  const [c5, ctx5] = makeCanvas(64, 64);
  ctx5.drawImage(c1, 0, 0);
  ctx5.fillStyle = 'rgba(130, 12, 18, 0.72)';
  ctx5.font = 'bold 20px monospace';
  ctx5.fillText('404', 12, 26);
  ctx5.fillRect(20, 28, 3, 24);
  ctx5.fillRect(38, 26, 2, 18);
  addGrimeNoise(ctx5, 64, 64, 20);

  // 6. Stair concrete
  const [c6, ctx6] = makeCanvas(64, 64);
  ctx6.fillStyle = '#565a57';
  ctx6.fillRect(0, 0, 64, 64);
  ctx6.fillStyle = '#3a3e3b';
  ctx6.fillRect(0, 48, 64, 16);
  addGrimeNoise(ctx6, 64, 64, 30);

  // 7. Old terrazzo concrete floor
  const [c7, ctx7] = makeCanvas(64, 64);
  ctx7.fillStyle = '#3b3e3b';
  ctx7.fillRect(0, 0, 64, 64);
  ctx7.strokeStyle = '#252725';
  ctx7.strokeRect(0, 0, 32, 32);
  ctx7.strokeRect(32, 32, 32, 32);
  addGrimeNoise(ctx7, 64, 64, 34);

  // 8. Stained concrete ceiling
  const [c8, ctx8] = makeCanvas(64, 64);
  ctx8.fillStyle = '#2a2d2b';
  ctx8.fillRect(0, 0, 64, 64);
  addGrimeNoise(ctx8, 64, 64, 24);

  return {
    concreteWall: toRetroTexture(c1, 1, 1),
    washroomTile: toRetroTexture(c2, 2, 1),
    darkWood: toRetroTexture(c3, 1, 1),
    rustyIron: toRetroTexture(c4, 1, 1),
    blood404Wall: toRetroTexture(c5, 1, 1),
    stairConcrete: toRetroTexture(c6, 1, 1),
    dormFloor: toRetroTexture(c7, 16, 12),
    ceiling: toRetroTexture(c8, 12, 10),
  };
}
