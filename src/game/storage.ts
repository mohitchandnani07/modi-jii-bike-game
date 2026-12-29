import { ACHIEVEMENTS, CHARACTERS, DAILY_REWARDS, LIVERIES, UPGRADE_INFO } from './data';
import type { CharacterId, GameSettings, SaveData, UpgradeKey } from './types';

const STORAGE_KEY = 'modi_jii_racing_save_v1';

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function defaultUpgrades(): Record<CharacterId, Record<UpgradeKey, number>> {
  const map = {} as Record<CharacterId, Record<UpgradeKey, number>>;
  for (const c of CHARACTERS) {
    map[c.id] = { speed: 1, accel: 1, nitro: 1, kick: 1 };
  }
  return map;
}

function defaultLiveries(): Record<CharacterId, string> {
  const map = {} as Record<CharacterId, string>;
  for (const c of CHARACTERS) {
    map[c.id] = 'default';
  }
  return map;
}

export function createDefaultSettings(): GameSettings {
  return {
    musicOn: true,
    sfxOn: true,
    voiceOn: true,
    popupVoiceAll: true,
    masterVolume: 0.85,
    musicVolume: 0.55,
    sfxVolume: 0.8,
    musicTrack: 'hawaon_parody',
    graphics: 'medium',
    camera: 'dynamic',
    vibration: true,
    controlScale: 1.0,
    preferredTrack: 'highway',
    preferredTime: 'day',
    lastMode: 'quick',
  };
}

export function createDefaultSave(): SaveData {
  return {
    coins: 250,
    selectedCharacter: 'modi',
    unlockedCharacters: ['modi'],
    upgrades: defaultUpgrades(),
    liveries: defaultLiveries(),
    unlockedLiveries: ['default'],
    careerStars: {},
    bestTimes: {},
    survivalBestDist: 0,
    dailyStreak: 0,
    lastDailyClaimDate: '',
    claimedAchievements: [],
    stats: {
      racesPlayed: 0,
      racesWon: 0,
      totalKOs: 0,
      totalNearMisses: 0,
      totalCoinsEarned: 250,
      nitroUses: 0,
    },
    tutorialDone: false,
    settings: createDefaultSettings(),
  };
}

export class GameStorage {
  public data: SaveData;

  constructor() {
    this.data = this.load();
  }

  private load(): SaveData {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultSave();
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      const def = createDefaultSave();
      return {
        ...def,
        ...parsed,
        unlockedCharacters:
          Array.isArray(parsed.unlockedCharacters) && parsed.unlockedCharacters.length > 0
            ? Array.from(new Set(['modi', ...parsed.unlockedCharacters])) as CharacterId[]
            : def.unlockedCharacters,
        upgrades: { ...def.upgrades, ...(parsed.upgrades || {}) },
        liveries: { ...def.liveries, ...(parsed.liveries || {}) },
        unlockedLiveries:
          Array.isArray(parsed.unlockedLiveries) && parsed.unlockedLiveries.length > 0
            ? Array.from(new Set(['default', ...parsed.unlockedLiveries]))
            : def.unlockedLiveries,
        careerStars: { ...(parsed.careerStars || {}) },
        bestTimes: { ...(parsed.bestTimes || {}) },
        claimedAchievements: Array.isArray(parsed.claimedAchievements)
          ? parsed.claimedAchievements
          : [],
        stats: { ...def.stats, ...(parsed.stats || {}) },
        settings: { ...def.settings, ...(parsed.settings || {}) },
      };
    } catch {
      return createDefaultSave();
    }
  }

  public save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore quota errors
    }
  }

  public resetAll(): void {
    this.data = createDefaultSave();
    this.save();
  }

  public addCoins(amount: number): void {
    const clean = Math.max(0, Math.round(amount));
    this.data.coins += clean;
    this.data.stats.totalCoinsEarned += clean;
    this.save();
  }

  public spendCoins(amount: number): boolean {
    if (this.data.coins < amount) return false;
    this.data.coins -= amount;
    this.save();
    return true;
  }

  public isCharacterUnlocked(id: CharacterId): boolean {
    return this.data.unlockedCharacters.includes(id);
  }

  public unlockCharacter(id: CharacterId, free = false): boolean {
    if (this.isCharacterUnlocked(id)) return true;
    const def = CHARACTERS.find((c) => c.id === id);
    if (!def) return false;
    if (!free && !this.spendCoins(def.unlockCost)) return false;
    this.data.unlockedCharacters.push(id);
    this.save();
    return true;
  }

  public selectCharacter(id: CharacterId): void {
    if (this.isCharacterUnlocked(id)) {
      this.data.selectedCharacter = id;
      this.save();
    }
  }

  public getUpgradeLevel(charId: CharacterId, key: UpgradeKey): number {
    return this.data.upgrades[charId]?.[key] ?? 1;
  }

  public getUpgradeCost(charId: CharacterId, key: UpgradeKey): number {
    const level = this.getUpgradeLevel(charId, key);
    const info = UPGRADE_INFO[key];
    return info.baseCost + (level - 1) * info.step;
  }

  public buyUpgrade(charId: CharacterId, key: UpgradeKey): boolean {
    const level = this.getUpgradeLevel(charId, key);
    if (level >= 5) return false;
    const cost = this.getUpgradeCost(charId, key);
    if (!this.spendCoins(cost)) return false;
    if (!this.data.upgrades[charId]) {
      this.data.upgrades[charId] = { speed: 1, accel: 1, nitro: 1, kick: 1 };
    }
    this.data.upgrades[charId][key] = level + 1;
    this.save();
    return true;
  }

  public getTotalUpgradesPurchased(): number {
    let total = 0;
    for (const c of CHARACTERS) {
      const up = this.data.upgrades[c.id];
      if (!up) continue;
      total += (up.speed - 1) + (up.accel - 1) + (up.nitro - 1) + (up.kick - 1);
    }
    return total;
  }

  public getTotalCareerStars(): number {
    return Object.values(this.data.careerStars).reduce((a, b) => a + b, 0);
  }

  public isLiveryUnlocked(liveryId: string): boolean {
    return this.data.unlockedLiveries.includes(liveryId);
  }

  public unlockOrEquipLivery(charId: CharacterId, liveryId: string): boolean {
    const livery = LIVERIES.find((l) => l.id === liveryId);
    if (!livery) return false;
    if (!this.isLiveryUnlocked(liveryId)) {
      if (!this.spendCoins(livery.cost)) return false;
      this.data.unlockedLiveries.push(liveryId);
    }
    this.data.liveries[charId] = liveryId;
    this.save();
    return true;
  }

  public canClaimDaily(): boolean {
    return this.data.lastDailyClaimDate !== todayKey();
  }

  public claimDaily(): number {
    if (!this.canClaimDaily()) return 0;
    const nextStreak = this.data.dailyStreak % DAILY_REWARDS.length;
    const reward = DAILY_REWARDS[nextStreak].coins;
    this.data.dailyStreak = nextStreak + 1;
    this.data.lastDailyClaimDate = todayKey();
    this.addCoins(reward);
    return reward;
  }

  public getAchievementProgress(statKey: (typeof ACHIEVEMENTS)[number]['statKey']): number {
    switch (statKey) {
      case 'racesPlayed':
        return this.data.stats.racesPlayed;
      case 'racesWon':
        return this.data.stats.racesWon;
      case 'totalKOs':
        return this.data.stats.totalKOs;
      case 'totalNearMisses':
        return this.data.stats.totalNearMisses;
      case 'totalCoinsEarned':
        return this.data.stats.totalCoinsEarned;
      case 'unlockedChars':
        return this.data.unlockedCharacters.length;
      case 'totalUpgrades':
        return this.getTotalUpgradesPurchased();
      case 'survivalBest':
        return Math.round(this.data.survivalBestDist);
      case 'careerStars':
        return this.getTotalCareerStars();
      case 'nitroUses':
        return this.data.stats.nitroUses;
    }
  }

  public countClaimableAchievements(): number {
    let count = 0;
    for (const a of ACHIEVEMENTS) {
      if (this.data.claimedAchievements.includes(a.id)) continue;
      if (this.getAchievementProgress(a.statKey) >= a.target) count++;
    }
    return count;
  }

  public claimAchievement(id: string): number {
    const a = ACHIEVEMENTS.find((x) => x.id === id);
    if (!a) return 0;
    if (this.data.claimedAchievements.includes(id)) return 0;
    if (this.getAchievementProgress(a.statKey) < a.target) return 0;
    this.data.claimedAchievements.push(id);
    this.addCoins(a.reward);
    return a.reward;
  }
}
