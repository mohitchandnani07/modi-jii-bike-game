import * as THREE from 'three';
import { CHAR_MAP, LIVERIES } from './data';
import { createGlowSpriteTexture, createIndianFlagTexture, createTruckBackTexture } from './textures';
import type { CharacterId, ShowcaseAnim, TimeOfDay, TrackTheme } from './types';

export interface RacerRig {
  root: THREE.Group;
  tiltGroup: THREE.Group;
  bikeGroup: THREE.Group;
  wheels: THREE.Object3D[];
  riderGroup: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  nitroLeft: THREE.Mesh;
  nitroRight: THREE.Mesh;
  headlightCone: THREE.Mesh;
  tailLightMat: THREE.MeshBasicMaterial;
  flagMesh: THREE.Mesh;
  bodyMaterials: THREE.MeshStandardMaterial[];
  shadowBlob: THREE.Mesh;
  ragdollPivot: THREE.Group;
}

export interface TrafficRig {
  mesh: THREE.Group;
  kind: 'car' | 'auto' | 'truck' | 'bus';
  halfWidth: number;
  halfLength: number;
  height: number;
  wheels: THREE.Object3D[];
  headlightGlows: THREE.Object3D[];
}

// Shared textures cached once
let cachedTruckBack: THREE.CanvasTexture | null = null;
let cachedFlagTex: THREE.CanvasTexture | null = null;
let cachedGlowTex: THREE.CanvasTexture | null = null;

function getTruckBackTex(): THREE.CanvasTexture {
  if (!cachedTruckBack) cachedTruckBack = createTruckBackTexture();
  return cachedTruckBack;
}

function getFlagTex(): THREE.CanvasTexture {
  if (!cachedFlagTex) cachedFlagTex = createIndianFlagTexture();
  return cachedFlagTex;
}

function getGlowTex(): THREE.CanvasTexture {
  if (!cachedGlowTex) cachedGlowTex = createGlowSpriteTexture('#fff4b8');
  return cachedGlowTex;
}

function stdMat(color: string | number, roughness = 0.55, metalness = 0.15): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function createWheel(radius: number, width: number, rimColor: string): THREE.Group {
  const wheel = new THREE.Group();
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 16),
    stdMat('#17181c', 0.85, 0.05)
  );
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  wheel.add(tire);

  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.02, 12),
    stdMat(rimColor, 0.35, 0.72)
  );
  rim.rotation.z = Math.PI / 2;
  wheel.add(rim);

  // Spokes so rotation is super visible!
  const spokeMat = stdMat('#d4d4d8', 0.3, 0.8);
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.03, radius * 1.15, 0.045),
      spokeMat
    );
    spoke.rotation.x = (i * Math.PI) / 3;
    wheel.add(spoke);
  }
  return wheel;
}

export function buildRacerRig(charId: CharacterId, liveryId = 'default'): RacerRig {
  const def = CHAR_MAP[charId];
  const livery = LIVERIES.find((l) => l.id === liveryId) || LIVERIES[0];
  const primaryCol = livery.primary || def.accentColor;
  const secondaryCol = livery.secondary || def.secondaryColor;
  const trimCol = livery.trim || '#fbbf24';

  const root = new THREE.Group();
  const tiltGroup = new THREE.Group();
  root.add(tiltGroup);

  const bikeGroup = new THREE.Group();
  tiltGroup.add(bikeGroup);

  // Ground contact shadow blob (great on low graphics too)
  const shadowBlob = new THREE.Mesh(
    new THREE.CircleGeometry(1.15, 16),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  shadowBlob.rotation.x = -Math.PI / 2;
  shadowBlob.scale.set(0.85, 1.85, 1);
  shadowBlob.position.y = 0.03;
  root.add(shadowBlob);

  const primaryMat = stdMat(primaryCol, 0.28, 0.55);
  const secondaryMat = stdMat(secondaryCol, 0.35, 0.4);
  const trimMat = stdMat(trimCol, 0.3, 0.65);
  const metalMat = stdMat('#94a3b8', 0.28, 0.8);
  const darkMat = stdMat('#1f2937', 0.65, 0.25);

  const bodyMaterials = [primaryMat, secondaryMat, trimMat];

  // Style variations for 6 distinct bikes
  const isScooter = def.bikeStyle === 'scooter';
  const isChopper = def.bikeStyle === 'chopper';
  const isCruiser = def.bikeStyle === 'cruiser';
  const isSuper = def.bikeStyle === 'superbike';

  const wheelRadius = isScooter ? 0.34 : isChopper ? 0.44 : 0.41;
  const wheelWidth = isCruiser || isChopper ? 0.24 : 0.2;
  const rearZ = isChopper ? 0.96 : 0.82;
  const frontZ = isChopper ? -1.04 : -0.88;

  const rearWheel = createWheel(wheelRadius, wheelWidth, trimCol);
  rearWheel.position.set(0, wheelRadius, rearZ);
  bikeGroup.add(rearWheel);

  const frontWheel = createWheel(wheelRadius * (isChopper ? 1.05 : 1), wheelWidth * 0.88, trimCol);
  frontWheel.position.set(0, wheelRadius * (isChopper ? 1.05 : 1), frontZ);
  bikeGroup.add(frontWheel);

  const wheels: THREE.Object3D[] = [rearWheel, frontWheel];

  // Main chassis / engine block
  const engine = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.48, 0.9),
    darkMat
  );
  engine.position.set(0, 0.54, 0.05);
  engine.castShadow = true;
  bikeGroup.add(engine);

  // Fuel tank / body shell
  const tankW = isScooter ? 0.58 : isCruiser ? 0.58 : 0.5;
  const tankH = isScooter ? 0.52 : 0.42;
  const tankL = isSuper ? 1.25 : 1.02;
  const tank = new THREE.Mesh(
    new THREE.BoxGeometry(tankW, tankH, tankL),
    primaryMat
  );
  tank.position.set(0, isScooter ? 0.68 : 0.88, isScooter ? 0.28 : -0.18);
  tank.rotation.x = isSuper ? -0.18 : -0.06;
  tank.castShadow = true;
  bikeGroup.add(tank);

  // Racing fairing / front shield
  if (isScooter) {
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.78, 0.18), primaryMat);
    shield.position.set(0, 0.86, -0.58);
    shield.rotation.x = 0.22;
    shield.castShadow = true;
    bikeGroup.add(shield);
  } else {
    const fairing = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.46, 0.58), secondaryMat);
    fairing.position.set(0, 0.96, -0.68);
    fairing.rotation.x = isSuper ? 0.42 : 0.2;
    fairing.castShadow = true;
    bikeGroup.add(fairing);

    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.28, 0.08),
      new THREE.MeshStandardMaterial({
        color: '#0ea5e9',
        transparent: true,
        opacity: 0.72,
        roughness: 0.1,
        metalness: 0.5,
      })
    );
    visor.position.set(0, 1.22, -0.78);
    visor.rotation.x = 0.5;
    bikeGroup.add(visor);
  }

  // Side accent strips
  const sideStripL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.92), trimMat);
  sideStripL.position.set(-tankW / 2 - 0.01, 0.88, -0.12);
  bikeGroup.add(sideStripL);
  const sideStripR = sideStripL.clone();
  sideStripR.position.x = tankW / 2 + 0.01;
  bikeGroup.add(sideStripR);

  // Seat
  const seat = new THREE.Mesh(
    new THREE.BoxGeometry(0.48, 0.18, 0.86),
    stdMat('#1f1f24', 0.82, 0.05)
  );
  seat.position.set(0, isChopper ? 0.72 : 0.84, 0.38);
  seat.castShadow = true;
  bikeGroup.add(seat);

  // Tail cowl & backrest for chopper/cruiser
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.44), primaryMat);
  tail.position.set(0, 0.92, 0.88);
  tail.rotation.x = 0.18;
  tail.castShadow = true;
  bikeGroup.add(tail);

  if (isChopper || isCruiser) {
    const sissyBar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.52, 0.08), metalMat);
    sissyBar.position.set(0, 1.18, 0.98);
    sissyBar.rotation.x = -0.18;
    bikeGroup.add(sissyBar);
  }

  // Front forks
  const forkHeight = isChopper ? 1.18 : 0.92;
  for (const sx of [-0.16, 0.16]) {
    const fork = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, forkHeight, 8),
      metalMat
    );
    fork.position.set(sx, 0.78, frontZ * 0.82);
    fork.rotation.x = isChopper ? 0.42 : 0.24;
    bikeGroup.add(fork);
  }

  // Handlebars
  const bar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.032, isChopper ? 1.05 : 0.86, 8),
    metalMat
  );
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, isChopper ? 1.32 : 1.18, -0.58);
  bikeGroup.add(bar);

  for (const sx of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.18, 8), darkMat);
    grip.rotation.z = Math.PI / 2;
    grip.position.set(sx * (isChopper ? 0.48 : 0.4), isChopper ? 1.32 : 1.18, -0.56);
    bikeGroup.add(grip);
  }

  // Dual exhaust pipes
  for (const sx of [-0.28, 0.28]) {
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.075, 0.92, 10),
      metalMat
    );
    pipe.rotation.x = Math.PI / 2 - 0.1;
    pipe.position.set(sx, 0.46, 0.56);
    pipe.castShadow = true;
    bikeGroup.add(pipe);
  }

  // Nitro flame cones!
  const nitroMatL = new THREE.MeshBasicMaterial({
    color: '#00f5d4',
    transparent: true,
    opacity: 0.9,
  });
  const nitroLeft = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.15, 10), nitroMatL);
  nitroLeft.rotation.x = Math.PI / 2;
  nitroLeft.position.set(-0.28, 0.5, 1.56);
  nitroLeft.visible = false;
  bikeGroup.add(nitroLeft);

  const nitroRight = nitroLeft.clone();
  nitroRight.position.x = 0.28;
  nitroRight.visible = false;
  bikeGroup.add(nitroRight);

  // Headlight + ground light cone
  const hlBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 10, 10),
    new THREE.MeshBasicMaterial({ color: '#fff8c9' })
  );
  hlBulb.position.set(0, 1.0, -0.94);
  bikeGroup.add(hlBulb);

  const headlightBeamCanvas = document.createElement('canvas');
  headlightBeamCanvas.width = 128;
  headlightBeamCanvas.height = 256;
  const hctx = headlightBeamCanvas.getContext('2d')!;
  const hgrad = hctx.createLinearGradient(0, 256, 0, 0);
  hgrad.addColorStop(0, 'rgba(255, 244, 184, 0.55)');
  hgrad.addColorStop(0.55, 'rgba(255, 238, 150, 0.22)');
  hgrad.addColorStop(1, 'rgba(255, 238, 150, 0.0)');
  hctx.fillStyle = hgrad;
  hctx.beginPath();
  hctx.moveTo(52, 256);
  hctx.lineTo(76, 256);
  hctx.lineTo(128, 0);
  hctx.lineTo(0, 0);
  hctx.closePath();
  hctx.fill();
  const headlightBeamTex = new THREE.CanvasTexture(headlightBeamCanvas);
  headlightBeamTex.colorSpace = THREE.SRGBColorSpace;

  const headlightCone = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 13.5),
    new THREE.MeshBasicMaterial({
      map: headlightBeamTex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  headlightCone.rotation.x = -Math.PI / 2;
  headlightCone.position.set(0, 0.06, -7.2);
  headlightCone.visible = false;
  bikeGroup.add(headlightCone);

  // Brake / Taillight
  const tailLightMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
  const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.08), tailLightMat);
  tailLight.position.set(0, 0.94, 1.12);
  bikeGroup.add(tailLight);

  // Festive mini Indian flag pennant waving at rear!
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.95, 6), metalMat);
  pole.position.set(0.24, 1.38, 1.0);
  bikeGroup.add(pole);

  const flagMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.28, 3, 1),
    new THREE.MeshBasicMaterial({ map: getFlagTex(), side: THREE.DoubleSide })
  );
  flagMesh.position.set(0.24, 1.72, 1.21);
  flagMesh.rotation.y = Math.PI / 2;
  bikeGroup.add(flagMesh);

  // ---- Articulated Parody Character ----
  const ragdollPivot = new THREE.Group();
  tiltGroup.add(ragdollPivot);

  const riderGroup = new THREE.Group();
  riderGroup.position.set(0, isChopper ? 0.8 : 0.92, 0.34);
  ragdollPivot.add(riderGroup);

  const skinMat = stdMat(def.skinColor, 0.65, 0.05);
  const outfitMat = stdMat(def.outfitColor, 0.72, 0.05);
  const outfitAccentMat = stdMat(def.outfitAccent, 0.6, 0.08);
  const hairMat = stdMat(def.hairColor, 0.8, 0.04);
  const darkShoeMat = stdMat('#1f2937', 0.7, 0.15);

  const torso = new THREE.Group();
  riderGroup.add(torso);

  // Lower kurta / jacket base
  const hipBlock = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.28, 0.34), outfitMat);
  hipBlock.position.set(0, 0.14, 0);
  hipBlock.castShadow = true;
  torso.add(hipBlock);

  // Chest / vest (Nehru jacket / kurta / polo)
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.62, 0.34), outfitAccentMat);
  chest.position.set(0, 0.52, 0);
  chest.castShadow = true;
  torso.add(chest);

  // Inner shirt/kurta front stripe
  const frontV = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.58, 0.36), outfitMat);
  frontV.position.set(0, 0.52, 0);
  torso.add(frontV);

  // Saree diagonal drape for Didi Turbo
  if (def.hasSareeTrim) {
    const sash = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.12, 0.38), outfitAccentMat);
    sash.position.set(0, 0.52, 0);
    sash.rotation.z = -0.6;
    torso.add(sash);
  }

  // Signature Muffler for Kejru Ji
  if (def.hasMuffler) {
    const mufflerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.075, 8, 16),
      stdMat('#9b2226', 0.85, 0.02)
    );
    mufflerRing.rotation.x = Math.PI / 2;
    mufflerRing.position.set(0, 0.84, 0.02);
    torso.add(mufflerRing);

    const scarfTail = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.45, 0.06),
      stdMat('#9b2226', 0.85, 0.02)
    );
    scarfTail.position.set(0.14, 0.64, 0.22);
    scarfTail.rotation.x = 0.45;
    torso.add(scarfTail);
  }

  // Head
  const head = new THREE.Group();
  head.position.set(0, 1.04, -0.02);
  torso.add(head);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), skinMat);
  cranium.scale.set(0.96, 1.08, 0.98);
  cranium.castShadow = true;
  head.add(cranium);

  // Hair cap
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.25, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hair.position.set(0, 0.02, 0.02);
  hair.rotation.x = 0.2;
  head.add(hair);

  // Side ears
  for (const sx of [-0.22, 0.22]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), skinMat);
    ear.position.set(sx, 0, 0);
    head.add(ear);
  }

  // Eyes (facing -Z forward!)
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#111827' });
  for (const sx of [-0.08, 0.08]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), eyeMat);
    eye.position.set(sx, 0.04, -0.22);
    head.add(eye);
  }

  // Nose
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.1, 6), skinMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.set(0, 0.0, -0.26);
  head.add(nose);

  // Glasses / Sunglasses
  if (def.hasGlasses || def.hasSunglasses) {
    const lensColor = def.hasSunglasses ? '#09090b' : '#cbd5e1';
    const frameMat = stdMat(def.hasSunglasses ? '#f5b700' : '#1f2937', 0.25, 0.7);
    const lensMat = new THREE.MeshStandardMaterial({
      color: lensColor,
      transparent: !def.hasSunglasses,
      opacity: def.hasSunglasses ? 0.96 : 0.35,
      metalness: def.hasSunglasses ? 0.8 : 0.2,
      roughness: 0.15,
    });
    for (const sx of [-0.085, 0.085]) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.075, 0.025), frameMat);
      rim.position.set(sx, 0.045, -0.238);
      head.add(rim);
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.055, 0.03), lensMat);
      lens.position.set(sx, 0.045, -0.24);
      head.add(lens);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.025), frameMat);
    bridge.position.set(0, 0.05, -0.242);
    head.add(bridge);
  }

  // Beard / Mustache
  if (def.hasBeard) {
    const beard = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 10, 8, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55),
      hairMat
    );
    beard.scale.set(0.95, 0.95, 0.9);
    beard.position.set(0, -0.04, -0.04);
    head.add(beard);
  }
  if (def.hasMustache) {
    const stache = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.045, 0.06), hairMat);
    stache.position.set(0, -0.05, -0.22);
    head.add(stache);
  }

  // Arms
  const makeArm = (side: -1 | 1): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.31, 0.72, -0.02);
    const upper = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.07, 0.42, 8),
      outfitMat
    );
    upper.position.set(0, -0.18, -0.12);
    upper.rotation.x = 0.65;
    upper.castShadow = true;
    arm.add(upper);

    const forearm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.055, 0.38, 8),
      skinMat
    );
    forearm.position.set(side * -0.02, -0.28, -0.44);
    forearm.rotation.x = 1.25;
    arm.add(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), skinMat);
    hand.position.set(side * -0.04, -0.28, -0.62);
    arm.add(hand);
    return arm;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  torso.add(leftArm, rightArm);

  // Articulated Legs (for hilarious sideways kick!)
  const makeLeg = (side: -1 | 1): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.24, 0.14, 0.02);

    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.085, 0.48, 8),
      outfitMat
    );
    thigh.position.set(0, -0.16, -0.14);
    thigh.rotation.x = 0.75;
    thigh.castShadow = true;
    leg.add(thigh);

    const shin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.065, 0.44, 8),
      outfitMat
    );
    shin.position.set(0, -0.42, -0.22);
    shin.rotation.x = -0.3;
    shin.castShadow = true;
    leg.add(shin);

    // Big funny shoe / chappal for extra kick comedy!
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.28), darkShoeMat);
    shoe.position.set(0, -0.62, -0.28);
    leg.add(shoe);

    return leg;
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  riderGroup.add(leftLeg, rightLeg);

  // Forward lean posture on bike
  torso.rotation.x = isSuper ? 0.42 : isChopper ? -0.05 : 0.22;

  return {
    root,
    tiltGroup,
    bikeGroup,
    wheels,
    riderGroup,
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    nitroLeft,
    nitroRight,
    headlightCone,
    tailLightMat,
    flagMesh,
    bodyMaterials,
    shadowBlob,
    ragdollPivot,
  };
}

export function applyLiveryToRig(rig: RacerRig, charId: CharacterId, liveryId: string): void {
  const def = CHAR_MAP[charId];
  const livery = LIVERIES.find((l) => l.id === liveryId) || LIVERIES[0];
  rig.bodyMaterials[0].color.set(livery.primary || def.accentColor);
  rig.bodyMaterials[1].color.set(livery.secondary || def.secondaryColor);
  rig.bodyMaterials[2].color.set(livery.trim || '#fbbf24');
}

export function animateShowcaseRig(
  rig: RacerRig,
  anim: ShowcaseAnim,
  t: number
): void {
  // Reset defaults
  rig.tiltGroup.rotation.set(0, 0, 0);
  rig.ragdollPivot.position.set(0, 0, 0);
  rig.ragdollPivot.rotation.set(0, 0, 0);
  rig.torso.rotation.set(0.16, 0, 0);
  rig.head.rotation.set(0, 0, 0);
  rig.leftArm.rotation.set(0, 0, 0);
  rig.rightArm.rotation.set(0, 0, 0);
  rig.leftLeg.rotation.set(0, 0, 0);
  rig.rightLeg.rotation.set(0, 0, 0);
  rig.nitroLeft.visible = false;
  rig.nitroRight.visible = false;
  rig.bikeGroup.position.y = Math.sin(t * 9) * 0.012;
  rig.flagMesh.rotation.y = Math.PI / 2 + Math.sin(t * 8) * 0.16;

  if (anim === 'idle') {
    rig.head.rotation.y = Math.sin(t * 1.4) * 0.2;
    rig.torso.rotation.z = Math.sin(t * 1.8) * 0.04;
  } else if (anim === 'wave') {
    rig.rightArm.rotation.x = -1.6;
    rig.rightArm.rotation.z = -0.7 + Math.sin(t * 9) * 0.35;
    rig.head.rotation.y = Math.sin(t * 3.5) * 0.22;
    rig.torso.rotation.z = Math.sin(t * 3) * 0.08;
  } else if (anim === 'kick') {
    const phase = (t * 2.2) % 1;
    const kickAmt = phase < 0.35 ? Math.sin((phase / 0.35) * Math.PI) : 0;
    rig.rightLeg.rotation.z = kickAmt * 1.38;
    rig.rightLeg.rotation.x = -kickAmt * 0.25;
    rig.torso.rotation.z = -kickAmt * 0.28;
    rig.leftArm.rotation.z = kickAmt * 0.5;
    rig.tiltGroup.rotation.z = -kickAmt * 0.12;
  } else if (anim === 'victory') {
    rig.torso.position.y = Math.abs(Math.sin(t * 6)) * 0.12;
    rig.leftArm.rotation.x = -2.1 + Math.sin(t * 10) * 0.22;
    rig.rightArm.rotation.x = -2.1 - Math.sin(t * 10) * 0.22;
    rig.leftArm.rotation.z = 0.45;
    rig.rightArm.rotation.z = -0.45;
    rig.head.rotation.y = Math.sin(t * 4) * 0.3;
    rig.nitroLeft.visible = true;
    rig.nitroRight.visible = true;
    const ns = 0.65 + Math.sin(t * 25) * 0.25;
    rig.nitroLeft.scale.set(ns, ns, ns);
    rig.nitroRight.scale.set(ns, ns, ns);
  } else if (anim === 'lose') {
    rig.torso.rotation.x = 0.45;
    rig.head.rotation.y = Math.sin(t * 6.5) * 0.38;
    rig.head.rotation.x = 0.25;
    rig.rightArm.rotation.x = -1.1;
    rig.rightArm.rotation.z = 0.35;
    rig.tiltGroup.rotation.z = Math.sin(t * 1.5) * 0.04;
  }
}

// ---- Indian Traffic Vehicles ----
export function buildTrafficVehicle(
  kind: 'car' | 'auto' | 'truck' | 'bus',
  time: TimeOfDay
): TrafficRig {
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const headlightGlows: THREE.Object3D[] = [];

  const isNight = time === 'night';
  const glassMat = stdMat(isNight ? '#334155' : '#93c5fd', 0.15, 0.7);
  const darkMat = stdMat('#1f2937', 0.7, 0.2);

  const addHeadlights = (w: number, y: number, z: number) => {
    for (const sx of [-w / 2 + 0.22, w / 2 - 0.22]) {
      const lamp = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.14, 0.06),
        new THREE.MeshBasicMaterial({ color: '#fef9c3' })
      );
      lamp.position.set(sx, y, z);
      group.add(lamp);

      if (isNight) {
        const sprite = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: getGlowTex(),
            color: '#fef08a',
            transparent: true,
            opacity: 0.75,
            depthWrite: false,
          })
        );
        sprite.scale.set(1.3, 1.3, 1);
        sprite.position.set(sx, y, z - 0.15);
        group.add(sprite);
        headlightGlows.push(sprite);
      }
    }
  };

  const addTaillights = (w: number, y: number, z: number) => {
    for (const sx of [-w / 2 + 0.22, w / 2 - 0.22]) {
      const lamp = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.14, 0.06),
        new THREE.MeshBasicMaterial({ color: '#ef4444' })
      );
      lamp.position.set(sx, y, z);
      group.add(lamp);
    }
  };

  const addWheelPair = (xOff: number, r: number, z: number) => {
    for (const sx of [-xOff, xOff]) {
      const w = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, 0.22, 12),
        stdMat('#111827', 0.9, 0.05)
      );
      w.rotation.z = Math.PI / 2;
      w.position.set(sx, r, z);
      w.castShadow = true;
      group.add(w);
      wheels.push(w);
    }
  };

  let halfWidth = 1.05;
  let halfLength = 2.1;
  let height = 1.5;

  if (kind === 'car') {
    const colors = ['#f8fafc', '#ef4444', '#3b82f6', '#eab308', '#14b8a6', '#f97316'];
    const bodyCol = colors[Math.floor(Math.random() * colors.length)];
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.72, 4.0), stdMat(bodyCol, 0.3, 0.5));
    body.position.y = 0.68;
    body.castShadow = true;
    group.add(body);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.58, 2.0), stdMat(bodyCol, 0.3, 0.45));
    cabin.position.set(0, 1.28, 0.1);
    cabin.castShadow = true;
    group.add(cabin);

    const winF = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.44, 0.08), glassMat);
    winF.position.set(0, 1.28, -0.92);
    group.add(winF);
    const winB = winF.clone();
    winB.position.z = 1.12;
    group.add(winB);

    addWheelPair(0.92, 0.36, -1.22);
    addWheelPair(0.92, 0.36, 1.22);
    addHeadlights(1.9, 0.7, -2.02);
    addTaillights(1.9, 0.74, 2.02);

    halfWidth = 1.02;
    halfLength = 2.05;
    height = 1.56;
  } else if (kind === 'auto') {
    // Classic yellow-green/black Indian auto-rickshaw!
    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.7, 2.45), stdMat('#14532d', 0.5, 0.2));
    lower.position.y = 0.62;
    lower.castShadow = true;
    group.add(lower);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.92, 2.2), stdMat('#facc15', 0.45, 0.15));
    canopy.position.set(0, 1.38, 0.1);
    canopy.castShadow = true;
    group.add(canopy);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 2.34), darkMat);
    roof.position.set(0, 1.88, 0.1);
    group.add(roof);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.52, 0.08), glassMat);
    windshield.position.set(0, 1.34, -1.04);
    group.add(windshield);

    const frontW = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.2, 10),
      stdMat('#111827', 0.9, 0.05)
    );
    frontW.rotation.z = Math.PI / 2;
    frontW.position.set(0, 0.28, -0.96);
    group.add(frontW);
    wheels.push(frontW);
    addWheelPair(0.7, 0.28, 0.85);
    addHeadlights(0.9, 0.72, -1.24);
    addTaillights(1.42, 0.72, 1.24);

    halfWidth = 0.82;
    halfLength = 1.3;
    height = 1.92;
  } else if (kind === 'truck') {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.38, 2.05, 1.95), stdMat('#f97316', 0.4, 0.2));
    cab.position.set(0, 1.55, -2.55);
    cab.castShadow = true;
    group.add(cab);

    const crown = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.4, 1.1), stdMat('#facc15', 0.4, 0.3));
    crown.position.set(0, 2.75, -2.3);
    group.add(crown);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.8, 0.08), glassMat);
    windshield.position.set(0, 1.9, -3.54);
    group.add(windshield);

    // Decorated wooden cargo box with "HORN OK PLEASE" rear!
    const cargoMat = stdMat('#b45309', 0.65, 0.1);
    const backMat = new THREE.MeshStandardMaterial({
      map: getTruckBackTex(),
      roughness: 0.45,
      metalness: 0.1,
    });
    const cargo = new THREE.Mesh(
      new THREE.BoxGeometry(2.5, 2.55, 5.2),
      [cargoMat, cargoMat, cargoMat, cargoMat, backMat, cargoMat]
    );
    cargo.position.set(0, 1.88, 1.08);
    cargo.castShadow = true;
    group.add(cargo);

    addWheelPair(1.16, 0.52, -2.35);
    addWheelPair(1.16, 0.52, 0.5);
    addWheelPair(1.16, 0.52, 2.45);
    addHeadlights(2.3, 0.9, -3.55);
    addTaillights(2.4, 0.86, 3.7);

    halfWidth = 1.32;
    halfLength = 3.68;
    height = 3.15;
  } else {
    // State Express Bus
    const bodyColors = ['#dc2626', '#2563eb', '#16a34a'];
    const c = bodyColors[Math.floor(Math.random() * bodyColors.length)];
    const busBody = new THREE.Mesh(
      new THREE.BoxGeometry(2.55, 2.5, 8.2),
      stdMat(c, 0.35, 0.3)
    );
    busBody.position.set(0, 1.8, 0);
    busBody.castShadow = true;
    group.add(busBody);

    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(2.58, 0.28, 8.22),
      stdMat('#fef08a', 0.4, 0.2)
    );
    stripe.position.set(0, 1.25, 0);
    group.add(stripe);

    const windows = new THREE.Mesh(new THREE.BoxGeometry(2.59, 0.72, 7.2), glassMat);
    windows.position.set(0, 2.15, -0.1);
    group.add(windows);

    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(2.25, 1.0, 0.08), glassMat);
    frontGlass.position.set(0, 2.0, -4.12);
    group.add(frontGlass);

    addWheelPair(1.2, 0.52, -2.6);
    addWheelPair(1.2, 0.52, 2.6);
    addHeadlights(2.4, 0.9, -4.12);
    addTaillights(2.4, 0.95, 4.12);

    halfWidth = 1.34;
    halfLength = 4.15;
    height = 3.1;
  }

  return { mesh: group, kind, halfWidth, halfLength, height, wheels, headlightGlows };
}

// ---- Roadside Indian Scenery Props ----
export function buildRoadsideProp(theme: TrackTheme, time: TimeOfDay, side: -1 | 1): THREE.Group {
  const g = new THREE.Group();
  const isNight = time === 'night';
  const r = Math.random();

  if (theme === 'city') {
    // Colorful Indian shop / apartment building
    const h = 5 + Math.random() * 10;
    const w = 4.2 + Math.random() * 2.5;
    const d = 4.5 + Math.random() * 2;
    const cols = ['#fb923c', '#facc15', '#38bdf8', '#f472b6', '#a78bfa', '#e2e8f0', '#4ade80'];
    const col = cols[Math.floor(Math.random() * cols.length)];
    const bldg = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stdMat(col, 0.7, 0.08));
    bldg.position.set(0, h / 2, 0);
    bldg.castShadow = true;
    bldg.receiveShadow = true;
    g.add(bldg);

    // Signboard facing road
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.85, d * 0.85),
      new THREE.MeshBasicMaterial({
        color: r > 0.5 ? '#ff7b00' : '#00f5d4',
      })
    );
    sign.position.set(-side * (w / 2 + 0.1), 2.8, 0);
    g.add(sign);

    // Windows grid
    const winMat = new THREE.MeshBasicMaterial({
      color: isNight ? '#fde68a' : '#1e293b',
    });
    const rows = Math.max(1, Math.floor((h - 3.5) / 2.2));
    for (let ry = 0; ry < rows; ry++) {
      for (const rz of [-1.2, 0, 1.2]) {
        if (isNight && Math.random() < 0.35) continue;
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.8, 0.65), winMat);
        win.position.set(-side * (w / 2 + 0.06), 4.4 + ry * 2.1, rz);
        g.add(win);
      }
    }
    return g;
  }

  if (theme === 'rally' && r < 0.55) {
    // Festive tent / cheering crowd cluster!
    const crowdCols = ['#ff7b00', '#138808', '#1d7bff', '#facc15', '#ec4899', '#ffffff'];
    for (let i = 0; i < 6; i++) {
      const person = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.95, 0.42),
        stdMat(crowdCols[i % crowdCols.length], 0.75, 0.05)
      );
      body.position.y = 0.85;
      person.add(body);
      const hd = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 8, 8),
        stdMat('#d49a6a', 0.7, 0.05)
      );
      hd.position.y = 1.56;
      person.add(hd);
      person.position.set((Math.random() - 0.5) * 2.5, 0, (i - 2.5) * 1.15);
      g.add(person);
    }

    // Tall Indian flag pole behind crowd
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.08, 6.2, 6),
      stdMat('#e5e7eb', 0.3, 0.7)
    );
    pole.position.set(side * 1.6, 3.1, 0);
    g.add(pole);

    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 1.4),
      new THREE.MeshBasicMaterial({ map: getFlagTex(), side: THREE.DoubleSide })
    );
    flag.position.set(side * 0.55, 5.4, 0);
    g.add(flag);
    return g;
  }

  // Highway mix: trees, flag poles, roadside chai dhaba!
  if (r < 0.22) {
    // Roadside Chai Dhaba stall
    const base = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.5, 4.2), stdMat('#fef3c7', 0.8, 0.05));
    base.position.y = 1.25;
    base.castShadow = true;
    g.add(base);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.35, 5.0), stdMat('#ea580c', 0.65, 0.1));
    roof.position.y = 2.65;
    roof.rotation.z = side * 0.1;
    g.add(roof);
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.65, 2.8),
      new THREE.MeshBasicMaterial({ color: '#facc15' })
    );
    sign.position.set(-side * 1.8, 3.1, 0);
    g.add(sign);
  } else if (r < 0.42) {
    // Tall Indian Tricolor flag
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.09, 6.8, 6),
      stdMat('#e5e7eb', 0.3, 0.7)
    );
    pole.position.y = 3.4;
    g.add(pole);
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 1.45),
      new THREE.MeshBasicMaterial({ map: getFlagTex(), side: THREE.DoubleSide })
    );
    flag.position.set(-side * 1.15, 5.95, 0);
    g.add(flag);
  } else {
    // Lush Mango / Banyan style tree
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.36, 2.8 + Math.random() * 1.4, 7),
      stdMat('#6b4423', 0.9, 0.02)
    );
    trunk.position.y = 1.4;
    trunk.castShadow = true;
    g.add(trunk);

    const leafCol = isNight ? '#1b4332' : r > 0.7 ? '#2d6a4f' : '#40916c';
    const crown = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.9 + Math.random() * 0.8, 0),
      stdMat(leafCol, 0.82, 0.02)
    );
    crown.position.y = 3.8 + Math.random() * 0.8;
    crown.scale.set(1.15, 0.88, 1.15);
    crown.castShadow = true;
    g.add(crown);
  }

  return g;
}

export function buildStreetlight(side: -1 | 1, time: TimeOfDay): THREE.Group {
  const g = new THREE.Group();
  const poleMat = stdMat('#475569', 0.4, 0.7);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 6.2, 6), poleMat);
  mast.position.y = 3.1;
  g.add(mast);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.1, 0.1), poleMat);
  arm.position.set(-side * 0.95, 6.1, 0);
  g.add(arm);

  const isNight = time === 'night';
  const bulb = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.14, 0.25),
    new THREE.MeshBasicMaterial({ color: isNight ? '#fef08a' : '#cbd5e1' })
  );
  bulb.position.set(-side * 1.85, 6.0, 0);
  g.add(bulb);

  if (isNight) {
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getGlowTex(),
        color: '#fde047',
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      })
    );
    glow.scale.set(3.4, 3.4, 1);
    glow.position.set(-side * 1.85, 5.9, 0);
    g.add(glow);
  }

  return g;
}

export function buildOverheadArch(
  tex: THREE.CanvasTexture,
  isFinish = false,
  isRally = false
): THREE.Group {
  const g = new THREE.Group();
  const pillarMat = stdMat(isFinish ? '#f5b700' : isRally ? '#ff7b00' : '#334155', 0.4, 0.55);

  for (const sx of [-9.4, 9.4]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.85, 7.6, 0.85), pillarMat);
    p.position.set(sx, 3.8, 0);
    p.castShadow = true;
    g.add(p);

    // Tricolor wrap bands
    const topBand = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.65, 0.95),
      new THREE.MeshBasicMaterial({ color: '#ff7b00' })
    );
    topBand.position.set(sx, 6.4, 0);
    g.add(topBand);
    const botBand = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.65, 0.95),
      new THREE.MeshBasicMaterial({ color: '#138808' })
    );
    botBand.position.set(sx, 1.4, 0);
    g.add(botBand);
  }

  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(19.6, isFinish ? 2.4 : 2.1, 0.5),
    new THREE.MeshBasicMaterial({ map: tex })
  );
  banner.position.set(0, 6.9, 0);
  g.add(banner);

  // Marigold garland dots under arch on rally or finish
  if (isRally || isFinish) {
    for (let x = -8; x <= 8; x += 1.0) {
      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 6, 6),
        new THREE.MeshBasicMaterial({ color: Math.abs(x) % 2 === 0 ? '#ff9900' : '#ffd000' })
      );
      ball.position.set(x, 5.55 - Math.abs(Math.sin(x * 0.45)) * 0.35, 0.32);
      g.add(ball);
    }
  }

  return g;
}
