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
  // V2 Campus Expansion textures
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
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRetroTexturePack(): TexturePack {
  // 1. Old Chinese dorm wall
  const [c1, ctx1] = makeCanvas(64, 64);
  ctx1.fillStyle = '#8b8a7a';
  ctx1.fillRect(0, 0, 64, 34);
  ctx1.fillStyle = '#2d4638';
  ctx1.fillRect(0, 34, 64, 30);
  ctx1.fillStyle = '#1b2b22';
  ctx1.fillRect(0, 33, 64, 2);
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

  // 3. Dark scratched dorm wood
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

  // 9. Campus outer perimeter weathered brick/concrete wall
  const [c9, ctx9] = makeCanvas(64, 64);
  ctx9.fillStyle = '#484a4d';
  ctx9.fillRect(0, 0, 64, 64);
  ctx9.fillStyle = '#2f3235';
  for (let y = 0; y < 64; y += 12) {
    ctx9.fillRect(0, y, 64, 2);
  }
  ctx9.fillStyle = 'rgba(24, 48, 30, 0.35)';
  ctx9.fillRect(0, 46, 64, 18);
  addGrimeNoise(ctx9, 64, 64, 30);

  // 10. Wet midnight courtyard asphalt
  const [c10, ctx10] = makeCanvas(64, 64);
  ctx10.fillStyle = '#1e232a';
  ctx10.fillRect(0, 0, 64, 64);
  ctx10.strokeStyle = '#12161c';
  ctx10.beginPath();
  ctx10.moveTo(4, 12);
  ctx10.lineTo(28, 30);
  ctx10.lineTo(54, 22);
  ctx10.stroke();
  addGrimeNoise(ctx10, 64, 64, 28);

  // 11. Abandoned teaching building eerie pale-green wall
  const [c11, ctx11] = makeCanvas(64, 64);
  ctx11.fillStyle = '#75827b';
  ctx11.fillRect(0, 0, 64, 36);
  ctx11.fillStyle = '#263f3c';
  ctx11.fillRect(0, 36, 64, 28);
  ctx11.fillStyle = '#162825';
  ctx11.fillRect(0, 35, 64, 2);
  addGrimeNoise(ctx11, 64, 64, 26);

  // 12. Classroom chalkboard
  const [c12, ctx12] = makeCanvas(64, 64);
  ctx12.fillStyle = '#1c3329';
  ctx12.fillRect(0, 0, 64, 64);
  ctx12.strokeStyle = '#4e3824';
  ctx12.lineWidth = 4;
  ctx12.strokeRect(2, 2, 60, 60);
  addGrimeNoise(ctx12, 64, 64, 16);

  // 13. Canteen & Bathhouse damp ceramic tile
  const [c13, ctx13] = makeCanvas(64, 64);
  ctx13.fillStyle = '#738e91';
  ctx13.fillRect(0, 0, 64, 64);
  ctx13.strokeStyle = '#33484b';
  for (let i = 0; i <= 64; i += 16) {
    ctx13.beginPath();
    ctx13.moveTo(i, 0);
    ctx13.lineTo(i, 64);
    ctx13.stroke();
    ctx13.beginPath();
    ctx13.moveTo(0, i);
    ctx13.lineTo(64, i);
    ctx13.stroke();
  }
  ctx13.fillStyle = 'rgba(20, 36, 40, 0.35)';
  ctx13.fillRect(0, 48, 64, 16);
  addGrimeNoise(ctx13, 64, 64, 24);

  // 14. B1 corroded rust boiler metal
  const [c14, ctx14] = makeCanvas(64, 64);
  ctx14.fillStyle = '#4a2b22';
  ctx14.fillRect(0, 0, 64, 64);
  ctx14.fillStyle = '#2d1a14';
  ctx14.fillRect(0, 28, 64, 6);
  ctx14.fillStyle = '#6c3b28';
  ctx14.fillRect(10, 8, 18, 16);
  ctx14.fillRect(38, 40, 20, 14);
  addGrimeNoise(ctx14, 64, 64, 34);

  // 15. Skybridge wire-reinforced foggy glass
  const [c15, ctx15] = makeCanvas(64, 64);
  ctx15.fillStyle = '#355059';
  ctx15.fillRect(0, 0, 64, 64);
  ctx15.strokeStyle = '#1b2c32';
  ctx15.lineWidth = 2;
  ctx15.strokeRect(2, 2, 60, 60);
  ctx15.beginPath();
  ctx15.moveTo(32, 0);
  ctx15.lineTo(32, 64);
  ctx15.stroke();
  addGrimeNoise(ctx15, 64, 64, 16);

  // 16. Scratched school desk / canteen table wood
  const [c16, ctx16] = makeCanvas(64, 64);
  ctx16.fillStyle = '#6a4d32';
  ctx16.fillRect(0, 0, 64, 64);
  ctx16.fillStyle = '#4b341e';
  ctx16.fillRect(0, 56, 64, 8);
  addGrimeNoise(ctx16, 64, 64, 24);

  // 17. Dark midnight pine hedge
  const [c17, ctx17] = makeCanvas(64, 64);
  ctx17.fillStyle = '#182b1d';
  ctx17.fillRect(0, 0, 64, 64);
  ctx17.fillStyle = '#0f1c13';
  for (let i = 0; i < 40; i++) {
    ctx17.fillRect((i * 19) % 60, (i * 29) % 60, 5, 5);
  }
  addGrimeNoise(ctx17, 64, 64, 26);

  // 18. Teaching floor
  const [c18, ctx18] = makeCanvas(64, 64);
  ctx18.fillStyle = '#434945';
  ctx18.fillRect(0, 0, 64, 64);
  ctx18.strokeStyle = '#2d3330';
  ctx18.strokeRect(0, 0, 32, 32);
  addGrimeNoise(ctx18, 64, 64, 28);

  // 19. Bathhouse & canteen wet tile floor
  const [c19, ctx19] = makeCanvas(64, 64);
  ctx19.fillStyle = '#4e6165';
  ctx19.fillRect(0, 0, 64, 64);
  ctx19.strokeStyle = '#2a373a';
  ctx19.strokeRect(0, 0, 32, 32);
  ctx19.strokeRect(32, 32, 32, 32);
  addGrimeNoise(ctx19, 64, 64, 26);

  // 20. B1 steel grating floor
  const [c20, ctx20] = makeCanvas(64, 64);
  ctx20.fillStyle = '#2c221e';
  ctx20.fillRect(0, 0, 64, 64);
  ctx20.strokeStyle = '#4b362d';
  for (let i = 0; i <= 64; i += 8) {
    ctx20.beginPath();
    ctx20.moveTo(i, 0);
    ctx20.lineTo(i, 64);
    ctx20.stroke();
    ctx20.beginPath();
    ctx20.moveTo(0, i);
    ctx20.lineTo(64, i);
    ctx20.stroke();
  }
  addGrimeNoise(ctx20, 64, 64, 20);

  // 21. Skybridge walkway floor
  const [c21, ctx21] = makeCanvas(64, 64);
  ctx21.fillStyle = '#33444b';
  ctx21.fillRect(0, 0, 64, 64);
  ctx21.strokeStyle = '#1f2b30';
  ctx21.strokeRect(2, 2, 60, 60);
  addGrimeNoise(ctx21, 64, 64, 18);

  return {
    concreteWall: toRetroTexture(c1, 1, 1),
    washroomTile: toRetroTexture(c2, 2, 1),
    darkWood: toRetroTexture(c3, 1, 1),
    rustyIron: toRetroTexture(c4, 1, 1),
    blood404Wall: toRetroTexture(c5, 1, 1),
    stairConcrete: toRetroTexture(c6, 1, 1),
    dormFloor: toRetroTexture(c7, 16, 12),
    ceiling: toRetroTexture(c8, 12, 10),
    campusWall: toRetroTexture(c9, 3, 1),
    asphalt: toRetroTexture(c10, 28, 24),
    teachingWall: toRetroTexture(c11, 1, 1),
    blackboard: toRetroTexture(c12, 1, 1),
    canteenTile: toRetroTexture(c13, 2, 1),
    boilerRust: toRetroTexture(c14, 2, 1),
    glassBridge: toRetroTexture(c15, 2, 1),
    woodDesk: toRetroTexture(c16, 1, 1),
    hedge: toRetroTexture(c17, 1, 1),
    teachingFloor: toRetroTexture(c18, 16, 8),
    tileFloor: toRetroTexture(c19, 10, 14),
    boilerFloor: toRetroTexture(c20, 12, 12),
    glassFloor: toRetroTexture(c21, 2, 6),
  };
}
