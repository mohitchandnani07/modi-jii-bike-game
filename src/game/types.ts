export type ScreenId =
  | 'loading'
  | 'home'
  | 'characters'
  | 'garage'
  | 'modes'
  | 'career'
  | 'settings'
  | 'sound'
  | 'rewards'
  | 'achievements'
  | 'tutorial'
  | 'race'
  | 'results';

export type GameModeId =
  | 'career'
  | 'quick'
  | 'battle'
  | 'survival'
  | 'kick'
  | 'timetrial';

export type TrackTheme = 'highway' | 'city' | 'rally';
export type TimeOfDay = 'day' | 'night';
export type GraphicsQuality = 'low' | 'medium' | 'high';
export type CameraMode = 'chase' | 'dynamic' | 'low';
export type MusicTrackId = 'dhol_dj' | 'heer_parody' | 'hawaon_parody' | 'rally_drop';

export type CharacterId =
  | 'modi'
  | 'rahul'
  | 'kejru'
  | 'didi'
  | 'netabaap'
  | 'yuvanetaji';

export type UpgradeKey = 'speed' | 'accel' | 'nitro' | 'kick';

export type ShowcaseAnim = 'idle' | 'wave' | 'kick' | 'victory' | 'lose';

export interface CharacterStats {
  speed: number; // 1-100
  accel: number; // 1-100
  nitro: number; // 1-100
  kick: number; // 1-100
  handling: number; // 1-100
}

export interface CharacterDef {
  id: CharacterId;
  name: string;
  tagline: string;
  bikeName: string;
  bikeStyle: 'cruiser' | 'streetfighter' | 'scooter' | 'sport' | 'chopper' | 'superbike';
  unlockCost: number; // 0 = unlocked by default
  unlockCareerStage?: number; // optional alternate hint
  avatarEmoji: string;
  accentColor: string;
  secondaryColor: string;
  skinColor: string;
  outfitColor: string;
  outfitAccent: string;
  hairColor: string;
  hasBeard: boolean;
  hasMustache: boolean;
  hasGlasses: boolean;
  hasMuffler: boolean;
  hasSunglasses: boolean;
  hasSareeTrim: boolean;
  voicePitch: number;
  voiceRate: number;
  stats: CharacterStats;
  quotes: {
    start: string[];
    kick: string[];
    hit: string[];
    overtake: string[];
    nitro: string[];
    win: string[];
    lose: string[];
  };
}

export interface LiveryDef {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  trim: string;
  cost: number;
}

export interface CareerStage {
  id: number;
  title: string;
  subtitle: string;
  track: TrackTheme;
  timeOfDay: TimeOfDay;
  distance: number;
  opponents: number;
  aiSkill: number; // 0.65 - 1.05
  mode: GameModeId;
  rewardCoins: number;
  unlockCharId?: CharacterId;
}

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  reward: number;
  icon: string;
  target: number;
  statKey:
    | 'racesPlayed'
    | 'racesWon'
    | 'totalKOs'
    | 'totalNearMisses'
    | 'totalCoinsEarned'
    | 'unlockedChars'
    | 'totalUpgrades'
    | 'survivalBest'
    | 'careerStars'
    | 'nitroUses';
}

export interface GameSettings {
  musicOn: boolean;
  sfxOn: boolean;
  voiceOn: boolean;
  popupVoiceAll: boolean;
  masterVolume: number; // 0..1
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  musicTrack: MusicTrackId;
  graphics: GraphicsQuality;
  camera: CameraMode;
  vibration: boolean;
  controlScale: number; // 0.85..1.2
  preferredTrack: TrackTheme;
  preferredTime: TimeOfDay;
  lastMode: GameModeId;
}

export interface SaveData {
  coins: number;
  selectedCharacter: CharacterId;
  unlockedCharacters: CharacterId[];
  upgrades: Record<CharacterId, Record<UpgradeKey, number>>; // level 1..5
  liveries: Record<CharacterId, string>;
  unlockedLiveries: string[];
  careerStars: Record<number, number>; // stageId -> 1..3 stars
  bestTimes: Record<string, number>;
  survivalBestDist: number;
  dailyStreak: number;
  lastDailyClaimDate: string; // YYYY-MM-DD
  claimedAchievements: string[];
  stats: {
    racesPlayed: number;
    racesWon: number;
    totalKOs: number;
    totalNearMisses: number;
    totalCoinsEarned: number;
    nitroUses: number;
  };
  tutorialDone: boolean;
  settings: GameSettings;
}

export interface RaceConfig {
  mode: GameModeId;
  track: TrackTheme;
  timeOfDay: TimeOfDay;
  distance: number; // meters
  aiCount: number;
  aiSkill: number;
  careerStageId?: number;
  koTarget?: number;
  timeLimit?: number; // seconds
}

export interface DialogueEvent {
  characterId: CharacterId;
  speakerName: string;
  accentColor: string;
  avatarEmoji: string;
  text: string;
  mood: 'hype' | 'kick' | 'hit' | 'nitro' | 'win' | 'lose';
}

export interface PopupEvent {
  text: string;
  subtext?: string;
  color: string;
}

export interface HudSnapshot {
  phase: 'countdown' | 'racing' | 'paused' | 'finished';
  countdownValue: number; // 3, 2, 1, 0 (GO)
  speedKmh: number;
  maxSpeedKmh: number;
  position: number;
  totalRacers: number;
  distance: number;
  targetDistance: number;
  elapsed: number;
  timeRemaining: number;
  nitro: number; // 0..100
  nitroActive: boolean;
  kickCooldown: number; // 0..1 (0 = ready)
  kickAvailableTarget: boolean;
  kos: number;
  koTarget: number;
  nearMisses: number;
  hearts: number;
  maxHearts: number;
  combo: number;
  coinsThisRace: number;
  wrongSideWarning: boolean;
  wrongWay: boolean;
  racerProgress: Array<{
    id: CharacterId;
    name: string;
    color: string;
    progress: number; // 0..1
    isPlayer: boolean;
    knockedOut: boolean;
  }>;
  musicPlaying: boolean;
  mode: GameModeId;
  track: TrackTheme;
  timeOfDay: TimeOfDay;
}

export interface RaceResult {
  mode: GameModeId;
  track: TrackTheme;
  timeOfDay: TimeOfDay;
  position: number;
  totalRacers: number;
  won: boolean;
  stars: number;
  finishTime: number;
  distance: number;
  kos: number;
  nearMisses: number;
  baseReward: number;
  koReward: number;
  nearMissReward: number;
  bonusReward: number;
  totalCoins: number;
  careerStageId?: number;
  unlockedChar?: CharacterId;
  newRecord: boolean;
  standings: Array<{
    characterId: CharacterId;
    name: string;
    color: string;
    emoji: string;
    isPlayer: boolean;
    position: number;
    distance: number;
    kos: number;
    time: number;
  }>;
}

export interface InputState {
  left: boolean;
  right: boolean;
  accel: boolean;
  brake: boolean;
  nitro: boolean;
  kickPressed: boolean;
  hornPressed: boolean;
}
