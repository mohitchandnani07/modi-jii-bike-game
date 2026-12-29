import * as THREE from 'three';
import { AudioEngine } from './audio';
import {
  CHAR_MAP,
  CHARACTERS,
  GENERAL_BANTER,
  KICK_POPUPS,
  LANE_CENTERS,
  ROAD_WIDTH,
} from './data';
import {
  animateShowcaseRig,
  applyLiveryToRig,
  buildOverheadArch,
  buildRacerRig,
  buildRoadsideProp,
  buildStreetlight,
  buildTrafficVehicle,
  type RacerRig,
  type TrafficRig,
} from './models';
import { ParticlePool } from './particles';
import { GameStorage } from './storage';
import {
  createBannerTexture,
  createBillboardTextures,
  createBoostPadTexture,
  createCheckeredTexture,
  createGroundTexture,
  createRoadTexture,
} from './textures';
import type {
  CharacterId,
  DialogueEvent,
  GraphicsQuality,
  HudSnapshot,
  InputState,
  PopupEvent,
  RaceConfig,
  RaceResult,
  ShowcaseAnim,
  TimeOfDay,
  TrackTheme,
} from './types';

type EngineView = 'home' | 'characters' | 'garage' | 'race' | 'results';

interface RacerEntity {
  id: CharacterId;
  name: string;
  isPlayer: boolean;
  rig: RacerRig;
  x: number;
  vx: number;
  dist: number; // meters traveled forward
  speed: number; // m/s
  maxSpeed: number;
  accel: number;
  handling: number;
  nitroMax: number;
  nitro: number; // 0..100
  nitroActive: boolean;
  nitroUseCooldown: number;
  kickRange: number;
  kickCooldownMax: number;
  kickCooldown: number;
  kickTimer: number; // active anim > 0
  kickSide: -1 | 1;
  kickHitApplied: boolean;
  knockoutTimer: number;
  ragdollSpin: number;
  invulnTimer: number;
  wobbleTimer: number;
  leanAngle: number;
  targetLaneX: number;
  aiDecisionTimer: number;
  aiSkill: number;
  aiKickTimer: number;
  finished: boolean;
  finishTime: number;
  kos: number;
  overtakenByPlayer: boolean;
}

interface TrafficEntity {
  rig: TrafficRig;
  x: number;
  dist: number;
  speed: number; // m/s
  oncoming: boolean;
  nearMissed: boolean;
  wobblePhase: number;
}

interface PropItem {
  mesh: THREE.Group;
  dist: number;
}

interface BoostPad {
  mesh: THREE.Mesh;
  x: number;
  dist: number;
  usedByPlayer: boolean;
}

interface ArchItem {
  mesh: THREE.Group;
  dist: number;
  isFinish: boolean;
  isCheckpoint: boolean;
  triggered: boolean;
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onDialogue: (evt: DialogueEvent) => void;
  onPopup: (evt: PopupEvent) => void;
  onRaceFinish: (result: RaceResult) => void;
  onMotionBlur: (amount: number) => void;
  onScreenFlash: (color: string) => void;
}

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private storage: GameStorage;
  private audio: AudioEngine;
  private cb: EngineCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private particles: ParticlePool;

  private hemiLight!: THREE.HemisphereLight;
  private dirLight!: THREE.DirectionalLight;
  private stars: THREE.Points | null = null;
  private clouds: THREE.Group | null = null;

  private roadMesh!: THREE.Mesh;
  private roadTex: THREE.CanvasTexture | null = null;
  private groundMesh!: THREE.Mesh;
  private groundTex: THREE.CanvasTexture | null = null;

  private showcaseGroup = new THREE.Group();
  private showcaseRig: RacerRig | null = null;
  private showcaseCharId: CharacterId = 'modi';
  private showcaseAnim: ShowcaseAnim = 'wave';
  private showcaseDragAngle = Math.PI - 0.55;
  private isDraggingShowcase = false;
  private dragStartX = 0;

  private raceGroup = new THREE.Group();
  private worldGroup = new THREE.Group();

  private view: EngineView = 'home';
  private currentTrack: TrackTheme = 'highway';
  private currentTime: TimeOfDay = 'day';
  private raceConfig: RaceConfig = {
    mode: 'quick',
    track: 'highway',
    timeOfDay: 'day',
    distance: 2500,
    aiCount: 5,
    aiSkill: 0.82,
  };

  private racers: RacerEntity[] = [];
  private player: RacerEntity | null = null;
  private traffic: TrafficEntity[] = [];
  private props: PropItem[] = [];
  private boostPads: BoostPad[] = [];
  private arches: ArchItem[] = [];

  private phase: 'countdown' | 'racing' | 'paused' | 'finished' = 'countdown';
  private countdownTimer = 3.2;
  private lastCountdownBeep = 4;
  private raceElapsed = 0;
  private timeRemaining = 60;
  private hearts = 3;
  private maxHearts = 3;
  private nearMisses = 0;
  private combo = 0;
  private comboTimer = 0;
  private coinsThisRace = 0;
  private trafficSpawnTimer = 0;
  private banterTimer = 4.5;
  private hitstopTimer = 0;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private resultWon = false;
  private resultCameraAngle = 0;
  private dustTimer = 0;
  private hudEmitTimer = 0;

  private input: InputState = {
    left: false,
    right: false,
    accel: true, // mobile auto-gas feels super great unless braking? We still support accel button!
    brake: false,
    nitro: false,
    kickPressed: false,
    hornPressed: false,
  };
  private touchAccelExplicit = false;

  private boostPadTex: THREE.CanvasTexture;
  private checkeredTex: THREE.CanvasTexture;
  private checkpointTex: THREE.CanvasTexture;
  private billboardTexs: THREE.CanvasTexture[];

  private rafId = 0;
  private lastFrameTime = 0;
  private clockTime = 0;
  private disposed = false;

  constructor(
    canvas: HTMLCanvasElement,
    storage: GameStorage,
    audio: AudioEngine,
    cb: EngineCallbacks
  ) {
    this.canvas = canvas;
    this.storage = storage;
    this.audio = audio;
    this.cb = cb;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: storage.data.settings.graphics !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      62,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.2,
      260
    );

    this.boostPadTex = createBoostPadTexture();
    this.checkeredTex = createCheckeredTexture();
    this.checkpointTex = createBannerTexture('+12 SEC!', 'CHECKPOINT', '#0ea5e9', '#10b981');
    this.billboardTexs = createBillboardTextures();

    this.setupLights();
    this.setupBaseWorld();
    this.particles = new ParticlePool(this.scene, 110);

    this.scene.add(this.worldGroup);
    this.scene.add(this.showcaseGroup);
    this.scene.add(this.raceGroup);

    this.setupShowcaseStage();
    this.applyGraphicsQuality(storage.data.settings.graphics);
    this.applyAtmosphere(
      storage.data.settings.preferredTrack,
      storage.data.settings.preferredTime
    );
    this.setShowcaseCharacter(storage.data.selectedCharacter, 'wave');

    this.handleResize = this.handleResize.bind(this);
    this.handlePointerDown = this.handlePointerDown.bind(this);
    this.handlePointerMove = this.handlePointerMove.bind(this);
    this.handlePointerUp = this.handlePointerUp.bind(this);

    window.addEventListener('resize', this.handleResize);
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);

    this.handleResize();
    this.lastFrameTime = performance.now();
    this.loop = this.loop.bind(this);
    this.rafId = requestAnimationFrame(this.loop);
  }

  private setupLights(): void {
    this.hemiLight = new THREE.HemisphereLight('#fff7ed', '#3f6212', 0.95);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight('#fff5db', 1.4);
    this.dirLight.position.set(18, 32, 16);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 95;
    this.dirLight.shadow.camera.left = -22;
    this.dirLight.shadow.camera.right = 22;
    this.dirLight.shadow.camera.top = 34;
    this.dirLight.shadow.camera.bottom = -20;
    this.dirLight.shadow.bias = -0.001;
    this.scene.add(this.dirLight);
  }

  private setupBaseWorld(): void {
    const roadGeo = new THREE.PlaneGeometry(ROAD_WIDTH, 260);
    const roadMat = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.08 });
    this.roadMesh = new THREE.Mesh(roadGeo, roadMat);
    this.roadMesh.rotation.x = -Math.PI / 2;
    this.roadMesh.position.set(0, 0, -90);
    this.roadMesh.receiveShadow = true;
    this.worldGroup.add(this.roadMesh);

    const groundGeo = new THREE.PlaneGeometry(180, 280);
    const groundMat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0.02 });
    this.groundMesh = new THREE.Mesh(groundGeo, groundMat);
    this.groundMesh.rotation.x = -Math.PI / 2;
    this.groundMesh.position.set(0, -0.06, -90);
    this.groundMesh.receiveShadow = true;
    this.worldGroup.add(this.groundMesh);

    // Side guardrails
    const railMat = new THREE.MeshStandardMaterial({
      color: '#e5e7eb',
      roughness: 0.45,
      metalness: 0.55,
    });
    for (const sx of [-ROAD_WIDTH / 2 - 0.35, ROAD_WIDTH / 2 + 0.35]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.52, 260), railMat);
      rail.position.set(sx, 0.38, -90);
      this.worldGroup.add(rail);
    }

    // Night stars
    const starCount = 300;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 220;
      starPos[i * 3 + 1] = 28 + Math.random() * 65;
      starPos[i * 3 + 2] = -180 + Math.random() * 140;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: '#fef9c3', size: 0.75, transparent: true, opacity: 0.9 })
    );
    this.stars.visible = false;
    this.scene.add(this.stars);

    // Day fluffy clouds
    this.clouds = new THREE.Group();
    const cloudMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.85,
    });
    for (let i = 0; i < 12; i++) {
      const c = new THREE.Group();
      for (let j = 0; j < 3; j++) {
        const puff = new THREE.Mesh(
          new THREE.SphereGeometry(3.2 + Math.random() * 2.2, 8, 6),
          cloudMat
        );
        puff.position.set(j * 3.1 - 3, Math.random() * 1.1, Math.random() * 1.5);
        puff.scale.set(1.3, 0.55, 1);
        c.add(puff);
      }
      c.position.set((Math.random() - 0.5) * 140, 32 + Math.random() * 18, -60 - Math.random() * 130);
      this.clouds.add(c);
    }
    this.scene.add(this.clouds);
  }

  private setupShowcaseStage(): void {
    // Glossy festive turntable pedestal for Home / Characters / Garage
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(2.65, 2.95, 0.28, 32),
      new THREE.MeshStandardMaterial({
        color: '#1e293b',
        roughness: 0.28,
        metalness: 0.7,
      })
    );
    base.position.y = 0.14;
    base.receiveShadow = true;
    this.showcaseGroup.add(base);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.72, 0.06, 10, 48),
      new THREE.MeshBasicMaterial({ color: '#ff7b00' })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.26;
    this.showcaseGroup.add(ring);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.15, 0.035, 8, 48),
      new THREE.MeshBasicMaterial({ color: '#00f5d4' })
    );
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.y = 0.29;
    this.showcaseGroup.add(innerRing);

    this.showcaseGroup.position.set(0, 0, 0);
  }

  public applyGraphicsQuality(q: GraphicsQuality): void {
    const dpr = window.devicePixelRatio || 1;
    if (q === 'low') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.0));
      this.renderer.shadowMap.enabled = false;
      this.camera.far = 165;
    } else if (q === 'medium') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.5));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.camera.far = 215;
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 2.0));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.camera.far = 260;
    }
    this.camera.updateProjectionMatrix();
  }

  public applyAtmosphere(track: TrackTheme, time: TimeOfDay): void {
    this.currentTrack = track;
    this.currentTime = time;

    const isNight = time === 'night';
    if (isNight) {
      const sky = track === 'rally' ? '#170f2f' : '#0b1026';
      this.scene.background = new THREE.Color(sky);
      this.scene.fog = new THREE.FogExp2(sky, 0.0082);
      this.hemiLight.color.set('#93c5fd');
      this.hemiLight.groundColor.set('#0f172a');
      this.hemiLight.intensity = 0.78;
      this.dirLight.color.set('#dbeafe');
      this.dirLight.intensity = 1.05;
      if (this.stars) this.stars.visible = true;
      if (this.clouds) this.clouds.visible = false;
    } else {
      const sky =
        track === 'rally' ? '#ffb76b' : track === 'city' ? '#7dd3fc' : '#87ceeb';
      this.scene.background = new THREE.Color(sky);
      this.scene.fog = new THREE.FogExp2(
        track === 'rally' ? '#ffcf91' : '#c6e6f8',
        0.0046
      );
      this.hemiLight.color.set('#fff7ed');
      this.hemiLight.groundColor.set('#4d7c0f');
      this.hemiLight.intensity = 1.0;
      this.dirLight.color.set('#fff4d6');
      this.dirLight.intensity = 1.45;
      if (this.stars) this.stars.visible = false;
      if (this.clouds) this.clouds.visible = true;
    }

    this.roadTex?.dispose();
    this.groundTex?.dispose();
    this.roadTex = createRoadTexture(track, time);
    this.groundTex = createGroundTexture(track, time);

    const rm = this.roadMesh.material as THREE.MeshStandardMaterial;
    rm.map = this.roadTex;
    rm.needsUpdate = true;

    const gm = this.groundMesh.material as THREE.MeshStandardMaterial;
    gm.map = this.groundTex;
    gm.needsUpdate = true;
  }

  public setView(view: EngineView): void {
    this.view = view;
    if (view === 'home' || view === 'characters' || view === 'garage') {
      this.showcaseGroup.visible = true;
      this.raceGroup.visible = false;
      this.worldGroup.visible = true;
      if (view === 'characters') this.showcaseDragAngle = Math.PI - 0.42;
      else if (view === 'garage') this.showcaseDragAngle = Math.PI + 0.58;
      else this.showcaseDragAngle = Math.PI - 0.52;
      this.audio.setEngineState(false);
      this.cb.onMotionBlur(0);
      this.rebuildShowcaseProps();
    } else {
      this.showcaseGroup.visible = false;
      this.raceGroup.visible = true;
      this.worldGroup.visible = true;
    }
  }

  private rebuildShowcaseProps(): void {
    // Keep road looking lively behind turntable
    this.clearDynamicProps();
    this.populateInitialProps(150);
  }

  public setShowcaseCharacter(charId: CharacterId, anim?: ShowcaseAnim): void {
    this.showcaseCharId = charId;
    if (anim) this.showcaseAnim = anim;

    if (this.showcaseRig) {
      this.showcaseGroup.remove(this.showcaseRig.root);
    }
    const livery = this.storage.data.liveries[charId] || 'default';
    this.showcaseRig = buildRacerRig(charId, livery);
    this.showcaseRig.root.position.set(0, 0.28, 0);
    this.showcaseRig.headlightCone.visible = this.currentTime === 'night';
    this.showcaseGroup.add(this.showcaseRig.root);
  }

  public refreshShowcaseLivery(charId: CharacterId): void {
    if (!this.showcaseRig || this.showcaseCharId !== charId) return;
    const livery = this.storage.data.liveries[charId] || 'default';
    applyLiveryToRig(this.showcaseRig, charId, livery);
    this.particles.burstConfetti(0, 1.5, 0, 16);
  }

  public setShowcaseAnim(anim: ShowcaseAnim): void {
    this.showcaseAnim = anim;
    if (anim === 'kick') this.audio.playKickSwing();
    if (anim === 'victory') this.audio.playCoin();
  }

  public startRace(config: RaceConfig): void {
    this.raceConfig = config;
    this.applyAtmosphere(config.track, config.timeOfDay);
    this.clearRaceEntities();
    this.particles.clear();

    this.phase = 'countdown';
    this.countdownTimer = 3.1;
    this.lastCountdownBeep = 4;
    this.raceElapsed = 0;
    this.timeRemaining = config.timeLimit ?? (config.mode === 'timetrial' ? 46 : 999);
    this.hearts = config.mode === 'survival' ? 3 : 99;
    this.maxHearts = 3;
    this.nearMisses = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.coinsThisRace = 0;
    this.trafficSpawnTimer = 0.6;
    this.banterTimer = 4.0;
    this.hitstopTimer = 0;
    this.shakeTimer = 0;
    this.resultWon = false;

    this.input.left = false;
    this.input.right = false;
    this.input.brake = false;
    this.input.nitro = false;
    this.input.kickPressed = false;
    this.touchAccelExplicit = false;
    this.input.accel = true;

    // Build player
    const pId = this.storage.data.selectedCharacter;
    const pDef = CHAR_MAP[pId];
    const up = this.storage.data.upgrades[pId] || { speed: 1, accel: 1, nitro: 1, kick: 1 };
    const pLivery = this.storage.data.liveries[pId] || 'default';

    const maxSpeed = 37 + (pDef.stats.speed - 75) * 0.28 + (up.speed - 1) * 2.1; // ~40–52 m/s (144–187 km/h, nitro >220!)
    const accel = 11.5 + (pDef.stats.accel - 75) * 0.14 + (up.accel - 1) * 1.1;
    const handling = 9.5 + (pDef.stats.handling - 75) * 0.14;
    const kickRange = 3.15 + (up.kick - 1) * 0.35;
    const baseKickCd = config.mode === 'kick' ? 1.15 : 2.15;
    const kickCd = Math.max(0.75, baseKickCd - (up.kick - 1) * 0.16);

    const playerRig = buildRacerRig(pId, pLivery);
    playerRig.headlightCone.visible = config.timeOfDay === 'night';
    this.raceGroup.add(playerRig.root);

    this.player = {
      id: pId,
      name: pDef.name,
      isPlayer: true,
      rig: playerRig,
      x: 0,
      vx: 0,
      dist: 0,
      speed: 0,
      maxSpeed,
      accel,
      handling,
      nitroMax: 100 + (up.nitro - 1) * 15,
      nitro: 55,
      nitroActive: false,
      nitroUseCooldown: 0,
      kickRange,
      kickCooldownMax: kickCd,
      kickCooldown: 0,
      kickTimer: 0,
      kickSide: 1,
      kickHitApplied: false,
      knockoutTimer: 0,
      ragdollSpin: 0,
      invulnTimer: 0,
      wobbleTimer: 0,
      leanAngle: 0,
      targetLaneX: 0,
      aiDecisionTimer: 0,
      aiSkill: 1,
      aiKickTimer: 0,
      finished: false,
      finishTime: 0,
      kos: 0,
      overtakenByPlayer: false,
    };
    this.racers.push(this.player);

    // Build AI opponents
    if (config.mode !== 'timetrial' && config.mode !== 'survival' && config.aiCount > 0) {
      const others = CHARACTERS.filter((c) => c.id !== pId);
      // Shuffle lightly
      for (let i = others.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [others[i], others[j]] = [others[j], others[i]];
      }
      const chosen = others.slice(0, config.aiCount);
      chosen.forEach((def, idx) => {
        const rig = buildRacerRig(def.id, 'default');
        rig.headlightCone.visible = config.timeOfDay === 'night';
        this.raceGroup.add(rig.root);

        const row = Math.floor(idx / 2) + 1;
        const side = idx % 2 === 0 ? -1 : 1;
        const startX = LANE_CENTERS[Math.min(3, Math.max(0, side < 0 ? 1 : 2))] + side * 0.6;
        const startDist = row * 5.2 + Math.random() * 1.5;

        const skillVar = config.aiSkill * (0.93 + (idx / Math.max(1, chosen.length)) * 0.14);
        this.racers.push({
          id: def.id,
          name: def.name,
          isPlayer: false,
          rig,
          x: Math.max(-6.4, Math.min(6.4, startX)),
          vx: 0,
          dist: startDist,
          speed: 0,
          maxSpeed: (36 + (def.stats.speed - 75) * 0.22) * skillVar,
          accel: 11 + (def.stats.accel - 75) * 0.12,
          handling: 8.5,
          nitroMax: 100,
          nitro: 40,
          nitroActive: false,
          nitroUseCooldown: 0,
          kickRange: 2.75,
          kickCooldownMax: 4.5,
          kickCooldown: 2 + Math.random() * 2,
          kickTimer: 0,
          kickSide: 1,
          kickHitApplied: false,
          knockoutTimer: 0,
          ragdollSpin: 0,
          invulnTimer: 0,
          wobbleTimer: 0,
          leanAngle: 0,
          targetLaneX: LANE_CENTERS[idx % 4],
          aiDecisionTimer: 0.4 + Math.random() * 0.8,
          aiSkill: skillVar,
          aiKickTimer: 3 + Math.random() * 4,
          finished: false,
          finishTime: 0,
          kos: 0,
          overtakenByPlayer: false,
        });
      });
    }

    // Populate scenery, arches, boost pads, initial traffic
    this.populateInitialProps(190);
    this.spawnInitialCourseFeatures();
    this.setView('race');
    this.audio.unlock();
    this.audio.startMusic();

    // Opening funny banter
    this.triggerDialogue(pId, this.pick(pDef.quotes.start), 'hype', true);
    this.emitHud();
  }

  private clearRaceEntities(): void {
    for (const r of this.racers) {
      this.raceGroup.remove(r.rig.root);
    }
    this.racers = [];
    this.player = null;

    for (const t of this.traffic) {
      this.raceGroup.remove(t.rig.mesh);
    }
    this.traffic = [];

    for (const b of this.boostPads) {
      this.raceGroup.remove(b.mesh);
    }
    this.boostPads = [];

    for (const a of this.arches) {
      this.raceGroup.remove(a.mesh);
    }
    this.arches = [];

    this.clearDynamicProps();
  }

  private clearDynamicProps(): void {
    for (const p of this.props) {
      this.worldGroup.remove(p.mesh);
    }
    this.props = [];
  }

  private populateInitialProps(maxDist: number): void {
    const step = this.storage.data.settings.graphics === 'low' ? 22 : 14;
    for (let d = -10; d < maxDist; d += step) {
      this.spawnPropPairAt(d);
    }
  }

  private spawnPropPairAt(dist: number): void {
    for (const side of [-1, 1] as const) {
      const prop = buildRoadsideProp(this.currentTrack, this.currentTime, side);
      prop.position.set(side * (ROAD_WIDTH / 2 + 4.8 + Math.random() * 2.2), 0, -dist);
      this.worldGroup.add(prop);
      this.props.push({ mesh: prop, dist });

      if (Math.floor(dist) % 28 < 14) {
        const lamp = buildStreetlight(side, this.currentTime);
        lamp.position.set(side * (ROAD_WIDTH / 2 + 1.05), 0, -dist);
        this.worldGroup.add(lamp);
        this.props.push({ mesh: lamp, dist });
      }
    }
  }

  private spawnInitialCourseFeatures(): void {
    const isEnd = this.raceConfig.mode === 'survival';
    const maxD = isEnd ? 2200 : this.raceConfig.distance;

    // Start Banner
    const startArch = buildOverheadArch(
      createBannerTexture('START RALLY!', 'MODI JII RACE', '#ff7b00', '#138808'),
      false,
      this.raceConfig.track === 'rally'
    );
    this.raceGroup.add(startArch);
    this.arches.push({ mesh: startArch, dist: 14, isFinish: false, isCheckpoint: false, triggered: true });

    // Overhead billboards / checkpoints
    const spacing = this.raceConfig.mode === 'timetrial' ? 500 : 620;
    for (let d = spacing; d < maxD - 180; d += spacing) {
      const isCp = this.raceConfig.mode === 'timetrial';
      const tex = isCp
        ? this.checkpointTex
        : this.billboardTexs[Math.floor(d / spacing) % this.billboardTexs.length];
      const arch = buildOverheadArch(tex, false, this.raceConfig.track === 'rally');
      this.raceGroup.add(arch);
      this.arches.push({ mesh: arch, dist: d, isFinish: false, isCheckpoint: isCp, triggered: false });
    }

    // Finish line arch (non-survival)
    if (!isEnd) {
      const fin = buildOverheadArch(this.checkeredTex, true, true);
      this.raceGroup.add(fin);
      this.arches.push({
        mesh: fin,
        dist: this.raceConfig.distance,
        isFinish: true,
        isCheckpoint: false,
        triggered: false,
      });
    }

    // Boost pads along the road
    const padCount = Math.min(26, Math.floor(maxD / 160));
    for (let i = 1; i <= padCount; i++) {
      const d = i * 155 + Math.random() * 55;
      if (!isEnd && d > this.raceConfig.distance - 80) continue;
      const laneX = LANE_CENTERS[Math.floor(Math.random() * LANE_CENTERS.length)];
      const pad = new THREE.Mesh(
        new THREE.PlaneGeometry(2.6, 5.2),
        new THREE.MeshBasicMaterial({ map: this.boostPadTex })
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(laneX, 0.04, -d);
      this.raceGroup.add(pad);
      this.boostPads.push({ mesh: pad, x: laneX, dist: d, usedByPlayer: false });
    }

    // Initial visible traffic ahead
    for (let d = 55; d < 170; d += 34) {
      this.spawnTrafficAt(d);
    }
  }

  private spawnTrafficAt(distFromPlayer: number): void {
    if (!this.player) return;
    const laneIdx = Math.floor(Math.random() * LANE_CENTERS.length);
    const laneX = LANE_CENTERS[laneIdx];
    const targetDist = this.player.dist + distFromPlayer;

    // Avoid spawning overlapping existing traffic in the same lane
    for (const t of this.traffic) {
      if (Math.abs(t.x - laneX) < 2.2 && Math.abs(t.dist - targetDist) < 18) {
        return;
      }
    }

    const r = Math.random();
    const kind: TrafficRig['kind'] =
      r < 0.34 ? 'car' : r < 0.58 ? 'auto' : r < 0.8 ? 'truck' : 'bus';
    const rig = buildTrafficVehicle(kind, this.currentTime);
    // Left two lanes slightly oncoming in highway/survival for thrilling dodge?
    // Keep same-direction flow by default for fun fairness, faster/slower lanes!
    const oncoming = false;
    const speed =
      kind === 'auto'
        ? 11 + Math.random() * 4
        : kind === 'truck'
          ? 14 + Math.random() * 4
          : kind === 'bus'
            ? 15 + Math.random() * 4
            : 18 + Math.random() * 7;

    this.raceGroup.add(rig.mesh);
    this.traffic.push({
      rig,
      x: laneX,
      dist: targetDist,
      speed,
      oncoming,
      nearMissed: false,
      wobblePhase: Math.random() * 6,
    });
  }

  // ---- Controls ----
  public setInput<K extends keyof InputState>(key: K, value: InputState[K]): void {
    if (key === 'accel') {
      this.touchAccelExplicit = Boolean(value);
      this.input.accel = Boolean(value) || true; // smooth auto-drive unless braking
      return;
    }
    this.input[key] = value;
  }

  public setManualAccel(pressed: boolean): void {
    this.touchAccelExplicit = pressed;
    this.input.accel = pressed;
  }

  public triggerKick(): void {
    this.input.kickPressed = true;
  }

  public triggerHorn(): void {
    this.audio.unlock();
    this.audio.playHorn();
    if (this.player && this.phase === 'racing') {
      this.cb.onPopup({ text: 'PAAW! PAAW!', subtext: 'Horn OK Please', color: '#facc15' });
      // Nearby traffic shifts subtly? Fun meme touch
      for (const t of this.traffic) {
        const dz = t.dist - this.player.dist;
        if (dz > 4 && dz < 28 && Math.abs(t.x - this.player.x) < 2.2) {
          t.x += t.x > 0 ? 0.85 : -0.85;
          t.x = Math.max(-6.4, Math.min(6.4, t.x));
        }
      }
    }
  }

  public pauseRace(): void {
    if (this.phase === 'racing' || this.phase === 'countdown') {
      this.phase = 'paused';
      this.audio.setEngineState(false);
      this.emitHud();
    }
  }

  public resumeRace(): void {
    if (this.phase === 'paused') {
      this.phase = this.countdownTimer > 0 ? 'countdown' : 'racing';
      this.emitHud();
    }
  }

  public isPaused(): boolean {
    return this.phase === 'paused';
  }

  public restartRace(): void {
    this.startRace(this.raceConfig);
  }

  public toggleMusicQuick(): boolean {
    this.storage.data.settings.musicOn = !this.storage.data.settings.musicOn;
    this.storage.save();
    this.audio.updateSettings(this.storage.data.settings);
    if (this.storage.data.settings.musicOn) {
      this.audio.unlock();
      this.audio.startMusic();
    }
    return this.storage.data.settings.musicOn;
  }

  private vibrate(ms: number | number[]): void {
    if (!this.storage.data.settings.vibration) return;
    if ('vibrate' in navigator) {
      try {
        navigator.vibrate(ms);
      } catch {
        // Ignore
      }
    }
  }

  private pick<T>(arr: T[]): T {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  private triggerDialogue(
    charId: CharacterId,
    text: string,
    mood: DialogueEvent['mood'],
    force = false
  ): void {
    const def = CHAR_MAP[charId];
    this.cb.onDialogue({
      characterId: charId,
      speakerName: def.name,
      accentColor: def.accentColor,
      avatarEmoji: def.avatarEmoji,
      text,
      mood,
    });
    this.audio.speakCharacterLine(charId, text, force);
  }

  private addShake(intensity: number, duration: number): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  // ---- Main Loop ----
  private loop(now: number): void {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.clockTime += dt;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.view === 'home' || this.view === 'characters' || this.view === 'garage') {
      this.updateShowcase(dt);
    } else if (this.view === 'race' || this.view === 'results') {
      this.updateRace(dt);
    }

    this.particles.update(dt);
    this.renderer.render(this.scene, this.camera);
  }

  private updateShowcase(dt: number): void {
    if (!this.isDraggingShowcase) {
      this.showcaseDragAngle += dt * (this.view === 'home' ? 0.38 : 0.42);
    }
    if (this.showcaseRig) {
      this.showcaseRig.root.rotation.y = this.showcaseDragAngle;
      animateShowcaseRig(this.showcaseRig, this.showcaseAnim, this.clockTime);
    }

    // Subtle slow road scroll vibe on home
    if (this.roadTex) {
      this.roadTex.offset.y -= dt * 0.25;
    }
    if (this.groundTex) {
      this.groundTex.offset.y -= dt * 0.25;
    }

    // Position camera nicely so UI panels never overlap the hero!
    if (this.view === 'home') {
      this.camera.position.set(Math.sin(this.clockTime * 0.25) * 0.45, 2.35, 6.0);
      this.camera.lookAt(0.15, 1.25, 0);
    } else if (this.view === 'characters') {
      // Shift hero cleanly into left half of screen beside right-hand panel
      this.camera.position.set(1.15, 2.15, 5.55);
      this.camera.lookAt(1.35, 1.22, 0);
    } else {
      // Garage close-up: shift bike cleanly into right half beside left-hand panel
      this.camera.position.set(-1.35, 2.05, 5.2);
      this.camera.lookAt(-1.25, 1.08, 0);
    }
  }

  private updateRace(dt: number): void {
    if (!this.player) return;

    if (this.phase === 'paused') {
      this.emitHud();
      return;
    }

    if (this.phase === 'finished') {
      this.resultCameraAngle += dt * 0.55;
      const p = this.player;
      animateShowcaseRig(p.rig, this.resultWon ? 'victory' : 'lose', this.clockTime);
      p.rig.root.position.set(p.x, 0, 0);
      this.camera.position.set(
        p.x + Math.sin(this.resultCameraAngle) * 5.6,
        2.6,
        Math.cos(this.resultCameraAngle) * 5.6
      );
      this.camera.lookAt(p.x, 1.35, 0);
      return;
    }

    if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const whole = Math.ceil(this.countdownTimer);
      if (whole < this.lastCountdownBeep && whole >= 0) {
        this.lastCountdownBeep = whole;
        this.audio.playCountdown(whole === 0);
      }
      if (this.countdownTimer <= 0) {
        this.phase = 'racing';
        this.cb.onPopup({ text: 'BHAGOO!', subtext: 'Race Started!', color: '#10b981' });
      }
      this.syncVisualWorld(dt);
      this.updateRaceCamera(dt);
      this.emitHud();
      return;
    }

    // ---- Active Racing ----
    this.raceElapsed += dt;

    if (this.raceConfig.mode === 'timetrial') {
      this.timeRemaining -= dt;
      if (this.timeRemaining <= 0) {
        this.timeRemaining = 0;
        this.finishRace(false);
        return;
      }
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    this.updatePlayer(dt);
    this.updateAI(dt);
    this.updateTraffic(dt);
    this.updateInteractions(dt);
    this.syncVisualWorld(dt);
    this.updateRaceCamera(dt);

    // Random entertaining political banter
    this.banterTimer -= dt;
    if (this.banterTimer <= 0) {
      this.banterTimer = 8.5 + Math.random() * 5.5;
      const speaker = this.pick(this.racers);
      this.triggerDialogue(speaker.id, this.pick(GENERAL_BANTER), 'hype', false);
    }

    // Engine sound tracks player speed
    const speedRatio = this.player.speed / Math.max(1, this.player.maxSpeed);
    this.audio.setEngineState(true, speedRatio, this.player.nitroActive);

    // Motion blur CSS overlay when screaming fast!
    const blur = this.player.nitroActive
      ? 0.85
      : Math.max(0, (speedRatio - 0.72) * 1.6);
    this.cb.onMotionBlur(Math.min(1, blur));

    // Check finish conditions
    if (this.raceConfig.mode !== 'survival') {
      const hitKoTarget =
        this.raceConfig.mode === 'kick' &&
        (this.raceConfig.koTarget ?? 5) > 0 &&
        this.player.kos >= (this.raceConfig.koTarget ?? 5);

      if (this.player.dist >= this.raceConfig.distance || hitKoTarget) {
        this.finishRace(true);
        return;
      }
    }

    // Throttle HUD DOM updates slightly for silky smooth FPS (~20Hz)
    this.hudEmitTimer -= dt;
    if (this.hudEmitTimer <= 0) {
      this.hudEmitTimer = 0.05;
      this.emitHud();
    }
  }

  private updatePlayer(dt: number): void {
    const p = this.player!;
    if (p.invulnTimer > 0) p.invulnTimer -= dt;
    if (p.wobbleTimer > 0) p.wobbleTimer -= dt;
    if (p.kickCooldown > 0) p.kickCooldown = Math.max(0, p.kickCooldown - dt);
    if (p.nitroUseCooldown > 0) p.nitroUseCooldown -= dt;

    // Player knockout recovery
    if (p.knockoutTimer > 0) {
      p.knockoutTimer -= dt;
      p.speed = Math.max(0, p.speed - 18 * dt);
      p.dist += p.speed * dt;
      p.ragdollSpin += dt * 10;
      p.rig.ragdollPivot.rotation.set(Math.sin(p.ragdollSpin) * 0.5, p.ragdollSpin, 0.9);
      p.rig.ragdollPivot.position.y = Math.abs(Math.sin(p.ragdollSpin * 0.7)) * 1.1;
      if (p.knockoutTimer <= 0) {
        p.rig.ragdollPivot.rotation.set(0, 0, 0);
        p.rig.ragdollPivot.position.set(0, 0, 0);
        p.invulnTimer = 1.6;
        p.speed = Math.max(p.speed, 16);
      }
      return;
    }

    // Steering
    let steerDir = 0;
    if (this.input.left) steerDir -= 1;
    if (this.input.right) steerDir += 1;

    const steerRate = p.handling * (0.75 + Math.min(1, p.speed / 28) * 0.35);
    const targetVx = steerDir * steerRate;
    p.vx += (targetVx - p.vx) * Math.min(1, dt * 11);
    p.x += p.vx * dt;

    const halfLimit = ROAD_WIDTH / 2 - 0.95;
    if (p.x < -halfLimit) {
      p.x = -halfLimit;
      p.vx = Math.max(0, p.vx);
    } else if (p.x > halfLimit) {
      p.x = halfLimit;
      p.vx = Math.min(0, p.vx);
    }

    // Nitro logic
    const wantsNitro = this.input.nitro && p.nitro > 4 && !this.input.brake;
    if (wantsNitro) {
      if (!p.nitroActive && p.nitroUseCooldown <= 0) {
        this.audio.playNitro();
        this.storage.data.stats.nitroUses++;
        p.nitroUseCooldown = 1.8;
        this.vibrate(40);
        if (Math.random() < 0.55) {
          this.triggerDialogue(p.id, this.pick(CHAR_MAP[p.id].quotes.nitro), 'nitro');
        }
      }
      p.nitroActive = true;
      p.nitro = Math.max(0, p.nitro - 29 * dt);
    } else {
      p.nitroActive = false;
      p.nitro = Math.min(100, p.nitro + (p.speed > 18 ? 4.2 : 1.5) * dt);
    }

    // Acceleration / braking
    const capSpeed = p.maxSpeed * (p.nitroActive ? 1.29 : 1.0);
    if (this.input.brake) {
      p.speed = Math.max(8, p.speed - 28 * dt);
    } else if (this.input.accel || this.touchAccelExplicit) {
      const boostAccel = p.nitroActive ? 2.15 : 1.0;
      p.speed = Math.min(capSpeed, p.speed + p.accel * boostAccel * dt);
    } else {
      // gentle coast
      p.speed = Math.max(12, p.speed - 4.5 * dt);
    }

    if (p.wobbleTimer > 0) {
      p.x += Math.sin(this.clockTime * 28) * 3.5 * dt;
    }

    p.dist += p.speed * dt;
    p.leanAngle += (-steerDir * 0.34 - p.leanAngle) * Math.min(1, dt * 10);

    // Kick Trigger
    if (this.input.kickPressed) {
      this.input.kickPressed = false;
      if (p.kickCooldown <= 0) {
        this.performKick(p);
      }
    }

    this.updateRacerKickAnim(p, dt);

    // Dust & exhaust smoke particles
    this.dustTimer -= dt;
    if (this.dustTimer <= 0 && p.speed > 10) {
      this.dustTimer = p.nitroActive ? 0.035 : 0.09;
      this.particles.spawn(
        p.x + (Math.random() - 0.5) * 0.4,
        0.18,
        1.15,
        (Math.random() - 0.5) * 1.4,
        0.7 + Math.random() * 0.8,
        6 + p.speed * 0.2,
        p.nitroActive ? '#00f5d4' : '#cbd5e1',
        p.nitroActive ? 0.3 : 0.42,
        p.nitroActive ? 0.9 : 0.65,
        0.1
      );
    }

    // Blink during invulnerability
    p.rig.root.visible = p.invulnTimer > 0 ? Math.floor(this.clockTime * 16) % 2 === 0 : true;
  }

  private performKick(r: RacerEntity): void {
    r.kickCooldown = r.kickCooldownMax;
    r.kickTimer = 0.44;
    r.kickHitApplied = false;

    // Pick side toward closest nearby rival if one exists!
    let bestSide: -1 | 1 = r.kickSide === 1 ? -1 : 1;
    let bestDist = 99;
    for (const other of this.racers) {
      if (other === r || other.knockoutTimer > 0) continue;
      const dz = Math.abs(other.dist - r.dist);
      const dx = other.x - r.x;
      if (dz < 5.5 && Math.abs(dx) < r.kickRange + 2.2) {
        if (dz + Math.abs(dx) < bestDist) {
          bestDist = dz + Math.abs(dx);
          bestSide = dx >= 0 ? 1 : -1;
        }
      }
    }
    r.kickSide = bestSide;
    if (r.isPlayer) {
      this.audio.playKickSwing();
    }
  }

  private updateRacerKickAnim(r: RacerEntity, dt: number): void {
    const rig = r.rig;
    rig.leftLeg.rotation.set(0, 0, 0);
    rig.rightLeg.rotation.set(0, 0, 0);

    if (r.kickTimer > 0) {
      r.kickTimer -= dt;
      const prog = 1 - Math.max(0, r.kickTimer) / 0.44;
      const swing = Math.sin(prog * Math.PI);
      const leg = r.kickSide === 1 ? rig.rightLeg : rig.leftLeg;
      leg.rotation.z = r.kickSide * swing * 1.48;
      leg.rotation.x = -swing * 0.28;
      rig.torso.rotation.z = -r.kickSide * swing * 0.34;
      rig.tiltGroup.rotation.z = r.leanAngle - r.kickSide * swing * 0.14;

      // Apply kick hit around peak swing!
      if (!r.kickHitApplied && prog >= 0.3 && prog <= 0.72) {
        for (const other of this.racers) {
          if (other === r || other.knockoutTimer > 0 || other.invulnTimer > 0) continue;
          const dx = other.x - r.x;
          const dz = Math.abs(other.dist - r.dist);
          const sameSide = dx * r.kickSide >= -0.65;
          if (sameSide && Math.abs(dx) <= r.kickRange && dz <= 4.3) {
            r.kickHitApplied = true;
            this.resolveKickHit(r, other);
            break;
          }
        }
      }
    } else {
      rig.torso.rotation.z = r.leanAngle * 0.35;
      rig.tiltGroup.rotation.z = r.leanAngle;
    }
  }

  private resolveKickHit(attacker: RacerEntity, victim: RacerEntity): void {
    victim.knockoutTimer = 1.65;
    victim.ragdollSpin = 0;
    victim.vx = attacker.kickSide * 8;
    attacker.kos++;

    this.audio.playKickHit();
    this.particles.burstImpact(
      victim.x,
      1.3,
      -(victim.dist - (this.player?.dist ?? 0)),
      '#ffbe0b',
      20
    );

    if (attacker.isPlayer) {
      this.hitstopTimer = 0.045;
      this.addShake(0.65, 0.32);
      this.vibrate([45, 30, 80]);
      this.cb.onScreenFlash('rgba(255, 200, 0, 0.28)');
      this.combo++;
      this.comboTimer = 4.0;
      const bonusCoins = 35 + this.combo * 10;
      this.coinsThisRace += bonusCoins;
      this.player!.nitro = Math.min(100, this.player!.nitro + 26);

      this.cb.onPopup({
        text: this.pick(KICK_POPUPS),
        subtext: `KO! +${bonusCoins} coins • +Nitro`,
        color: '#ffbe0b',
      });
      this.triggerDialogue(
        attacker.id,
        this.pick(CHAR_MAP[attacker.id].quotes.kick),
        'kick',
        true
      );
    } else if (victim.isPlayer) {
      this.addShake(0.8, 0.38);
      this.vibrate([80, 40, 80]);
      this.cb.onScreenFlash('rgba(239, 68, 68, 0.32)');
      this.triggerDialogue(
        victim.id,
        this.pick(CHAR_MAP[victim.id].quotes.hit),
        'hit',
        true
      );
      this.cb.onPopup({
        text: 'AREY BAAP RE!',
        subtext: `${attacker.name} kicked you!`,
        color: '#ef4444',
      });
    }
  }

  private updateAI(dt: number): void {
    const pDist = this.player?.dist ?? 0;

    for (const r of this.racers) {
      if (r.isPlayer) continue;
      if (r.invulnTimer > 0) r.invulnTimer -= dt;
      if (r.kickCooldown > 0) r.kickCooldown = Math.max(0, r.kickCooldown - dt);

      if (r.knockoutTimer > 0) {
        r.knockoutTimer -= dt;
        r.speed = Math.max(4, r.speed - 14 * dt);
        r.dist += r.speed * dt;
        r.x = Math.max(-7.2, Math.min(7.2, r.x + r.vx * dt));
        r.vx *= 0.94;
        r.ragdollSpin += dt * 11;
        r.rig.ragdollPivot.rotation.set(
          Math.sin(r.ragdollSpin) * 0.65,
          r.ragdollSpin,
          Math.cos(r.ragdollSpin) * 1.15
        );
        r.rig.ragdollPivot.position.y = Math.abs(Math.sin(r.ragdollSpin * 0.8)) * 1.55;
        if (r.knockoutTimer <= 0) {
          r.rig.ragdollPivot.rotation.set(0, 0, 0);
          r.rig.ragdollPivot.position.set(0, 0, 0);
          r.invulnTimer = 1.4;
          r.speed = 20;
        }
        continue;
      }

      // Rubber-banding keeps races thrilling & close!
      const gap = pDist - r.dist; // positive if player ahead
      let paceMult = 1.0;
      if (gap > 55) paceMult = 1.24;
      else if (gap > 22) paceMult = 1.1;
      else if (gap < -65) paceMult = 0.8;
      else if (gap < -28) paceMult = 0.9;

      const targetSpd = r.maxSpeed * paceMult;
      if (r.speed < targetSpd) r.speed = Math.min(targetSpd, r.speed + r.accel * dt);
      else r.speed = Math.max(targetSpd, r.speed - 10 * dt);

      // Avoid traffic ahead
      r.aiDecisionTimer -= dt;
      if (r.aiDecisionTimer <= 0) {
        r.aiDecisionTimer = 0.35 + Math.random() * 0.45;
        let blocked = false;
        for (const t of this.traffic) {
          const dz = t.dist - r.dist;
          if (dz > 0 && dz < 28 && Math.abs(t.x - r.targetLaneX) < 2.2) {
            blocked = true;
            break;
          }
        }
        if (blocked) {
          const freeLanes = LANE_CENTERS.filter((lx) => {
            return !this.traffic.some(
              (t) => t.dist - r.dist > -2 && t.dist - r.dist < 30 && Math.abs(t.x - lx) < 2.3
            );
          });
          if (freeLanes.length > 0) {
            r.targetLaneX = this.pick(freeLanes);
          }
        }
      }

      const dx = r.targetLaneX - r.x;
      const move = Math.sign(dx) * Math.min(Math.abs(dx), r.handling * dt);
      r.x += move;
      r.leanAngle += (-Math.sign(dx) * Math.min(1, Math.abs(dx)) * 0.25 - r.leanAngle) * dt * 8;
      r.dist += r.speed * dt;

      // Occasional AI kick in Battle / Kick modes
      if (
        (this.raceConfig.mode === 'battle' || this.raceConfig.mode === 'kick') &&
        this.player &&
        r.kickCooldown <= 0
      ) {
        r.aiKickTimer -= dt;
        const pDx = Math.abs(this.player.x - r.x);
        const pDz = Math.abs(this.player.dist - r.dist);
        if (r.aiKickTimer <= 0 && pDx < 2.5 && pDz < 3.6 && this.player.invulnTimer <= 0) {
          this.performKick(r);
          r.aiKickTimer = 4 + Math.random() * 4;
        }
      }

      // Check overtake shout!
      if (!r.overtakenByPlayer && this.player && this.player.dist > r.dist + 2.5) {
        r.overtakenByPlayer = true;
        if (Math.random() < 0.32) {
          this.triggerDialogue(
            this.player.id,
            this.pick(CHAR_MAP[this.player.id].quotes.overtake),
            'hype'
          );
        }
      } else if (r.overtakenByPlayer && this.player && this.player.dist < r.dist - 3) {
        r.overtakenByPlayer = false;
      }

      this.updateRacerKickAnim(r, dt);
    }
  }

  private updateTraffic(dt: number): void {
    const p = this.player!;
    const density =
      this.raceConfig.mode === 'survival'
        ? 0.56
        : this.raceConfig.mode === 'timetrial'
          ? 0.92
          : 0.78;

    this.trafficSpawnTimer -= dt;
    if (this.trafficSpawnTimer <= 0 && this.traffic.length < 14) {
      this.trafficSpawnTimer = density + Math.random() * 0.45;
      this.spawnTrafficAt(155 + Math.random() * 35);
    }

    for (let i = this.traffic.length - 1; i >= 0; i--) {
      const t = this.traffic[i];
      t.dist += (t.oncoming ? -t.speed : t.speed) * dt;
      t.wobblePhase += dt * 7;

      // Spin traffic wheels
      for (const w of t.rig.wheels) {
        w.rotation.x -= t.speed * dt * 2.2;
      }

      // Hilarious auto-rickshaw wobble!
      if (t.rig.kind === 'auto') {
        t.rig.mesh.rotation.z = Math.sin(t.wobblePhase) * 0.04;
      }

      // Remove far behind
      if (t.dist < p.dist - 24) {
        this.raceGroup.remove(t.rig.mesh);
        this.traffic.splice(i, 1);
      }
    }
  }

  private updateInteractions(dt: number): void {
    const p = this.player!;

    // Boost pads
    for (const pad of this.boostPads) {
      if (pad.usedByPlayer) continue;
      if (Math.abs(pad.dist - p.dist) < 3.2 && Math.abs(pad.x - p.x) < 1.85) {
        pad.usedByPlayer = true;
        p.speed = Math.min(p.maxSpeed * 1.38, p.speed + 14);
        p.nitro = Math.min(100, p.nitro + 22);
        this.audio.playBoostPad();
        this.vibrate(35);
        this.cb.onScreenFlash('rgba(0, 245, 212, 0.22)');
        this.cb.onPopup({ text: 'SPEED BOOST!', subtext: '+Nitro', color: '#00f5d4' });
      }
    }

    // Checkpoints (Time Trial)
    for (const a of this.arches) {
      if (!a.triggered && a.isCheckpoint && p.dist >= a.dist) {
        a.triggered = true;
        this.timeRemaining += 12;
        this.audio.playCoin();
        this.particles.burstConfetti(p.x, 4.5, 0, 18);
        this.cb.onPopup({ text: '+12 SEC!', subtext: 'Checkpoint!', color: '#38bdf8' });
      }
    }

    // Player vs Traffic collision & Near-Miss detection
    for (const t of this.traffic) {
      const dx = Math.abs(p.x - t.x);
      const dz = Math.abs(p.dist - t.dist);
      const hitX = t.rig.halfWidth + 0.48;
      const hitZ = t.rig.halfLength + 0.95;

      if (dx < hitX && dz < hitZ) {
        if (p.invulnTimer <= 0 && p.knockoutTimer <= 0) {
          this.handlePlayerCrash(t);
        }
      } else if (
        !t.nearMissed &&
        p.dist > t.dist + t.rig.halfLength * 0.5 &&
        p.dist < t.dist + t.rig.halfLength + 4 &&
        dx < hitX + 1.35 &&
        p.speed > 18
      ) {
        t.nearMissed = true;
        this.nearMisses++;
        this.combo++;
        this.comboTimer = 3.5;
        const coins = 12 + Math.min(24, this.combo * 4);
        this.coinsThisRace += coins;
        p.nitro = Math.min(100, p.nitro + 12);
        this.audio.playNearMiss();
        this.cb.onPopup({
          text: 'NEAR MISS!',
          subtext: `+${coins} coins • x${this.combo}`,
          color: '#38bdf8',
        });
      }
    }

    // Gentle side bump between racers
    for (const r of this.racers) {
      if (r === p || r.knockoutTimer > 0 || p.knockoutTimer > 0) continue;
      const dx = p.x - r.x;
      const dz = Math.abs(p.dist - r.dist);
      if (Math.abs(dx) < 1.15 && dz < 1.8) {
        const push = (dx >= 0 ? 1 : -1) * 1.4;
        p.x = Math.max(-7, Math.min(7, p.x + push * dt * 8));
        r.x = Math.max(-7, Math.min(7, r.x - push * dt * 8));
      }
    }
  }

  private handlePlayerCrash(t: TrafficEntity): void {
    const p = this.player!;
    this.audio.playCrash();
    this.addShake(0.95, 0.45);
    this.vibrate([100, 40, 100]);
    this.cb.onScreenFlash('rgba(239, 68, 68, 0.36)');
    this.particles.burstImpact(p.x, 1.1, 0, '#ef4444', 22);
    this.combo = 0;

    // Push player clear of vehicle
    p.x += p.x >= t.x ? 1.8 : -1.8;
    p.x = Math.max(-6.8, Math.min(6.8, p.x));
    p.speed = Math.max(10, p.speed * 0.42);
    p.invulnTimer = 2.0;
    p.wobbleTimer = 0.7;

    this.triggerDialogue(p.id, this.pick(CHAR_MAP[p.id].quotes.hit), 'hit', true);

    if (this.raceConfig.mode === 'survival') {
      this.hearts--;
      this.cb.onPopup({
        text: 'CRASH!',
        subtext: `${this.hearts} shield${this.hearts === 1 ? '' : 's'} left`,
        color: '#ef4444',
      });
      if (this.hearts <= 0) {
        this.finishRace(false);
      }
    } else {
      this.cb.onPopup({ text: 'DHAMAKA!', subtext: 'Watch the traffic!', color: '#ef4444' });
    }
  }

  private syncVisualWorld(dt: number): void {
    const p = this.player!;

    // Scroll road & ground UVs smoothly to prevent huge coordinates!
    const roadUnitsPerCycle = 260 / 24;
    if (this.roadTex) {
      this.roadTex.offset.y = (p.dist / roadUnitsPerCycle) % 1;
    }
    if (this.groundTex) {
      this.groundTex.offset.y = (p.dist / (280 / 28)) % 1;
    }

    // Recycle roadside props
    for (const prop of this.props) {
      if (prop.dist < p.dist - 24) {
        prop.dist += 196;
      }
      prop.mesh.position.z = -(prop.dist - p.dist);
    }

    // Sync arches
    for (const a of this.arches) {
      const z = -(a.dist - p.dist);
      a.mesh.position.z = z;
      a.mesh.visible = z > -210 && z < 28;
    }

    // Sync boost pads
    for (const pad of this.boostPads) {
      const z = -(pad.dist - p.dist);
      pad.mesh.position.z = z;
      pad.mesh.visible = !pad.usedByPlayer && z > -200 && z < 24;
    }

    // Sync traffic
    for (const t of this.traffic) {
      t.rig.mesh.position.set(t.x, 0, -(t.dist - p.dist));
      t.rig.mesh.visible = Math.abs(t.dist - p.dist) < 205;
    }

    // Sync racers
    for (const r of this.racers) {
      const relZ = -(r.dist - p.dist);
      r.rig.root.position.set(r.x, 0, relZ);
      r.rig.root.visible =
        r.isPlayer
          ? r.invulnTimer > 0
            ? Math.floor(this.clockTime * 16) % 2 === 0
            : true
          : relZ > -180 && relZ < 35;

      // Spin bike wheels & bob suspension
      for (const w of r.rig.wheels) {
        w.rotation.x -= r.speed * dt * 2.8;
      }
      r.rig.bikeGroup.position.y = Math.sin(this.clockTime * 22 + r.x) * (r.speed > 5 ? 0.018 : 0.005);
      r.rig.flagMesh.rotation.y = Math.PI / 2 + Math.sin(this.clockTime * 18 + r.dist) * 0.22;

      // Nitro flames
      r.rig.nitroLeft.visible = r.nitroActive;
      r.rig.nitroRight.visible = r.nitroActive;
      if (r.nitroActive) {
        const s = 0.85 + Math.random() * 0.45;
        r.rig.nitroLeft.scale.set(1, s, 1);
        r.rig.nitroRight.scale.set(1, s, 1);
      }

      // Brake light brightens when braking
      r.rig.tailLightMat.color.set(r.isPlayer && this.input.brake ? '#ff2a2a' : '#7f1d1d');
    }
  }

  private updateRaceCamera(dt: number): void {
    const p = this.player!;
    const camMode = this.storage.data.settings.camera;
    const spdRatio = Math.min(1.25, p.speed / Math.max(1, p.maxSpeed));

    const targetFov =
      (camMode === 'low' ? 68 : 60) + spdRatio * 14 + (p.nitroActive ? 9 : 0);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
    this.camera.updateProjectionMatrix();

    const height = camMode === 'low' ? 2.15 : camMode === 'dynamic' ? 3.55 : 4.25;
    const back = camMode === 'low' ? 5.6 : 6.9 + (p.nitroActive ? 1.15 : 0);
    const camX = p.x * (camMode === 'dynamic' ? 0.72 : 0.88);

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer -= dt;
      shakeX = (Math.random() - 0.5) * this.shakeIntensity;
      shakeY = (Math.random() - 0.5) * this.shakeIntensity;
    }

    this.camera.position.x += (camX + shakeX - this.camera.position.x) * Math.min(1, dt * 8);
    this.camera.position.y += (height + shakeY - this.camera.position.y) * Math.min(1, dt * 8);
    this.camera.position.z += (back - this.camera.position.z) * Math.min(1, dt * 8);

    this.camera.lookAt(p.x * 0.65, 1.35, -14);
  }

  private computeStandings(): RacerEntity[] {
    const list = [...this.racers];
    if (this.raceConfig.mode === 'kick') {
      list.sort((a, b) => b.kos - a.kos || b.dist - a.dist);
    } else {
      list.sort((a, b) => b.dist - a.dist);
    }
    return list;
  }

  private finishRace(reachedGoal: boolean): void {
    const p = this.player!;
    this.phase = 'finished';
    this.audio.setEngineState(false);
    this.cb.onMotionBlur(0);

    const standings = this.computeStandings();
    const pos = standings.findIndex((r) => r.isPlayer) + 1;
    const won =
      this.raceConfig.mode === 'survival'
        ? p.dist >= 800
        : this.raceConfig.mode === 'timetrial'
          ? reachedGoal
          : pos === 1 || (this.raceConfig.mode === 'kick' && p.kos >= (this.raceConfig.koTarget ?? 5));

    this.resultWon = won;
    this.resultCameraAngle = 0.2;

    if (won) {
      this.audio.playVictory();
      this.particles.burstConfetti(p.x, 2.2, 0, 42);
      this.triggerDialogue(p.id, this.pick(CHAR_MAP[p.id].quotes.win), 'win', true);
    } else {
      this.audio.playDefeat();
      this.triggerDialogue(p.id, this.pick(CHAR_MAP[p.id].quotes.lose), 'lose', true);
    }

    // Rewards
    const baseReward =
      this.raceConfig.mode === 'survival'
        ? Math.round(p.dist * 0.14)
        : Math.max(60, 260 - (pos - 1) * 40);
    const koReward = p.kos * 45;
    const nearMissReward = this.nearMisses * 14;
    const bonusReward = won ? (this.raceConfig.careerStageId ? 150 : 90) : 0;
    const totalCoins = baseReward + koReward + nearMissReward + bonusReward + this.coinsThisRace;

    let stars = 1;
    if (this.raceConfig.mode === 'survival') {
      stars = p.dist >= 2200 ? 3 : p.dist >= 1200 ? 2 : 1;
    } else if (this.raceConfig.mode === 'timetrial') {
      stars = won ? (this.timeRemaining >= 14 ? 3 : this.timeRemaining >= 6 ? 2 : 1) : 1;
    } else {
      stars = pos === 1 ? 3 : pos <= 3 ? 2 : 1;
    }

    // Update persistent save stats
    this.storage.data.stats.racesPlayed++;
    if (won) this.storage.data.stats.racesWon++;
    this.storage.data.stats.totalKOs += p.kos;
    this.storage.data.stats.totalNearMisses += this.nearMisses;
    this.storage.addCoins(totalCoins);

    let newRecord = false;
    if (this.raceConfig.mode === 'survival') {
      if (p.dist > this.storage.data.survivalBestDist) {
        this.storage.data.survivalBestDist = Math.round(p.dist);
        newRecord = true;
      }
    } else if (reachedGoal) {
      const key = `${this.raceConfig.mode}_${this.raceConfig.track}`;
      const prev = this.storage.data.bestTimes[key];
      if (!prev || this.raceElapsed < prev) {
        this.storage.data.bestTimes[key] = Number(this.raceElapsed.toFixed(2));
        newRecord = true;
      }
    }

    let unlockedChar: CharacterId | undefined;
    if (this.raceConfig.careerStageId && won) {
      const sid = this.raceConfig.careerStageId;
      const oldStars = this.storage.data.careerStars[sid] || 0;
      if (stars > oldStars) this.storage.data.careerStars[sid] = stars;
      // Career character unlock check
      const match = CHARACTERS.find((c) => c.unlockCareerStage === sid);
      if (match && !this.storage.isCharacterUnlocked(match.id)) {
        this.storage.unlockCharacter(match.id, true);
        unlockedChar = match.id;
      }
    }
    this.storage.save();

    this.view = 'results';
    this.cb.onRaceFinish({
      mode: this.raceConfig.mode,
      track: this.raceConfig.track,
      timeOfDay: this.raceConfig.timeOfDay,
      position: pos,
      totalRacers: this.racers.length,
      won,
      stars,
      finishTime: this.raceElapsed,
      distance: Math.round(p.dist),
      kos: p.kos,
      nearMisses: this.nearMisses,
      baseReward,
      koReward,
      nearMissReward,
      bonusReward,
      totalCoins,
      careerStageId: this.raceConfig.careerStageId,
      unlockedChar,
      newRecord,
      standings: standings.map((r, i) => ({
        characterId: r.id,
        name: r.name,
        color: CHAR_MAP[r.id].accentColor,
        emoji: CHAR_MAP[r.id].avatarEmoji,
        isPlayer: r.isPlayer,
        position: i + 1,
        distance: Math.round(r.dist),
        kos: r.kos,
        time: this.raceElapsed + i * 0.85,
      })),
    });
  }

  private emitHud(): void {
    const p = this.player;
    if (!p) return;
    const standings = this.computeStandings();
    const pos = standings.findIndex((r) => r.isPlayer) + 1;
    const targetDist = this.raceConfig.mode === 'survival' ? 2000 : this.raceConfig.distance;

    // Check if an opponent is in kick range right now!
    let kickTarget = false;
    for (const r of this.racers) {
      if (r === p || r.knockoutTimer > 0) continue;
      if (Math.abs(r.x - p.x) <= p.kickRange + 0.5 && Math.abs(r.dist - p.dist) <= 4.5) {
        kickTarget = true;
        break;
      }
    }

    this.cb.onHudUpdate({
      phase: this.phase,
      countdownValue: Math.max(0, Math.ceil(this.countdownTimer)),
      speedKmh: Math.round(p.speed * 3.6),
      maxSpeedKmh: Math.round(p.maxSpeed * 3.6),
      position: pos,
      totalRacers: this.racers.length,
      distance: Math.round(p.dist),
      targetDistance: targetDist,
      elapsed: this.raceElapsed,
      timeRemaining: this.timeRemaining,
      nitro: Math.round(p.nitro),
      nitroActive: p.nitroActive,
      kickCooldown: p.kickCooldownMax > 0 ? p.kickCooldown / p.kickCooldownMax : 0,
      kickAvailableTarget: kickTarget,
      kos: p.kos,
      koTarget: this.raceConfig.koTarget ?? 5,
      nearMisses: this.nearMisses,
      hearts: this.hearts,
      maxHearts: this.maxHearts,
      combo: this.combo,
      coinsThisRace: this.coinsThisRace,
      wrongSideWarning: false,
      wrongWay: false,
      racerProgress: this.racers.map((r) => ({
        id: r.id,
        name: r.name,
        color: CHAR_MAP[r.id].accentColor,
        progress: Math.max(0, Math.min(1, r.dist / Math.max(1, targetDist))),
        isPlayer: r.isPlayer,
        knockedOut: r.knockoutTimer > 0,
      })),
      musicPlaying: this.storage.data.settings.musicOn,
      mode: this.raceConfig.mode,
      track: this.raceConfig.track,
      timeOfDay: this.raceConfig.timeOfDay,
    });
  }

  // ---- Input Drag to Spin 3D Showcase ----
  private handlePointerDown(e: PointerEvent): void {
    if (this.view === 'home' || this.view === 'characters' || this.view === 'garage') {
      this.isDraggingShowcase = true;
      this.dragStartX = e.clientX;
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.isDraggingShowcase) return;
    const dx = e.clientX - this.dragStartX;
    this.dragStartX = e.clientX;
    this.showcaseDragAngle += dx * 0.012;
  }

  private handlePointerUp(): void {
    this.isDraggingShowcase = false;
  }

  private handleResize(): void {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.dispose();
  }
}
