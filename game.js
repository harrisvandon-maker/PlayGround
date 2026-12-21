import * as THREE from './vendor/three.module.js';

const $ = id => document.getElementById(id);
const clamp = THREE.MathUtils.clamp;
const canvas = $('spaceCanvas');

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */

const weaponTypes = {
  kinetic: { name:'Kinetic array', cost:2, damage:34, color:0x66e0e4, css:'#66e0e4', speed:1.00, tone:430 },
  plasma:  { name:'Plasma lance',  cost:3, damage:48, color:0xb191ff, css:'#b191ff', speed:0.88, tone:300 },
  gravity: { name:'Gravimetric coil', cost:4, damage:40, color:0xe7b56f, css:'#e7b56f', speed:0.76, tone:215 }
};

const BODY_DEFS = [
  { id:'vesper', kind:'player', name:'Vesper', subtitle:'CLASS M · TERRAN', orbit:56, angle:-0.55, dir:1,
    radius:6.2, health:100, color:0x4fc3d4, style:'terran', seed:11,
    palette:['#072b43','#0c4f66','#176a77'] },
  { id:'ares', kind:'enemy', name:'Ares', subtitle:'BARREN', orbit:33, angle:1.55, dir:1,
    radius:3.9, health:100, color:0xe07a5f, style:'rocky', seed:22,
    palette:['#4b211d','#7a3a2e','#a85c46'] },
  { id:'cygnus', kind:'enemy', name:'Cygnus', subtitle:'GAS GIANT', orbit:79, angle:3.10, dir:-1,
    radius:5.8, health:100, color:0x8fa6e8, style:'gas', ring:true, seed:33,
    palette:['#38456f','#6979aa','#a5b2d8'] },
  { id:'nyx', kind:'enemy', name:'Nyx', subtitle:'ICE WORLD', orbit:100, angle:4.90, dir:1,
    radius:3.6, health:100, color:0xb8c9ea, style:'ice', seed:44,
    palette:['#637c9b','#9db5ce','#d8e8f2'] }
];

let bodies = [];
const bodyObjects = new Map();
let weapons = [];
let turrets = [];
let projectiles = [];
let particles = [];
let flashes = [];
let shockwaves = [];
let floatingTexts = [];
let beams = [];

let scrap = 5;
let shields = 2;
let turn = 1;
let phase = 'build';
let selectedWeapon = 'kinetic';
let selectedTarget = 'ares';
let activeWeapon = 0;
let angleOffset = 0;
let launchPower = 18;
let busy = false;
let soundOn = true;
let hoveredId = null;
let shake = 0;
let orbitTween = null;
let gameEpoch = 0;
let toastTimer = 0;

const shotsThisTurn = new Set();

/* ------------------------------------------------------------------ */
/* Renderer / scene                                                    */
/* ------------------------------------------------------------------ */

const renderer = new THREE.WebGLRenderer({ canvas, antialias:true, alpha:true, powerPreference:'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.setClearColor(0x050810, 0);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x050810, 0.0009);

const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1600);
const bodyGroupRoot = new THREE.Group();
scene.add(bodyGroupRoot);

let viewW = 1;
let viewH = 1;
let turretGroup = null;
let sunMesh = null;
let sunFlare = null;
let sunGlowA = null;
let sunGlowB = null;
let starGroup = null;
let beltGroup = null;

const camState = {
  azimuth: 0.62,
  polar: 0.84,
  zoom: 1,
  targetAzimuth: 0.62,
  targetPolar: 0.84,
  targetZoom: 1,
  fit: 220
};

/* ------------------------------------------------------------------ */
/* Shared textures / geometry                                          */
/* ------------------------------------------------------------------ */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.16, 'rgba(255,255,255,.72)');
  grad.addColorStop(0.42, 'rgba(255,255,255,.18)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const glowTexture = makeGlowTexture();
const shotGeometry = new THREE.SphereGeometry(0.34, 12, 12);

function makePlanetTexture(body) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d');
  const rand = mulberry32(body.seed);
  const pal = body.palette;

  const base = g.createLinearGradient(0, 0, 0, 512);
  base.addColorStop(0, pal[0]);
  base.addColorStop(0.48, pal[1]);
  base.addColorStop(1, pal[2]);
  g.fillStyle = base;
  g.fillRect(0, 0, 1024, 512);

  if (body.style === 'gas') {
    for (let i = 0; i < 46; i++) {
      const y = rand() * 512;
      const h = 3 + rand() * 22;
      g.globalAlpha = 0.10 + rand() * 0.22;
      g.fillStyle = pal[Math.floor(rand() * pal.length)];
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= 1024; x += 32) {
        g.lineTo(x, y + Math.sin(x * 0.018 + i * 1.7) * 4 + Math.sin(x * 0.005 + i) * 7);
      }
      g.lineTo(1024, y + h);
      for (let x = 1024; x >= 0; x -= 32) {
        g.lineTo(x, y + h + Math.sin(x * 0.018 + i * 1.7) * 4 + Math.sin(x * 0.005 + i) * 7);
      }
      g.closePath();
      g.fill();
    }
    for (let i = 0; i < 14; i++) {
      g.globalAlpha = 0.10 + rand() * 0.12;
      g.fillStyle = rand() > 0.5 ? '#e8eeff' : '#232c51';
      g.beginPath();
      g.ellipse(rand() * 1024, 80 + rand() * 350, 25 + rand() * 90, 5 + rand() * 14, rand() * 0.3 - 0.15, 0, Math.PI * 2);
      g.fill();
    }
  } else if (body.style === 'ice') {
    g.globalAlpha = 0.18;
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = i % 3 === 0 ? '#f4fbff' : '#4c6480';
      g.lineWidth = 0.8 + rand() * 2;
      g.beginPath();
      let x = rand() * 1024;
      let y = rand() * 512;
      g.moveTo(x, y);
      for (let j = 0; j < 5; j++) {
        x += (rand() - 0.5) * 160;
        y += (rand() - 0.5) * 70;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    for (let i = 0; i < 20; i++) {
      g.globalAlpha = 0.08 + rand() * 0.12;
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.ellipse(rand() * 1024, rand() * 512, 12 + rand() * 55, 6 + rand() * 24, rand() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
  } else if (body.style === 'terran') {
    const land = ['#2f7f68', '#41936f', '#5aa47a', '#7e9d61', '#296b5a'];
    for (let i = 0; i < 30; i++) {
      g.save();
      g.translate(rand() * 1024, 90 + rand() * 340);
      g.rotate(rand() * Math.PI);
      g.globalAlpha = 0.50 + rand() * 0.4;
      g.fillStyle = land[Math.floor(rand() * land.length)];
      g.beginPath();
      g.ellipse(0, 0, 22 + rand() * 105, 11 + rand() * 48, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    for (let i = 0; i < 18; i++) {
      g.globalAlpha = 0.06 + rand() * 0.13;
      g.fillStyle = '#eaffff';
      g.beginPath();
      g.ellipse(rand() * 1024, rand() * 512, 40 + rand() * 130, 4 + rand() * 13, rand() * 0.3 - 0.15, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 0.10;
    g.fillStyle = '#d9ffff';
    g.fillRect(0, 0, 1024, 26);
    g.fillRect(0, 486, 1024, 26);
  } else {
    for (let i = 0; i < 80; i++) {
      const x = rand() * 1024;
      const y = rand() * 512;
      const r = 2 + rand() * 22;
      g.globalAlpha = 0.14 + rand() * 0.18;
      g.fillStyle = '#2b1512';
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 0.08;
      g.strokeStyle = '#ffc2a0';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(x - r * 0.12, y - r * 0.12, r * 0.88, Math.PI * 0.9, Math.PI * 1.8);
      g.stroke();
    }
    for (let i = 0; i < 18; i++) {
      g.globalAlpha = 0.06 + rand() * 0.10;
      g.fillStyle = i % 2 ? '#e6b08e' : '#3b1a17';
      g.beginPath();
      g.ellipse(rand() * 1024, rand() * 512, 35 + rand() * 100, 10 + rand() * 35, rand() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
  }

  for (let i = 0; i < 1500; i++) {
    g.globalAlpha = 0.015 + rand() * 0.05;
    g.fillStyle = rand() > 0.5 ? '#ffffff' : '#000000';
    const s = 0.7 + rand() * 2.4;
    g.fillRect(rand() * 1024, rand() * 512, s, s);
  }
  g.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function makeSunTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d');
  const rand = mulberry32(808);
  g.fillStyle = '#ffb548';
  g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 2200; i++) {
    const x = rand() * 1024;
    const y = rand() * 512;
    const r = 2 + rand() * 16;
    g.globalAlpha = 0.05 + rand() * 0.20;
    g.fillStyle = rand() > 0.55 ? '#fff3b0' : (rand() > 0.5 ? '#ff7b25' : '#ffd96b');
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 0.2;
  g.strokeStyle = '#fff5c0';
  for (let i = 0; i < 70; i++) {
    g.lineWidth = 1 + rand() * 3;
    g.beginPath();
    g.arc(rand() * 1024, rand() * 512, 8 + rand() * 60, 0, Math.PI * 2);
    g.stroke();
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

function makeFlareTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const halo = g.createRadialGradient(256, 256, 0, 256, 256, 256);
  halo.addColorStop(0, 'rgba(255,255,255,0.95)');
  halo.addColorStop(0.12, 'rgba(255,248,220,0.65)');
  halo.addColorStop(0.36, 'rgba(255,210,140,0.15)');
  halo.addColorStop(1, 'rgba(255,180,90,0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, 512, 512);
  g.globalCompositeOperation = 'lighter';
  const spike = (angle, length, width, alpha) => {
    g.save();
    g.translate(256, 256);
    g.rotate(angle);
    const grad = g.createLinearGradient(-length, 0, length, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, `rgba(255,246,224,${alpha})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(-length, 0);
    g.lineTo(0, -width);
    g.lineTo(length, 0);
    g.lineTo(0, width);
    g.closePath();
    g.fill();
    g.restore();
  };
  spike(0, 250, 7, 0.9);
  spike(Math.PI / 2, 250, 7, 0.55);
  spike(Math.PI / 4, 150, 4, 0.32);
  spike(-Math.PI / 4, 150, 4, 0.32);
  g.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ------------------------------------------------------------------ */
/* Scene construction                                                  */
/* ------------------------------------------------------------------ */

function buildStars() {
  starGroup = new THREE.Group();
  const rand = mulberry32(17);

  const count = 1900;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const color = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const r = 330 + rand() * 520;
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi) * 0.75;
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    color.setHSL(0.52 + rand() * 0.14, 0.15 + rand() * 0.4, 0.62 + rand() * 0.34);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({
    size: 1.7, vertexColors: true, transparent: true, opacity: 0.9,
    sizeAttenuation: true, depthWrite: false, fog: false
  });
  starGroup.add(new THREE.Points(geo, mat));

  const brightCount = 90;
  const bp = new Float32Array(brightCount * 3);
  const bc = new Float32Array(brightCount * 3);
  for (let i = 0; i < brightCount; i++) {
    const r = 380 + rand() * 430;
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    bp[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    bp[i * 3 + 1] = r * Math.cos(phi) * 0.75;
    bp[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    color.setHSL(0.5 + rand() * 0.15, 0.35, 0.8 + rand() * 0.18);
    bc[i * 3] = color.r;
    bc[i * 3 + 1] = color.g;
    bc[i * 3 + 2] = color.b;
  }
  const bgeo = new THREE.BufferGeometry();
  bgeo.setAttribute('position', new THREE.BufferAttribute(bp, 3));
  bgeo.setAttribute('color', new THREE.BufferAttribute(bc, 3));
  const bmat = new THREE.PointsMaterial({
    size: 3.4, vertexColors: true, transparent: true, opacity: 0.95,
    sizeAttenuation: true, depthWrite: false, fog: false
  });
  starGroup.add(new THREE.Points(bgeo, bmat));
  scene.add(starGroup);
}

function buildSun() {
  const group = new THREE.Group();
  scene.add(group);

  const sunMat = new THREE.MeshBasicMaterial({
    map: makeSunTexture(), color: 0xffd79c, toneMapped: false, fog: false
  });
  sunMesh = new THREE.Mesh(new THREE.SphereGeometry(8.0, 64, 48), sunMat);
  sunMesh.rotation.z = 0.2;
  group.add(sunMesh);

  sunFlare = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeFlareTexture(), color: 0xffe0ad, transparent: true, opacity: 0.8,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false
  }));
  sunFlare.scale.setScalar(92);
  group.add(sunFlare);

  sunGlowA = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture, color: 0xffad55, transparent: true, opacity: 0.92,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false
  }));
  sunGlowA.scale.setScalar(64);
  group.add(sunGlowA);

  sunGlowB = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture, color: 0xfff1b5, transparent: true, opacity: 0.78,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false
  }));
  sunGlowB.scale.setScalar(27);
  group.add(sunGlowB);

  const corona = new THREE.Mesh(
    new THREE.RingGeometry(9.4, 15.5, 96),
    new THREE.MeshBasicMaterial({
      color: 0xffb45f, transparent: true, opacity: 0.15, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    })
  );
  corona.rotation.x = -Math.PI / 2;
  group.add(corona);

  scene.add(new THREE.AmbientLight(0x9ab2d4, 0.9));
  const sunLight = new THREE.PointLight(0xffc47f, 4.2, 0, 0);
  scene.add(sunLight);
  const fill = new THREE.DirectionalLight(0xa9d4ff, 1.8);
  fill.position.set(85, 125, 145);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0x6fe4ff, 0.8);
  rim.position.set(90, 30, -110);
  scene.add(rim);
}

function buildOrbits() {
  const group = new THREE.Group();
  for (const def of BODY_DEFS) {
    const pts = [];
    for (let i = 0; i <= 200; i++) {
      const a = (i / 200) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * def.orbit, 0.01, Math.sin(a) * def.orbit));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: def.kind === 'player' ? 0x54d7dc : 0x5a6a83,
      transparent: true,
      opacity: def.kind === 'player' ? 0.40 : 0.22,
      depthWrite: false
    });
    group.add(new THREE.LineLoop(geo, mat));
  }
  scene.add(group);
}

function buildBelt() {
  beltGroup = new THREE.Group();
  const rand = mulberry32(91);

  const rockGeo = new THREE.IcosahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x707a8e, roughness: 0.96, metalness: 0.12
  });
  const count = 260;
  const belt = new THREE.InstancedMesh(rockGeo, rockMat, count);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < count; i++) {
    const radius = 67 + rand() * 5.5;
    const angle = rand() * Math.PI * 2;
    dummy.position.set(Math.cos(angle) * radius, (rand() - 0.5) * 2.4, Math.sin(angle) * radius);
    dummy.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
    dummy.scale.setScalar(0.08 + rand() * 0.30);
    dummy.updateMatrix();
    belt.setMatrixAt(i, dummy.matrix);
  }
  belt.instanceMatrix.needsUpdate = true;
  beltGroup.add(belt);

  const bigGeo = new THREE.DodecahedronGeometry(1, 0);
  const bigMat = new THREE.MeshStandardMaterial({
    color: 0x8a91a2, roughness: 0.9, metalness: 0.18
  });
  const big = new THREE.InstancedMesh(bigGeo, bigMat, 18);
  for (let i = 0; i < 18; i++) {
    const radius = 66 + rand() * 8;
    const angle = rand() * Math.PI * 2;
    dummy.position.set(Math.cos(angle) * radius, (rand() - 0.5) * 2.8, Math.sin(angle) * radius);
    dummy.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
    dummy.scale.setScalar(0.35 + rand() * 0.55);
    dummy.updateMatrix();
    big.setMatrixAt(i, dummy.matrix);
  }
  big.instanceMatrix.needsUpdate = true;
  beltGroup.add(big);

  scene.add(beltGroup);
}

function buildNebula() {
  const makeCloud = (color, opacity, x, y, z, sx, sy) => {
    const cloud = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture, color, transparent: true, opacity,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }));
    cloud.position.set(x, y, z);
    cloud.scale.set(sx, sy, 1);
    scene.add(cloud);
  };
  makeCloud(0x3f5f9f, 0.13, -280, 90, -360, 430, 280);
  makeCloud(0x6b4b8f, 0.08, 310, -40, -420, 360, 250);
  makeCloud(0x2b6f78, 0.07, 40, 120, -500, 500, 240);
}

function disposeObject(root) {
  root.traverse(child => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (m.map && m.map !== glowTexture) m.map.dispose();
        m.dispose();
      }
    }
  });
}

function buildBodies() {
  for (const obj of bodyObjects.values()) {
    bodyGroupRoot.remove(obj.group);
    disposeObject(obj.group);
  }
  bodyObjects.clear();
  $('planetLabels').innerHTML = '';
  turretGroup = null;

  for (const b of bodies) {
    const group = new THREE.Group();
    bodyGroupRoot.add(group);

    const planetMat = new THREE.MeshStandardMaterial({
      map: makePlanetTexture(b),
      roughness: b.style === 'gas' ? 0.92 : 0.82,
      metalness: 0.04,
      emissive: new THREE.Color(b.color),
      emissiveIntensity: 0.035
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(b.radius, 64, 48), planetMat);
    mesh.rotation.z = b.style === 'gas' ? 0.24 : 0.12;
    mesh.userData.bodyId = b.id;
    group.add(mesh);

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture, color: b.color, transparent: true,
      opacity: b.kind === 'player' ? 0.34 : 0.27,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }));
    glow.scale.setScalar(b.radius * 5.4);
    group.add(glow);

    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(b.radius * 1.13, 40, 28),
      new THREE.MeshBasicMaterial({
        color: b.color, transparent: true, opacity: 0.11,
        side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false
      })
    );
    group.add(atmo);

    let ring = null;
    if (b.ring) {
      ring = new THREE.Mesh(
        new THREE.RingGeometry(b.radius * 1.5, b.radius * 2.55, 96),
        new THREE.MeshBasicMaterial({
          color: 0xb4c4ff, transparent: true, opacity: 0.28,
          side: THREE.DoubleSide, depthWrite: false
        })
      );
      ring.rotation.x = -Math.PI / 2 + 0.32;
      ring.rotation.z = 0.18;
      group.add(ring);
    }

    const selectRing = new THREE.Mesh(
      new THREE.RingGeometry(b.radius * 1.42, b.radius * 1.50, 72),
      new THREE.MeshBasicMaterial({
        color: 0xffcf7a, transparent: true, opacity: 0.92,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false
      })
    );
    selectRing.rotation.x = -Math.PI / 2;
    selectRing.position.y = 0.12;
    selectRing.visible = false;
    group.add(selectRing);

    const hoverRing = new THREE.Mesh(
      new THREE.RingGeometry(b.radius * 1.68, b.radius * 1.73, 72),
      new THREE.MeshBasicMaterial({
        color: 0x72e7ee, transparent: true, opacity: 0.45,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false
      })
    );
    hoverRing.rotation.x = -Math.PI / 2;
    hoverRing.position.y = 0.12;
    hoverRing.visible = false;
    group.add(hoverRing);

    const labelEl = document.createElement('div');
    labelEl.className = 'planet-label ' + (b.kind === 'enemy' ? 'enemy' : 'player');
    labelEl.innerHTML = `<span class="label-row"><b>${b.name.toUpperCase()}</b><small></small></span><span class="bar"><i></i></span>`;
    $('planetLabels').appendChild(labelEl);

    const obj = {
      group, mesh, glow, atmo, ring, selectRing, hoverRing,
      labelEl,
      labelSub: labelEl.querySelector('small'),
      labelBar: labelEl.querySelector('.bar i'),
      baseColor: new THREE.Color(b.color),
      hitFlash: 0,
      shield: null,
      shieldFlash: 0
    };
    bodyObjects.set(b.id, obj);

    if (b.kind === 'player') {
      const shield = new THREE.Mesh(
        new THREE.SphereGeometry(b.radius * 1.32, 48, 32),
        new THREE.MeshBasicMaterial({
          color: 0x67e5ee, transparent: true, opacity: 0.14,
          side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false
        })
      );
      group.add(shield);
      obj.shield = shield;
      turretGroup = new THREE.Group();
      group.add(turretGroup);
    }
  }

  updatePositions();
  updateBodyVisuals();
}

/* ------------------------------------------------------------------ */
/* Aim preview                                                         */
/* ------------------------------------------------------------------ */

let previewLine = null;
let previewDot = null;
let impactMarker = null;

function buildPreview() {
  previewLine = new THREE.Line(
    new THREE.BufferGeometry(),
    new THREE.LineDashedMaterial({
      color: 0x66e0e4, dashSize: 0.9, gapSize: 0.6,
      transparent: true, opacity: 0.8, depthWrite: false
    })
  );
  previewLine.frustumCulled = false;
  previewLine.visible = false;
  scene.add(previewLine);

  previewDot = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture, color: 0x66e0e4, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false
  }));
  previewDot.scale.setScalar(3.2);
  previewDot.visible = false;
  scene.add(previewDot);

  impactMarker = new THREE.Mesh(
    new THREE.RingGeometry(1, 1.07, 64),
    new THREE.MeshBasicMaterial({
      color: 0xffd27a, transparent: true, opacity: 0.9,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false
    })
  );
  impactMarker.rotation.x = -Math.PI / 2;
  impactMarker.position.y = 0.18;
  impactMarker.visible = false;
  scene.add(impactMarker);
}

function hidePreview() {
  if (!previewLine) return;
  previewLine.visible = false;
  previewDot.visible = false;
  impactMarker.visible = false;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function initialBodies() {
  return BODY_DEFS.map(def => ({ ...def, health: 100, maxHealth: 100, x: 0, z: 0 }));
}

function playerBody() {
  return bodies.find(b => b.kind === 'player');
}

function aliveEnemies() {
  return bodies.filter(b => b.kind === 'enemy' && b.health > 0);
}

function getBody(id) {
  return bodies.find(b => b.id === id);
}

function cssColor(value) {
  return '#' + value.toString(16).padStart(6, '0');
}

function distanceXZ(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function updatePositions() {
  for (const b of bodies) {
    b.x = Math.cos(b.angle) * b.orbit;
    b.z = Math.sin(b.angle) * b.orbit;
    const obj = bodyObjects.get(b.id);
    if (obj) obj.group.position.set(b.x, 0, b.z);
  }
}

function updateBodyVisuals() {
  for (const b of bodies) {
    const obj = bodyObjects.get(b.id);
    if (!obj) continue;

    obj.labelSub.textContent = b.health > 0 ? b.health + '%' : 'OFFLINE';
    obj.labelBar.style.width = Math.max(0, b.health) + '%';
    obj.labelBar.style.background = b.kind === 'player'
      ? '#5fe4e8'
      : (b.health > 50 ? '#ee7b74' : '#f0b45e');
    obj.labelEl.classList.toggle('dead', b.health <= 0);
    obj.selectRing.visible = b.id === selectedTarget && b.health > 0;
    obj.hoverRing.visible = b.id === hoveredId && b.health > 0 && b.id !== selectedTarget;

    if (b.health <= 0) {
      obj.mesh.material.color.setHex(0x2b2f38);
      obj.mesh.material.emissiveIntensity = 0;
      obj.glow.material.opacity = 0;
      obj.atmo.material.opacity = 0;
      if (obj.ring) obj.ring.visible = false;
    } else {
      obj.mesh.material.color.copy(obj.baseColor).multiplyScalar(0.55 + 0.45 * (b.health / 100));
      obj.mesh.material.emissiveIntensity = 0.035;
      obj.glow.material.opacity = b.kind === 'player' ? 0.34 : 0.27;
      obj.atmo.material.opacity = 0.11;
      if (obj.ring) obj.ring.visible = true;
    }

    if (obj.shield) obj.shield.visible = b.health > 0;
  }
}

function showToast(text) {
  const el = $('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1900);
}

function setEvent(text) {
  $('eventLog').innerHTML = '<span class="log-signal">▸</span> ' + text;
}

/* ------------------------------------------------------------------ */
/* Physics                                                             */
/* ------------------------------------------------------------------ */

const MU_SUN = 2200;

function simulatePath(target, typeKey) {
  const type = weaponTypes[typeKey];
  const source = playerBody();
  const dx = target.x - source.x;
  const dz = target.z - source.z;
  const baseDistance = Math.hypot(dx, dz) || 1;
  const aim = Math.atan2(dz, dx) + angleOffset * Math.PI / 180;
  const speed = launchPower * type.speed * 2.15;

  let x = source.x + (dx / baseDistance) * (source.radius + 1.2);
  let z = source.z + (dz / baseDistance) * (source.radius + 1.2);
  let vx = Math.cos(aim) * speed;
  let vz = Math.sin(aim) * speed;

  const dt = 1 / 60;
  const path = [];
  let hit = false;

  for (let i = 0; i < 700; i++) {
    const r2 = x * x + z * z;
    const r = Math.sqrt(r2) || 1;
    const pull = MU_SUN / Math.max(r2, 36);
    vx += (-x / r) * pull * dt;
    vz += (-z / r) * pull * dt;
    x += vx * dt;
    z += vz * dt;

    if (i % 2 === 0) path.push(new THREE.Vector3(x, 0.55, z));

    if (Math.hypot(x - target.x, z - target.z) < target.radius + 0.7) {
      hit = true;
      path.push(new THREE.Vector3(x, 0.55, z));
      break;
    }
    if (r < 7.4) break;
    if (r > 320 || i > 660) break;
  }

  return { path, hit };
}

function currentWeapon() {
  return weapons[activeWeapon] || null;
}

function updateAimPreview() {
  if (!previewLine) return;
  const weapon = currentWeapon();
  const target = getBody(selectedTarget);
  const aimLabel = $('aimWeaponName');

  if (phase !== 'aim') {
    hidePreview();
    if (aimLabel) aimLabel.style.color = '';
    return;
  }
  if (!weapon) {
    if (aimLabel) aimLabel.textContent = 'No weapon selected';
    hidePreview();
    return;
  }

  const type = weaponTypes[weapon.type];
  if (shotsThisTurn.has(activeWeapon)) {
    if (aimLabel) {
      aimLabel.textContent = type.name + ' · fired';
      aimLabel.style.color = '';
    }
    hidePreview();
    return;
  }
  if (!target || target.health <= 0) {
    if (aimLabel) {
      aimLabel.textContent = type.name + ' · no target';
      aimLabel.style.color = '';
    }
    hidePreview();
    return;
  }

  const result = simulatePath(target, weapon.type);
  if (result.path.length < 2) {
    if (aimLabel) {
      aimLabel.textContent = type.name + ' · adjust solution';
      aimLabel.style.color = '';
    }
    hidePreview();
    return;
  }

  if (previewLine.geometry) previewLine.geometry.dispose();
  const geo = new THREE.BufferGeometry().setFromPoints(result.path);
  previewLine.geometry = geo;
  previewLine.computeLineDistances();
  previewLine.material.color.setHex(result.hit ? 0xffd27a : type.color);
  previewLine.material.opacity = 0.82;
  previewLine.visible = true;

  const end = result.path[result.path.length - 1];
  previewDot.position.copy(end);
  previewDot.material.color.setHex(result.hit ? 0xffd27a : type.color);
  previewDot.visible = true;

  impactMarker.visible = result.hit;
  if (result.hit) {
    impactMarker.position.set(target.x, 0.18, target.z);
    impactMarker.scale.setScalar(target.radius * 1.45);
  }

  if (aimLabel) {
    aimLabel.textContent = type.name + (result.hit ? ' · solution locked' : ' · adjust solution');
    aimLabel.style.color = result.hit ? '#ffd27a' : '';
  }
}

/* ------------------------------------------------------------------ */
/* Turrets                                                             */
/* ------------------------------------------------------------------ */

function addTurret(typeKey, index) {
  if (!turretGroup) return;
  const p = playerBody();
  const type = weaponTypes[typeKey];
  const lat = 0.62 + (index % 2) * 0.16;
  const lon = index * 2.15 + 0.55;
  const normal = new THREE.Vector3(
    Math.sin(lat) * Math.cos(lon),
    Math.cos(lat),
    Math.sin(lat) * Math.sin(lon)
  ).normalize();

  const group = new THREE.Group();
  group.position.copy(normal).multiplyScalar(p.radius * 0.97);
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);

  const mat = new THREE.MeshStandardMaterial({
    color: 0x9badc0, metalness: 0.72, roughness: 0.32,
    emissive: new THREE.Color(type.color), emissiveIntensity: 0.12
  });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.60, 0.34, 12), mat);
  base.position.y = 0.17;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 1.10, 10), mat);
  barrel.position.y = 0.86;
  const tip = new THREE.Mesh(
    new THREE.SphereGeometry(0.17, 10, 10),
    new THREE.MeshBasicMaterial({ color: type.color, toneMapped: false })
  );
  tip.position.y = 0.62;
  barrel.add(tip);

  group.add(base, barrel);
  group.scale.setScalar(0.001);
  turretGroup.add(group);
  turrets.push({ group, barrel, type: typeKey, deploy: 0 });
}

function clearTurrets() {
  for (const t of turrets) {
    if (t.group.parent) t.group.parent.remove(t.group);
    disposeObject(t.group);
  }
  turrets = [];
}

/* ------------------------------------------------------------------ */
/* Effects                                                             */
/* ------------------------------------------------------------------ */

function spawnExplosion(position, color, count = 18, big = false) {
  const flashMat = new THREE.SpriteMaterial({
    map: glowTexture, color, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false
  });
  const flash = new THREE.Sprite(flashMat);
  flash.position.copy(position);
  flash.position.y = 0.7;
  flash.scale.setScalar(big ? 22 : 10);
  scene.add(flash);
  flashes.push({ sprite: flash, life: 0, duration: 0.55, startScale: big ? 22 : 10 });

  for (let i = 0; i < count; i++) {
    const tint = new THREE.Color(color);
    tint.offsetHSL((Math.random() - 0.5) * 0.08, 0, (Math.random() - 0.5) * 0.22);
    const mat = new THREE.SpriteMaterial({
      map: glowTexture, color: tint, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.copy(position);
    sprite.position.y = 0.5;
    sprite.scale.setScalar(0.45 + Math.random() * 1.3);
    scene.add(sprite);
    const angle = Math.random() * Math.PI * 2;
    const up = (Math.random() - 0.2) * 0.8;
    const speed = (big ? 10 : 5.5) * (0.35 + Math.random());
    particles.push({
      sprite,
      vel: new THREE.Vector3(Math.cos(angle) * speed, up * speed, Math.sin(angle) * speed),
      life: 0,
      duration: 0.55 + Math.random() * 0.75,
      baseScale: sprite.scale.x
    });
  }

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.5, 1, 48),
    new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.75, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.copy(position);
  ring.position.y = 0.2;
  scene.add(ring);
  shockwaves.push({ mesh: ring, life: 0, duration: 0.75, startScale: big ? 2.2 : 1.1 });
}

function spawnFloatingText(position, text, color) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  g.font = '700 54px "Space Grotesk", sans-serif';
  g.textAlign = 'center';
  g.shadowColor = color;
  g.shadowBlur = 14;
  g.fillStyle = color;
  g.fillText(text, 128, 76);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex, transparent: true, depthWrite: false, depthTest: false, fog: false
  }));
  sprite.position.copy(position);
  sprite.position.y = 4;
  sprite.scale.set(8, 4, 1);
  scene.add(sprite);
  floatingTexts.push({ sprite, life: 0, duration: 1.2, startY: sprite.position.y });
}

function clearEffects() {
  for (const p of particles) {
    scene.remove(p.sprite);
    p.sprite.material.dispose();
  }
  particles = [];
  for (const f of flashes) {
    scene.remove(f.sprite);
    f.sprite.material.dispose();
  }
  flashes = [];
  for (const s of shockwaves) {
    scene.remove(s.mesh);
    s.mesh.geometry.dispose();
    s.mesh.material.dispose();
  }
  shockwaves = [];
  for (const t of floatingTexts) {
    scene.remove(t.sprite);
    if (t.sprite.material.map) t.sprite.material.map.dispose();
    t.sprite.material.dispose();
  }
  floatingTexts = [];
  for (const b of beams) {
    b.done = true;
    scene.remove(b.mesh);
    scene.remove(b.impact);
    b.mesh.geometry.dispose();
    b.mesh.material.dispose();
    b.impact.material.dispose();
  }
  beams = [];
}

function addShake(amount) {
  shake = Math.max(shake, amount);
}

/* ------------------------------------------------------------------ */
/* Projectiles                                                         */
/* ------------------------------------------------------------------ */

function createProjectile(shot) {
  const type = weaponTypes[shot.type];
  const mesh = new THREE.Mesh(
    shotGeometry,
    new THREE.MeshBasicMaterial({ color: type.color, toneMapped: false })
  );
  mesh.position.copy(shot.path[0]);
  mesh.scale.setScalar(0.85);

  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture, color: type.color, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false
  }));
  glow.scale.setScalar(4.2);
  mesh.add(glow);

  scene.add(mesh);

  const trailGeo = new THREE.BufferGeometry();
  const arr = new Float32Array(40 * 3);
  trailGeo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  trailGeo.setDrawRange(0, 0);
  const trail = new THREE.Line(
    trailGeo,
    new THREE.LineBasicMaterial({
      color: type.color, transparent: true, opacity: 0.78,
      blending: THREE.AdditiveBlending, depthWrite: false
    })
  );
  scene.add(trail);

  shot.mesh = mesh;
  shot.glow = glow;
  shot.trail = trail;
  shot.trailGeo = trailGeo;
  shot.trailArr = arr;
}

function updateProjectiles(dt) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.progress += dt / p.duration;
    const idx = Math.min(p.path.length - 1, Math.floor(p.progress * p.path.length));
    p.mesh.position.copy(p.path[idx]);

    const start = Math.max(0, idx - 30);
    let n = 0;
    for (let j = start; j <= idx; j++) {
      const pt = p.path[j];
      p.trailArr[n * 3] = pt.x;
      p.trailArr[n * 3 + 1] = pt.y;
      p.trailArr[n * 3 + 2] = pt.z;
      n++;
    }
    p.trailGeo.attributes.position.needsUpdate = true;
    p.trailGeo.setDrawRange(0, n);

    if (p.progress >= 1) {
      scene.remove(p.mesh);
      scene.remove(p.trail);
      p.glow.material.dispose();
      p.mesh.material.dispose();
      p.trailGeo.dispose();
      p.trail.material.dispose();
      projectiles.splice(i, 1);
      finishShot(p);
    }
  }
}

function clearProjectiles() {
  for (const p of projectiles) {
    scene.remove(p.mesh);
    scene.remove(p.trail);
    p.glow.material.dispose();
    p.mesh.material.dispose();
    p.trailGeo.dispose();
    p.trail.material.dispose();
  }
  projectiles = [];
}

/* ------------------------------------------------------------------ */
/* UI                                                                  */
/* ------------------------------------------------------------------ */

function setPhase(next) {
  phase = next;
  if (phase !== 'aim') hidePreview();
  renderUI();
}

function selectTarget(id) {
  const body = getBody(id);
  if (body && body.health > 0) {
    selectedTarget = id;
    renderUI();
  }
}

function renderUI() {
  const player = playerBody();
  if (!player) return;

  $('turnLabel').textContent = 'CYCLE ' + String(turn).padStart(2, '0');
  $('scrapCount').textContent = String(scrap).padStart(2, '0');
  $('healthText').textContent = player.health + '%';
  $('healthBar').style.width = player.health + '%';
  $('shieldText').textContent = shields;
  $('weaponCount').textContent = weapons.length + ' / 3';
  $('hostileCount').textContent = String(aliveEnemies().length).padStart(2, '0');
  $('hardpointDots').innerHTML = Array.from({ length: 3 }, (_, i) =>
    '<i class="' + (i < weapons.length ? 'filled' : '') + '"></i>'
  ).join('');

  const enemyList = $('enemyList');
  enemyList.innerHTML = '';
  for (const b of bodies.filter(x => x.kind === 'enemy')) {
    const item = document.createElement('button');
    item.className = 'enemy-item' +
      (selectedTarget === b.id ? ' selected' : '') +
      (b.health <= 0 ? ' dead' : '');
    item.innerHTML =
      `<span class="enemy-orb" style="background:radial-gradient(circle at 32% 28%, #ffffffaa, ${cssColor(b.color)} 45%, #11151f 100%)"></span>` +
      `<span class="enemy-meta"><b>${b.name}</b><small>${b.subtitle}</small></span>` +
      `<span class="enemy-health">${b.health}%</span>`;
    item.onclick = () => selectTarget(b.id);
    enemyList.appendChild(item);
  }

  const targetChoices = $('targetChoices');
  targetChoices.innerHTML = '';
  for (const b of bodies.filter(x => x.kind === 'enemy')) {
    const btn = document.createElement('button');
    btn.className = 'target-choice' +
      (selectedTarget === b.id ? ' selected' : '') +
      (b.health <= 0 ? ' dead' : '');
    btn.innerHTML =
      `<span class="choice-orb" style="background:radial-gradient(circle at 32% 28%, #ffffffcc, ${cssColor(b.color)} 45%, #10141e 100%)"></span>` +
      `<span><b>${b.name}</b><small>${b.health > 0 ? b.health + '% integrity' : 'neutralized'}</small></span>`;
    btn.onclick = () => selectTarget(b.id);
    targetChoices.appendChild(btn);
  }

  document.querySelectorAll('.weapon-card').forEach(card => {
    card.classList.toggle('selected', card.dataset.weapon === selectedWeapon);
  });
  $('selectedCost').textContent = weaponTypes[selectedWeapon].cost;
  $('deployBtn').disabled = phase !== 'build' || busy || weapons.length >= 3 || scrap < weaponTypes[selectedWeapon].cost;

  const target = getBody(selectedTarget);
  if (target && target.health > 0) {
    $('targetSummary').innerHTML =
      `<span class="summary-orb" style="background:radial-gradient(circle at 32% 28%, #ffffffcc, ${cssColor(target.color)} 45%, #10141e 100%)"></span>` +
      `<div><small>LOCKED TARGET</small><b>${target.name}</b></div>` +
      `<strong>${target.health}%</strong>`;
  } else {
    $('targetSummary').innerHTML = '<div><small>LOCKED TARGET</small><b>No target</b></div><strong>—</strong>';
  }

  const fireChoices = $('weaponFireChoices');
  fireChoices.innerHTML = '';
  weapons.forEach((w, i) => {
    const t = weaponTypes[w.type];
    const spent = shotsThisTurn.has(i);
    const b = document.createElement('button');
    b.className = 'fire-choice' + (activeWeapon === i ? ' active' : '');
    b.disabled = spent;
    b.innerHTML = `<i style="color:${t.css}">✦</i><span>${t.name}</span><small>${spent ? 'FIRED' : 'READY'}</small>`;
    b.onclick = () => {
      if (!spent) {
        activeWeapon = i;
        renderUI();
      }
    };
    fireChoices.appendChild(b);
  });

  const weapon = currentWeapon();
  if (weapon) {
    $('aimWeaponName').textContent = weaponTypes[weapon.type].name +
      ' · ' + (shotsThisTurn.has(activeWeapon) ? 'fired' : 'ready');
  } else {
    $('aimWeaponName').textContent = 'No weapon selected';
  }

  $('buildControls').classList.toggle('hidden', phase !== 'build');
  $('aimControls').classList.toggle('hidden', phase !== 'aim');
  $('enemyControls').classList.toggle('hidden', phase !== 'enemy');
  $('gameOverControls').classList.toggle('hidden', phase !== 'over');

  $('fireBtn').disabled = busy || phase !== 'aim' || !weapon || shotsThisTurn.has(activeWeapon);
  $('beginFiringBtn').disabled = !weapons.length || busy;
  $('skipTurnBtn').disabled = busy;
  $('endTurnBtn').disabled = busy;
  $('backBuildBtn').disabled = busy;

  if (phase === 'build') {
    $('phaseEyebrow').textContent = 'PREPARE YOUR DEFENSES';
    $('phaseTitle').textContent = 'Build your arsenal';
    $('phasePill').textContent = 'BUILD PHASE';
    $('phaseStep').textContent = '01 / 03';
  } else if (phase === 'aim') {
    $('phaseEyebrow').textContent = 'FIRING CONTROL';
    $('phaseTitle').textContent = 'Acquiring target';
    $('phasePill').textContent = 'AIM PHASE';
    $('phaseStep').textContent = '02 / 03';
  } else if (phase === 'enemy') {
    $('phaseEyebrow').textContent = 'HOSTILE CONTACT';
    $('phaseTitle').textContent = 'Orbit shift in progress';
    $('phasePill').textContent = 'ENEMY TURN';
    $('phaseStep').textContent = '03 / 03';
  } else if (phase === 'over') {
    const won = aliveEnemies().length === 0;
    $('gameOverIcon').textContent = won ? '✦' : '×';
    $('gameOverTitle').textContent = won ? 'Sector secured' : 'Vesper lost';
    $('gameOverCopy').textContent = won
      ? 'All hostile worlds have been neutralized. The solar frontier is secure.'
      : 'Planetary integrity reached zero. Rebuild your defense and try another orbit.';
    $('phaseEyebrow').textContent = won ? 'CAMPAIGN COMPLETE' : 'SIGNAL LOST';
    $('phaseTitle').textContent = won ? 'Sector secured' : 'Vesper has fallen';
    $('phasePill').textContent = won ? 'VICTORY' : 'DEFEAT';
    $('phaseStep').textContent = '03 / 03';
  }

  const targetBody = getBody(selectedTarget);
  if (targetBody && targetBody.health > 0) {
    $('rangeLabel').textContent = Math.max(1, Math.round(distanceXZ(player, targetBody) / 10)) + ' AU';
  } else {
    $('rangeLabel').textContent = '—';
  }

  updateBodyVisuals();
  updateAimPreview();
}

/* ------------------------------------------------------------------ */
/* Audio                                                               */
/* ------------------------------------------------------------------ */

function playShotTone(type) {
  if (!soundOn) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!window._astraAudio) window._astraAudio = new AC();
    const a = window._astraAudio;
    if (a.state === 'suspended') a.resume();
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(type.tone, a.currentTime);
    o.frequency.exponentialRampToValueAtTime(70, a.currentTime + 0.24);
    g.gain.setValueAtTime(0.05, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.27);
    o.connect(g);
    g.connect(a.destination);
    o.start();
    o.stop(a.currentTime + 0.28);
  } catch (e) { /* audio is optional */ }
}

/* ------------------------------------------------------------------ */
/* Game actions                                                        */
/* ------------------------------------------------------------------ */

function deployWeapon() {
  const type = weaponTypes[selectedWeapon];
  if (phase !== 'build' || weapons.length >= 3 || scrap < type.cost || busy) return;
  scrap -= type.cost;
  const index = weapons.length;
  weapons.push({ type: selectedWeapon, id: Date.now() + Math.random() });
  addTurret(selectedWeapon, index);
  setEvent(type.name.toUpperCase() + ' deployed at hardpoint ' + (index + 1) + '.');
  showToast(type.name.toUpperCase() + ' DEPLOYED');
  renderUI();
}

function beginFiring() {
  if (!weapons.length) {
    showToast('DEPLOY A WEAPON FIRST');
    return;
  }
  if (!aliveEnemies().length) {
    setPhase('over');
    return;
  }
  activeWeapon = weapons.findIndex((w, i) => !shotsThisTurn.has(i));
  if (activeWeapon < 0) activeWeapon = 0;
  const target = getBody(selectedTarget);
  if (!target || target.health <= 0) {
    selectedTarget = aliveEnemies()[0].id;
  }
  setPhase('aim');
  setEvent('Defense grid online. Tune the firing solution.');
}

function fireWeapon() {
  if (busy || phase !== 'aim' || !currentWeapon() || shotsThisTurn.has(activeWeapon)) return;

  let target = getBody(selectedTarget);
  if (!target || target.health <= 0) {
    target = aliveEnemies()[0];
    if (!target) return;
    selectedTarget = target.id;
  }

  const weapon = currentWeapon();
  const type = weaponTypes[weapon.type];
  const result = simulatePath(target, weapon.type);
  if (result.path.length < 2) return;

  shotsThisTurn.add(activeWeapon);
  busy = true;
  hidePreview();
  playShotTone(type);
  setEvent(type.name.toUpperCase() + ' fired at ' + target.name.toUpperCase() + ' · ' + launchPower.toFixed(1) + ' velocity.');
  renderUI();

  const shot = {
    type: weapon.type,
    targetId: target.id,
    result,
    path: result.path,
    progress: 0,
    duration: clamp(result.path.length * 0.011, 0.75, 2.0),
    epoch: gameEpoch
  };
  createProjectile(shot);
  projectiles.push(shot);
}

function finishShot(shot) {
  if (shot.epoch !== gameEpoch) return;

  busy = false;
  const victim = getBody(shot.targetId);
  const type = weaponTypes[shot.type];

  if (victim && victim.health > 0 && shot.result.hit) {
    victim.health = Math.max(0, victim.health - type.damage);
    const obj = bodyObjects.get(victim.id);
    if (obj) obj.hitFlash = 1;
    spawnExplosion(new THREE.Vector3(victim.x, 0, victim.z), type.color, victim.health <= 0 ? 38 : 20, victim.health <= 0);
    spawnFloatingText(new THREE.Vector3(victim.x, 0, victim.z), '−' + type.damage, type.css);
    addShake(victim.health <= 0 ? 0.65 : 0.25);

    if (victim.health <= 0) {
      showToast(victim.name.toUpperCase() + ' NEUTRALIZED');
      setEvent(victim.name + ' has been neutralized. Hostile worlds remaining: ' + aliveEnemies().length + '.');
      if (selectedTarget === victim.id) {
        selectedTarget = aliveEnemies()[0] ? aliveEnemies()[0].id : null;
      }
    } else {
      showToast(victim.name.toUpperCase() + ' HIT · −' + type.damage + ' INTEGRITY');
      setEvent('Direct hit. ' + victim.name + ' integrity at ' + victim.health + '%.');
    }
  } else {
    const end = shot.result.path[shot.result.path.length - 1] ||
      new THREE.Vector3(playerBody().x, 0, playerBody().z);
    spawnExplosion(end, 0xe8be77, 10, false);
    showToast('SHOT MISSED · ADJUST YOUR SOLUTION');
    setEvent('Shot missed. Adjust trajectory or launch velocity.');
  }

  updateBodyVisuals();

  if (!aliveEnemies().length) {
    phase = 'over';
    renderUI();
    return;
  }

  if (phase === 'aim') {
    const next = weapons.findIndex((w, i) => !shotsThisTurn.has(i));
    if (next >= 0) {
      activeWeapon = next;
    } else {
      showToast('ALL WEAPONS FIRED · END TURN');
    }
  }
  renderUI();
}

/* ------------------------------------------------------------------ */
/* Enemy turn                                                          */
/* ------------------------------------------------------------------ */

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function animateOrbits(duration = 1.45) {
  return new Promise(resolve => {
    orbitTween = {
      from: bodies.map(b => b.angle),
      to: bodies.map(b => b.angle + b.dir * (0.28 + (b.speed || 0.4) * 0.12)),
      t: 0,
      duration,
      resolve
    };
  });
}

function fireEnemyBeam(from, to) {
  return new Promise(resolve => {
    const start = new THREE.Vector3(from.x, from.radius * 0.15, from.z);
    const end = new THREE.Vector3(to.x, to.radius * 0.15, to.z);
    const dir = end.clone().sub(start);
    const len = dir.length();
    const geo = new THREE.CylinderGeometry(0.11, 0.11, len, 8, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xff6f72, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(start).add(end).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    scene.add(mesh);

    const impact = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture, color: 0xff8b86, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }));
    impact.position.copy(end);
    impact.scale.setScalar(8);
    scene.add(impact);

    const beam = { mesh, impact, life: 0, done: false };
    beams.push(beam);

    setTimeout(() => {
      if (!beam.done) {
        beam.done = true;
        scene.remove(mesh);
        scene.remove(impact);
        geo.dispose();
        mat.dispose();
        impact.material.dispose();
        const idx = beams.indexOf(beam);
        if (idx >= 0) beams.splice(idx, 1);
      }
      resolve();
    }, 760);
  });
}

async function advanceTurn() {
  if (busy || phase === 'enemy' || phase === 'over') return;
  const epoch = gameEpoch;
  busy = true;
  setPhase('enemy');
  $('enemyTurnText').textContent = 'Advancing Keplerian orbits…';
  setEvent('Orbital paths shifting. Hostile fleets acquiring target.');

  await animateOrbits(1.45);
  if (epoch !== gameEpoch) return;
  await wait(250);
  if (epoch !== gameEpoch) return;

  const attackers = aliveEnemies().filter((_, i) => ((turn + i) % 3 !== 2) || turn === 1);
  for (let i = 0; i < attackers.length; i++) {
    if (epoch !== gameEpoch) return;
    if (playerBody().health <= 0) break;

    const enemy = attackers[i];
    $('enemyTurnText').textContent = enemy.name + ' is launching an attack…';
    await fireEnemyBeam(enemy, playerBody());
    if (epoch !== gameEpoch) return;

    if (shields > 0) {
      shields--;
      const obj = bodyObjects.get(playerBody().id);
      if (obj) obj.shieldFlash = 1;
      addShake(0.18);
      showToast('SHIELD ABSORBED ' + enemy.name.toUpperCase() + ' STRIKE');
      setEvent(enemy.name + ' attacked. A planetary shield absorbed the strike.');
    } else {
      const damage = 9 + Math.floor(Math.random() * 7);
      playerBody().health = Math.max(0, playerBody().health - damage);
      const obj = bodyObjects.get(playerBody().id);
      if (obj) obj.hitFlash = 1;
      spawnExplosion(new THREE.Vector3(playerBody().x, 0, playerBody().z), 0xef6b78, 26, true);
      spawnFloatingText(new THREE.Vector3(playerBody().x, 0, playerBody().z), '−' + damage + '%', '#ef6b78');
      addShake(0.85);
      showToast('VESPER HIT · −' + damage + '% INTEGRITY');
      setEvent(enemy.name + ' struck Vesper. Integrity now ' + playerBody().health + '%.');
    }
    updateBodyVisuals();
    renderUI();
    await wait(440);
    if (epoch !== gameEpoch) return;
  }

  if (playerBody().health <= 0) {
    busy = false;
    setPhase('over');
    setEvent('Vesper integrity critical. Campaign lost.');
    return;
  }
  if (!aliveEnemies().length) {
    busy = false;
    setPhase('over');
    return;
  }

  turn++;
  scrap = Math.min(12, scrap + 2);
  shields = Math.min(2, shields + 1);
  shotsThisTurn.clear();
  activeWeapon = 0;
  busy = false;
  setPhase('build');
  setEvent('Cycle ' + turn + ' begins. +2 alloy recovered · shield recharged.');
  showToast('ORBIT SHIFT COMPLETE · +2 ALLOY');
}

/* ------------------------------------------------------------------ */
/* Reset                                                               */
/* ------------------------------------------------------------------ */

function resetGame() {
  gameEpoch++;
  if (orbitTween) {
    orbitTween.resolve();
    orbitTween = null;
  }
  clearTurrets();
  clearProjectiles();
  clearEffects();
  hidePreview();

  bodies = initialBodies();
  buildBodies();

  weapons = [];
  scrap = 5;
  shields = 2;
  turn = 1;
  phase = 'build';
  selectedWeapon = 'kinetic';
  selectedTarget = 'ares';
  activeWeapon = 0;
  angleOffset = 0;
  launchPower = 18;
  busy = false;
  hoveredId = null;
  shake = 0;
  shotsThisTurn.clear();

  $('angleSlider').value = '0';
  $('powerSlider').value = '18';
  $('angleValue').textContent = '0°';
  $('powerValue').textContent = '18.0';

  setEvent('Vesper is holding position. Build your first defense.');
  renderUI();
}

/* ------------------------------------------------------------------ */
/* Camera / input                                                      */
/* ------------------------------------------------------------------ */

function resize() {
  const rect = canvas.getBoundingClientRect();
  viewW = Math.max(1, rect.width);
  viewH = Math.max(1, rect.height);
  renderer.setSize(viewW, viewH, false);
  camera.aspect = viewW / viewH;
  const fit = 112 / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
  camState.fit = clamp(fit, 175, 420);
  camera.updateProjectionMatrix();
}

function updateCamera(dt) {
  const ease = Math.min(1, dt * 8);
  camState.azimuth += (camState.targetAzimuth - camState.azimuth) * ease;
  camState.polar += (camState.targetPolar - camState.polar) * ease;
  camState.zoom += (camState.targetZoom - camState.zoom) * ease;

  const r = camState.fit * camState.zoom;
  const sp = Math.sin(camState.polar);
  camera.position.set(
    r * sp * Math.sin(camState.azimuth),
    r * Math.cos(camState.polar),
    r * sp * Math.cos(camState.azimuth)
  );

  if (shake > 0.001) {
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake * 0.55;
    camera.position.z += (Math.random() - 0.5) * shake;
    shake = Math.max(0, shake - dt * 2.2);
  }

  camera.lookAt(0, 0, 0);
}

const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const pointers = new Map();
let dragOrigin = null;
let dragDistance = 0;
let pinchDistance = 0;

function enemyMeshes() {
  return aliveEnemies().map(b => bodyObjects.get(b.id)?.mesh).filter(Boolean);
}

function setPointerNDC(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
}

function updateHover(clientX, clientY) {
  setPointerNDC(clientX, clientY);
  raycaster.setFromCamera(pointerNDC, camera);
  const hits = raycaster.intersectObjects(enemyMeshes(), false);
  const next = hits.length ? hits[0].object.userData.bodyId : null;
  if (next !== hoveredId) {
    hoveredId = next;
    updateBodyVisuals();
  }
  if (!pointers.size) {
    canvas.style.cursor = hoveredId ? 'pointer' : 'grab';
  }
}

function handleClick(clientX, clientY) {
  setPointerNDC(clientX, clientY);
  raycaster.setFromCamera(pointerNDC, camera);
  const hits = raycaster.intersectObjects(enemyMeshes(), false);
  if (hits.length) selectTarget(hits[0].object.userData.bodyId);
}

canvas.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) {
    dragOrigin = { x: e.clientX, y: e.clientY, id: e.pointerId };
    dragDistance = 0;
  } else {
    dragOrigin = null;
    const pts = [...pointers.values()];
    pinchDistance = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }
});

canvas.addEventListener('pointermove', e => {
  if (!pointers.has(e.pointerId)) {
    updateHover(e.clientX, e.clientY);
    return;
  }

  const prev = pointers.get(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (pointers.size === 2) {
    const pts = [...pointers.values()];
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    if (pinchDistance > 0) {
      camState.targetZoom = clamp(camState.targetZoom * (pinchDistance / dist), 0.7, 1.6);
    }
    pinchDistance = dist;
    dragDistance = 999;
    return;
  }

  if (dragOrigin && e.pointerId === dragOrigin.id) {
    const total = Math.hypot(e.clientX - dragOrigin.x, e.clientY - dragOrigin.y);
    dragDistance = Math.max(dragDistance, total);
    if (dragDistance > 5) {
      canvas.classList.add('dragging');
      canvas.style.cursor = 'grabbing';
    }
    camState.targetAzimuth -= (e.clientX - prev.x) * 0.006;
    camState.targetPolar = clamp(camState.targetPolar + (e.clientY - prev.y) * 0.004, 0.42, 1.32);
  }
});

function endPointer(e) {
  const wasTap = dragOrigin && e.pointerId === dragOrigin.id && dragDistance < 6;
  if (wasTap) handleClick(e.clientX, e.clientY);
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchDistance = 0;
  if (pointers.size === 0) {
    dragOrigin = null;
    canvas.classList.remove('dragging');
    canvas.style.cursor = hoveredId ? 'pointer' : 'grab';
  }
}

canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', () => {
  if (!pointers.size && hoveredId) {
    hoveredId = null;
    updateBodyVisuals();
  }
});

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  camState.targetZoom = clamp(camState.targetZoom * (1 + e.deltaY * 0.0012), 0.7, 1.6);
}, { passive: false });

/* ------------------------------------------------------------------ */
/* Frame loop                                                          */
/* ------------------------------------------------------------------ */

function updateOrbitTween(dt) {
  if (!orbitTween) return;
  orbitTween.t += dt;
  const k = Math.min(1, orbitTween.t / orbitTween.duration);
  const ease = 1 - Math.pow(1 - k, 3);
  for (let i = 0; i < bodies.length; i++) {
    bodies[i].angle = orbitTween.from[i] + (orbitTween.to[i] - orbitTween.from[i]) * ease;
  }
  updatePositions();
  if (k >= 1) {
    const resolve = orbitTween.resolve;
    orbitTween = null;
    resolve();
  }
}

function updateBodyAnimations(dt, t) {
  for (const b of bodies) {
    const obj = bodyObjects.get(b.id);
    if (!obj) continue;

    obj.mesh.rotation.y += dt * (b.style === 'gas' ? 0.10 : 0.045);
    const hovered = hoveredId === b.id && b.health > 0;
    const selected = selectedTarget === b.id && b.health > 0;
    const targetScale = hovered ? 1.07 : (selected ? 1.025 : 1);
    obj.mesh.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), Math.min(1, dt * 8));

    if (obj.ring) obj.ring.rotation.z += dt * 0.04;
    if (obj.selectRing.visible) {
      obj.selectRing.rotation.z += dt * 0.7;
      const pulse = 1 + Math.sin(t * 4.2) * 0.025;
      obj.selectRing.scale.setScalar(pulse);
    }
    if (obj.hoverRing.visible) obj.hoverRing.rotation.z -= dt * 0.5;

    if (obj.hitFlash > 0) {
      obj.hitFlash = Math.max(0, obj.hitFlash - dt * 2.8);
      obj.mesh.material.emissiveIntensity = 0.035 + obj.hitFlash * 0.75;
    }

    if (obj.shield) {
      const base = shields > 0 ? 0.07 + shields * 0.035 : 0.012;
      obj.shieldFlash = Math.max(0, obj.shieldFlash - dt * 2.6);
      obj.shield.material.opacity = base + obj.shieldFlash * 0.48;
      obj.shield.scale.setScalar(1 + obj.shieldFlash * 0.08);
      obj.shield.rotation.y += dt * 0.1;
    }
  }

  for (const turret of turrets) {
    turret.deploy = Math.min(1, turret.deploy + dt * 4.2);
    const x = turret.deploy;
    const ease = 1 + 2.7 * Math.pow(x - 1, 3) + 1.7 * Math.pow(x - 1, 2);
    turret.group.scale.setScalar(Math.max(0.001, ease));

    const target = getBody(selectedTarget);
    if (target && target.health > 0) {
      const p = playerBody();
      const local = new THREE.Vector3(target.x - p.x, 0, target.z - p.z)
        .applyQuaternion(turret.group.quaternion.clone().invert())
        .normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), local);
      turret.barrel.quaternion.slerp(q, Math.min(1, dt * 6));
    }
  }
}

function updateLabels() {
  camera.updateMatrixWorld();
  const v = new THREE.Vector3();
  for (const b of bodies) {
    const obj = bodyObjects.get(b.id);
    if (!obj) continue;
    v.set(b.x, b.radius + 3.0, b.z).project(camera);
    if (v.z > 1 || v.z < -1) {
      obj.labelEl.style.display = 'none';
      continue;
    }
    obj.labelEl.style.display = '';
    const x = (v.x * 0.5 + 0.5) * viewW;
    const y = (-v.y * 0.5 + 0.5) * viewH;
    obj.labelEl.style.transform = `translate(-50%,-100%) translate(${x}px, ${y}px)`;
  }
}

function updateEffects(dt, t) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life += dt;
    if (p.life >= p.duration) {
      scene.remove(p.sprite);
      p.sprite.material.dispose();
      particles.splice(i, 1);
      continue;
    }
    p.sprite.position.addScaledVector(p.vel, dt);
    p.vel.multiplyScalar(1 - dt * 1.8);
    const k = p.life / p.duration;
    p.sprite.material.opacity = 1 - k;
    p.sprite.scale.setScalar(p.baseScale * (1 + k * 1.8));
  }

  for (let i = flashes.length - 1; i >= 0; i--) {
    const f = flashes[i];
    f.life += dt;
    if (f.life >= f.duration) {
      scene.remove(f.sprite);
      f.sprite.material.dispose();
      flashes.splice(i, 1);
      continue;
    }
    const k = f.life / f.duration;
    f.sprite.material.opacity = 1 - k;
    f.sprite.scale.setScalar(f.startScale * (1 + k * 1.9));
  }

  for (let i = shockwaves.length - 1; i >= 0; i--) {
    const s = shockwaves[i];
    s.life += dt;
    if (s.life >= s.duration) {
      scene.remove(s.mesh);
      s.mesh.geometry.dispose();
      s.mesh.material.dispose();
      shockwaves.splice(i, 1);
      continue;
    }
    const k = s.life / s.duration;
    s.mesh.scale.setScalar(s.startScale * (1 + k * 6));
    s.mesh.material.opacity = (1 - k) * 0.75;
  }

  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const f = floatingTexts[i];
    f.life += dt;
    if (f.life >= f.duration) {
      scene.remove(f.sprite);
      if (f.sprite.material.map) f.sprite.material.map.dispose();
      f.sprite.material.dispose();
      floatingTexts.splice(i, 1);
      continue;
    }
    const k = f.life / f.duration;
    f.sprite.position.y = f.startY + k * 5;
    f.sprite.material.opacity = 1 - k;
  }

  for (const beam of beams) {
    beam.life += dt;
    beam.mesh.material.opacity = 0.5 + Math.sin(t * 44 + beam.life * 9) * 0.28;
    const pulse = 1 + Math.sin(t * 18) * 0.14;
    beam.impact.scale.setScalar(8 * pulse);
  }

  if (impactMarker.visible) {
    impactMarker.rotation.z += dt * 0.9;
  }
}

function updateSun(t) {
  if (!sunMesh) return;
  sunMesh.rotation.y += 0.0012;
  if (sunFlare) sunFlare.scale.setScalar(92 + Math.sin(t * 1.9) * 4);
  if (sunGlowA) sunGlowA.scale.setScalar(64 + Math.sin(t * 1.4) * 2.8);
  if (sunGlowB) sunGlowB.scale.setScalar(27 + Math.sin(t * 2.1) * 1.4);
  if (starGroup) starGroup.rotation.y += 0.00003;
  if (beltGroup) beltGroup.rotation.y += 0.00045;
}

let lastFrame = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  const t = now / 1000;

  updateOrbitTween(dt);
  updateCamera(dt);
  updateBodyAnimations(dt, t);
  updateProjectiles(dt);
  updateEffects(dt, t);
  updateSun(t);
  updateLabels();

  renderer.render(scene, camera);
}

/* ------------------------------------------------------------------ */
/* Bindings / init                                                     */
/* ------------------------------------------------------------------ */

document.querySelectorAll('.weapon-card').forEach(card => {
  card.addEventListener('click', () => {
    selectedWeapon = card.dataset.weapon;
    renderUI();
  });
});

$('deployBtn').addEventListener('click', deployWeapon);
$('beginFiringBtn').addEventListener('click', beginFiring);
$('skipTurnBtn').addEventListener('click', advanceTurn);
$('endTurnBtn').addEventListener('click', advanceTurn);
$('fireBtn').addEventListener('click', fireWeapon);
$('backBuildBtn').addEventListener('click', () => { if (!busy) setPhase('build'); });

$('angleSlider').addEventListener('input', e => {
  angleOffset = Number(e.target.value);
  $('angleValue').textContent = (angleOffset > 0 ? '+' : '') + angleOffset + '°';
  updateAimPreview();
});

$('powerSlider').addEventListener('input', e => {
  launchPower = Number(e.target.value);
  $('powerValue').textContent = launchPower.toFixed(1);
  updateAimPreview();
});

$('resetBtn').addEventListener('click', resetGame);
$('playAgainBtn').addEventListener('click', resetGame);

$('helpBtn').addEventListener('click', () => $('modal').classList.remove('hidden'));
$('closeModal').addEventListener('click', () => $('modal').classList.add('hidden'));
$('gotItBtn').addEventListener('click', () => $('modal').classList.add('hidden'));
$('modal').addEventListener('click', e => {
  if (e.target === $('modal')) $('modal').classList.add('hidden');
});

$('soundBtn').addEventListener('click', () => {
  soundOn = !soundOn;
  $('soundBtn').style.color = soundOn ? '#55d5da' : '';
  $('soundBtn').textContent = soundOn ? '♫' : '♩';
  showToast(soundOn ? 'SOUND ENABLED' : 'SOUND MUTED');
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') $('modal').classList.add('hidden');
});

window.addEventListener('resize', resize);
if (window.ResizeObserver) {
  new ResizeObserver(resize).observe(canvas.parentElement);
}

buildStars();
buildSun();
buildOrbits();
buildBelt();
buildNebula();
buildPreview();
resize();
resetGame();
requestAnimationFrame(frame);
