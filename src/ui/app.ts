import { AudioEngine } from '../game/audio';
import {
  ACHIEVEMENTS,
  CAREER_STAGES,
  CHAR_MAP,
  CHARACTERS,
  DAILY_REWARDS,
  HAWAON_LYRIC_LINES,
  HEER_LYRIC_LINES,
  LIVERIES,
  LOADING_TIPS,
  MODE_INFO,
  MUSIC_TRACK_INFO,
  TRACK_INFO,
  UPGRADE_INFO,
} from '../game/data';
import { GameEngine } from '../game/engine';
import { GameStorage } from '../game/storage';
import type {
  CharacterId,
  DialogueEvent,
  GameModeId,
  HudSnapshot,
  MusicTrackId,
  PopupEvent,
  RaceResult,
  ScreenId,
  ShowcaseAnim,
  TimeOfDay,
  TrackTheme,
  UpgradeKey,
} from '../game/types';

export class GameAppUI {
  private root: HTMLElement;
  private blurEl: HTMLElement;
  private flashEl: HTMLElement;
  private storage: GameStorage;
  private audio: AudioEngine;
  private engine: GameEngine;

  private screen: ScreenId = 'loading';
  private lastResult: RaceResult | null = null;
  private pauseOpen = false;
  private rotateDismissed = false;
  private confirmReset = false;

  private dialogueEl: HTMLElement | null = null;
  private dialogueTimer: number | null = null;
  private popupEl: HTMLElement | null = null;
  private popupTimer: number | null = null;
  private hudRefs: {
    pos?: HTMLElement;
    speed?: HTMLElement;
    dist?: HTMLElement;
    nitroFill?: HTMLElement;
    kickCd?: HTMLElement;
    kickBtn?: HTMLElement;
    countdown?: HTMLElement;
    progFill?: HTMLElement;
    progDots?: HTMLElement;
    musicBtn?: HTMLElement;
    extraLabel?: HTMLElement;
    extraVal?: HTMLElement;
  } = {};

  private tutorialStep = 0;
  private heerLyricIdx = 0;
  private heerLyricTimer: number | null = null;

  constructor(
    root: HTMLElement,
    blurEl: HTMLElement,
    flashEl: HTMLElement,
    storage: GameStorage,
    audio: AudioEngine,
    engine: GameEngine
  ) {
    this.root = root;
    this.blurEl = blurEl;
    this.flashEl = flashEl;
    this.storage = storage;
    this.audio = audio;
    this.engine = engine;

    document.documentElement.style.setProperty(
      '--control-scale',
      String(this.storage.data.settings.controlScale)
    );

    this.bindKeyboard();
    this.startLoadingSequence();
  }

  private click(): void {
    this.audio.unlock();
    this.audio.playClick();
  }

  private startLoadingSequence(): void {
    this.screen = 'loading';
    const tip = LOADING_TIPS[Math.floor(Math.random() * LOADING_TIPS.length)];
    this.root.innerHTML = `
      <div class="screen loading-screen">
        <div class="brand-logo">
          <div class="line-modi">“MODI”</div>
          <div class="line-jii">“JII”</div>
        </div>
        <div class="brand-sub">3D Indian Political Parody Bike Racing</div>
        <div class="spinner-chakra"></div>
        <div class="load-bar"><div class="load-fill" id="load-fill"></div></div>
        <div class="load-tip">${tip}</div>
      </div>
    `;

    const fill = document.getElementById('load-fill');
    let pct = 0;
    const iv = window.setInterval(() => {
      pct += 16 + Math.random() * 14;
      if (pct >= 100) {
        pct = 100;
        window.clearInterval(iv);
        if (fill) fill.style.width = '100%';
        setTimeout(() => {
          if (!this.storage.data.tutorialDone) {
            this.showScreen('home');
            this.openTutorial();
          } else {
            this.showScreen('home');
          }
        }, 280);
      } else if (fill) {
        fill.style.width = `${pct}%`;
      }
    }, 120);
  }

  public showScreen(screen: ScreenId): void {
    this.screen = screen;
    this.pauseOpen = false;
    this.confirmReset = false;

    if (screen === 'home') this.engine.setView('home');
    else if (screen === 'characters') this.engine.setView('characters');
    else if (screen === 'garage') this.engine.setView('garage');

    this.render();
  }

  public openTutorial(): void {
    this.tutorialStep = 0;
    this.screen = 'tutorial';
    this.render();
  }

  private renderTopBar(backTarget?: ScreenId): string {
    const canDaily = this.storage.canClaimDaily();
    const claimableAch = this.storage.countClaimableAchievements();
    const musicOn = this.storage.data.settings.musicOn;
    const isNight = this.storage.data.settings.preferredTime === 'night';

    return `
      <div class="top-bar">
        <div class="hud-cluster">
          ${
            backTarget
              ? `<button class="btn btn-sm interactive" data-nav="${backTarget}">← Back</button>`
              : `<div class="coin-pill">🪙 <span id="top-coins">${this.storage.data.coins}</span></div>`
          }
          ${
            backTarget
              ? `<div class="coin-pill">🪙 <span id="top-coins">${this.storage.data.coins}</span></div>`
              : `<button class="icon-chip" id="btn-time-toggle">${isNight ? '🌙 Night' : '☀️ Day'}</button>`
          }
        </div>
        <div class="hud-cluster">
          <button class="icon-chip" data-nav="rewards">🎁 Daily${canDaily ? '<span class="badge-dot"></span>' : ''}</button>
          <button class="icon-chip" data-nav="achievements">🏅${claimableAch > 0 ? `<span class="badge-dot"></span>` : ''}</button>
          <button class="icon-chip" id="btn-top-music">${musicOn ? '🎵 ON' : '🔇 OFF'}</button>
        </div>
      </div>
    `;
  }

  private renderRotateBanner(): string {
    if (this.rotateDismissed) return '';
    return `
      <div class="rotate-banner enabled" id="rotate-banner">
        <div style="font-size:3rem">📱↻</div>
        <div class="panel-title">Best in Landscape!</div>
        <p style="color:#cbd5e1;max-width:280px;font-size:0.9rem">
          Rotate your phone sideways for the best 3D bike racing controls and wide highway view.
        </p>
        <button class="btn btn-primary" id="btn-dismiss-rotate">Play Anyway</button>
      </div>
    `;
  }

  private render(): void {
    this.stopHeerLyrics();

    if (this.screen === 'home') this.renderHome();
    else if (this.screen === 'characters') this.renderCharacters();
    else if (this.screen === 'garage') this.renderGarage();
    else if (this.screen === 'modes') this.renderModes();
    else if (this.screen === 'career') this.renderCareer();
    else if (this.screen === 'settings') this.renderSettings();
    else if (this.screen === 'sound') this.renderSound();
    else if (this.screen === 'rewards') this.renderRewards();
    else if (this.screen === 'achievements') this.renderAchievements();
    else if (this.screen === 'tutorial') this.renderTutorial();
    else if (this.screen === 'race') this.renderRaceHud();
    else if (this.screen === 'results') this.renderResults();

    this.attachCommonListeners();
  }

  private attachCommonListeners(): void {
    this.root.querySelectorAll('[data-nav]').forEach((el) => {
      el.addEventListener('click', () => {
        this.click();
        const target = el.getAttribute('data-nav') as ScreenId;
        this.showScreen(target);
      });
    });

    const topMusic = this.root.querySelector('#btn-top-music');
    topMusic?.addEventListener('click', () => {
      this.click();
      const on = this.engine.toggleMusicQuick();
      topMusic.textContent = on ? '🎵 ON' : '🔇 OFF';
      if (this.screen === 'home') this.render();
    });

    const timeToggle = this.root.querySelector('#btn-time-toggle');
    timeToggle?.addEventListener('click', () => {
      this.click();
      const next: TimeOfDay =
        this.storage.data.settings.preferredTime === 'day' ? 'night' : 'day';
      this.storage.data.settings.preferredTime = next;
      this.storage.save();
      this.engine.applyAtmosphere(this.storage.data.settings.preferredTrack, next);
      this.engine.setShowcaseCharacter(this.storage.data.selectedCharacter);
      this.render();
    });

    const dismissRot = this.root.querySelector('#btn-dismiss-rotate');
    dismissRot?.addEventListener('click', () => {
      this.rotateDismissed = true;
      document.getElementById('rotate-banner')?.remove();
    });
  }

  private renderHome(): void {
    const sel = CHAR_MAP[this.storage.data.selectedCharacter];
    const trackInfo = MUSIC_TRACK_INFO[this.storage.data.settings.musicTrack];

    this.root.innerHTML = `
      <div class="screen">
        ${this.renderTopBar()}
        <div class="home-layout">
          <div class="home-left">
            <div class="home-title-card">
              <div class="brand-logo">
                <div class="line-modi">“MODI”</div>
                <div class="line-jii">“JII”</div>
              </div>
              <div class="brand-sub">Desi Parody 3D Bike Racing</div>
            </div>
            <div class="home-hero-badge">
              <span>${sel.avatarEmoji}</span>
              <span>${sel.name} • <span style="color:#facc15">${sel.bikeName}</span></span>
            </div>
            ${
              this.storage.data.settings.musicOn
                ? `<div class="now-playing-pill">🎶 ${trackInfo.title}</div>`
                : ''
            }
          </div>

          <div class="home-right">
            <button class="btn btn-primary home-play-btn" id="btn-play-now">
              🏁 PLAY GAME
            </button>
            <div class="home-grid">
              <button class="btn" data-nav="characters">🧑‍🎤 CHARACTER SELECT</button>
              <button class="btn" data-nav="garage">🔧 GARAGE</button>
              <button class="btn" data-nav="modes">🏆 GAME MODES</button>
              <button class="btn" data-nav="career">🗺️ CAREER</button>
              <button class="btn" data-nav="settings">⚙️ SETTINGS</button>
              <button class="btn" data-nav="sound">🔊 SOUND SETTINGS</button>
            </div>
          </div>
        </div>
      </div>
      ${this.renderRotateBanner()}
    `;

    this.root.querySelector('#btn-play-now')?.addEventListener('click', () => {
      this.click();
      this.launchMode(this.storage.data.settings.lastMode || 'quick');
    });
  }

  private renderCharacters(): void {
    const selId = this.storage.data.selectedCharacter;
    const sel = CHAR_MAP[selId];
    const unlocked = this.storage.isCharacterUnlocked(selId);

    this.root.innerHTML = `
      <div class="screen">
        ${this.renderTopBar('home')}
        <div class="side-layout" style="margin-top:8px">
          <div style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:flex-start;gap:8px">
            <div class="home-hero-badge" style="font-size:0.9rem">
              Drag 3D bike to spin ↻
            </div>
            <div class="anim-bar">
              <button class="btn btn-sm" data-anim="wave">👋 Wave</button>
              <button class="btn btn-sm" data-anim="kick">🦶 Kick</button>
              <button class="btn btn-sm" data-anim="victory">🎉 Victory</button>
              <button class="btn btn-sm" data-anim="lose">😭 Lose</button>
            </div>
          </div>

          <div class="glass-panel char-list-panel">
            <div class="panel-header" style="margin-bottom:2px">
              <div class="panel-title">Character Select</div>
            </div>
            <div class="char-cards-grid">
              ${CHARACTERS.map((c) => {
                const isUnl = this.storage.isCharacterUnlocked(c.id);
                const isAct = c.id === selId;
                return `
                  <button class="char-card ${isAct ? 'active' : ''} ${isUnl ? '' : 'locked'}" data-char="${c.id}">
                    <div class="char-card-top">
                      <span>${c.avatarEmoji}</span>
                      <span style="font-size:0.72rem;font-weight:800;color:${isUnl ? '#10b981' : '#facc15'}">
                        ${isUnl ? (isAct ? 'SELECTED' : 'READY') : `🔒 ${c.unlockCost}`}
                      </span>
                    </div>
                    <div class="char-name">${c.name}</div>
                    <div class="char-bike">${c.bikeName}</div>
                  </button>
                `;
              }).join('')}
            </div>

            <div style="background:rgba(255,255,255,0.05);border-radius:12px;padding:9px;display:flex;flex-direction:column;gap:5px">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <strong style="color:${sel.accentColor}">${sel.name}</strong>
                <span style="font-size:0.75rem;color:#fde68a">“${sel.tagline}”</span>
              </div>
              ${this.statBar('Speed', sel.stats.speed)}
              ${this.statBar('Accel', sel.stats.accel)}
              ${this.statBar('Nitro', sel.stats.nitro)}
              ${this.statBar('Kick', sel.stats.kick)}
              ${this.statBar('Handling', sel.stats.handling)}
            </div>

            <div style="display:flex;gap:8px">
              ${
                unlocked
                  ? `<button class="btn btn-primary" style="flex:1" id="btn-race-char">🏁 Race as ${sel.name}</button>`
                  : `<button class="btn btn-green" style="flex:1" id="btn-unlock-char">🔓 Unlock (${sel.unlockCost} 🪙)</button>`
              }
            </div>
          </div>
        </div>
      </div>
    `;

    this.root.querySelectorAll('[data-char]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.click();
        const id = btn.getAttribute('data-char') as CharacterId;
        this.engine.setShowcaseCharacter(id, 'wave');
        if (this.storage.isCharacterUnlocked(id)) {
          this.storage.selectCharacter(id);
          this.audio.speakCharacterLine(id, CHAR_MAP[id].quotes.start[0], true);
          this.render();
        } else {
          // Preview locked character!
          this.renderCharacterPreview(id);
        }
      });
    });

    this.root.querySelectorAll('[data-anim]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.click();
        const anim = btn.getAttribute('data-anim') as ShowcaseAnim;
        this.engine.setShowcaseAnim(anim);
      });
    });

    this.root.querySelector('#btn-race-char')?.addEventListener('click', () => {
      this.click();
      this.launchMode(this.storage.data.settings.lastMode || 'quick');
    });
  }

  private renderCharacterPreview(previewId: CharacterId): void {
    const sel = CHAR_MAP[previewId];
    const unlocked = this.storage.isCharacterUnlocked(previewId);

    this.root.innerHTML = `
      <div class="screen">
        ${this.renderTopBar('home')}
        <div class="side-layout" style="margin-top:8px">
          <div style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:flex-start;gap:8px">
            <div class="home-hero-badge">Previewing ${sel.name} ${unlocked ? '' : '🔒'}</div>
            <div class="anim-bar">
              <button class="btn btn-sm" data-anim="wave">👋 Wave</button>
              <button class="btn btn-sm" data-anim="kick">🦶 Kick</button>
              <button class="btn btn-sm" data-anim="victory">🎉 Victory</button>
              <button class="btn btn-sm" data-anim="lose">😭 Lose</button>
            </div>
          </div>

          <div class="glass-panel char-list-panel">
            <div class="panel-header" style="margin-bottom:2px">
              <div class="panel-title">Character Select</div>
            </div>
            <div class="char-cards-grid">
              ${CHARACTERS.map((c) => {
                const isUnl = this.storage.isCharacterUnlocked(c.id);
                const isAct = c.id === previewId;
                return `
                  <button class="char-card ${isAct ? 'active' : ''} ${isUnl ? '' : 'locked'}" data-char="${c.id}">
                    <div class="char-card-top">
                      <span>${c.avatarEmoji}</span>
                      <span style="font-size:0.72rem;font-weight:800;color:${isUnl ? '#10b981' : '#facc15'}">
                        ${isUnl ? (c.id === this.storage.data.selectedCharacter ? 'SELECTED' : 'READY') : `🔒 ${c.unlockCost}`}
                      </span>
                    </div>
                    <div class="char-name">${c.name}</div>
                    <div class="char-bike">${c.bikeName}</div>
                  </button>
                `;
              }).join('')}
            </div>

            <div style="background:rgba(255,255,255,0.05);border-radius:12px;padding:9px;display:flex;flex-direction:column;gap:5px">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <strong style="color:${sel.accentColor}">${sel.name}</strong>
                <span style="font-size:0.74rem;color:#fde68a">
                  ${sel.unlockCareerStage ? `Win Career #${sel.unlockCareerStage} or buy` : 'Unlock with coins'}
                </span>
              </div>
              ${this.statBar('Speed', sel.stats.speed)}
              ${this.statBar('Accel', sel.stats.accel)}
              ${this.statBar('Nitro', sel.stats.nitro)}
              ${this.statBar('Kick', sel.stats.kick)}
            </div>

            <button class="btn btn-green" id="btn-buy-char" ${this.storage.data.coins < sel.unlockCost ? 'disabled' : ''}>
              🔓 Unlock ${sel.name} (${sel.unlockCost} 🪙)
            </button>
          </div>
        </div>
      </div>
    `;

    this.attachCommonListeners();
    this.root.querySelectorAll('[data-char]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.click();
        const id = btn.getAttribute('data-char') as CharacterId;
        this.engine.setShowcaseCharacter(id, 'wave');
        if (this.storage.isCharacterUnlocked(id)) {
          this.storage.selectCharacter(id);
          this.render();
        } else {
          this.renderCharacterPreview(id);
        }
      });
    });

    this.root.querySelectorAll('[data-anim]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.click();
        this.engine.setShowcaseAnim(btn.getAttribute('data-anim') as ShowcaseAnim);
      });
    });

    this.root.querySelector('#btn-buy-char')?.addEventListener('click', () => {
      this.click();
      if (this.storage.unlockCharacter(previewId)) {
        this.storage.selectCharacter(previewId);
        this.audio.playVictory();
        this.engine.setShowcaseAnim('victory');
        this.render();
      }
    });
  }

  private statBar(label: string, val: number): string {
    return `
      <div class="stat-row">
        <span>${label}</span>
        <div class="stat-track"><div class="stat-fill" style="width:${val}%"></div></div>
        <span style="text-align:right;color:#facc15">${val}</span>
      </div>
    `;
  }

  private renderGarage(): void {
    const charId = this.storage.data.selectedCharacter;
    const def = CHAR_MAP[charId];
    const currentLiv = this.storage.data.liveries[charId] || 'default';
    const keys: UpgradeKey[] = ['speed', 'accel', 'nitro', 'kick'];

    this.root.innerHTML = `
      <div class="screen">
        ${this.renderTopBar('home')}
        <div class="side-layout" style="margin-top:8px">
          <div class="glass-panel garage-panel">
            <div class="panel-header" style="margin-bottom:0">
              <div>
                <div class="panel-title">Janta Garage</div>
                <div style="font-size:0.78rem;color:#fde68a">${def.name} • ${def.bikeName}</div>
              </div>
            </div>

            <div style="display:flex;flex-direction:column;gap:7px">
              ${keys
                .map((k) => {
                  const info = UPGRADE_INFO[k];
                  const lvl = this.storage.getUpgradeLevel(charId, k);
                  const cost = this.storage.getUpgradeCost(charId, k);
                  const maxed = lvl >= 5;
                  return `
                    <div class="upgrade-card">
                      <div>
                        <div style="font-weight:800;font-size:0.88rem">${info.icon} ${info.label} <span style="color:#facc15">Lv.${lvl}</span></div>
                        <div style="font-size:0.72rem;color:#cbd5e1">${info.desc}</div>
                        <div class="lvl-pips">
                          ${[1, 2, 3, 4, 5].map((i) => `<span class="lvl-pip ${i <= lvl ? 'on' : ''}"></span>`).join('')}
                        </div>
                      </div>
                      <button class="btn btn-sm ${maxed ? 'btn-ghost' : 'btn-green'}" data-up="${k}" ${maxed || this.storage.data.coins < cost ? 'disabled' : ''}>
                        ${maxed ? 'MAX' : `${cost} 🪙`}
                      </button>
                    </div>
                  `;
                })
                .join('')}
            </div>

            <div style="font-weight:800;font-size:0.82rem;color:#cbd5e1">Paint & Livery</div>
            <div class="livery-grid">
              ${LIVERIES.map((l) => {
                const unl = this.storage.isLiveryUnlocked(l.id);
                const act = l.id === currentLiv;
                const p1 = l.primary || def.accentColor;
                const p2 = l.secondary || def.secondaryColor;
                const p3 = l.trim || '#facc15';
                return `
                  <button class="livery-chip ${act ? 'active' : ''}" data-liv="${l.id}">
                    <span class="swatch" style="background:linear-gradient(90deg,${p1} 33%,${p2} 33%,${p2} 66%,${p3} 66%)"></span>
                    <span>${l.name}</span>
                    <span style="color:${unl ? '#10b981' : '#facc15'};font-size:0.68rem">
                      ${act ? 'EQUIPPED' : unl ? 'USE' : `${l.cost} 🪙`}
                    </span>
                  </button>
                `;
              }).join('')}
            </div>
          </div>

          <div style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:flex-end">
            <button class="btn btn-primary btn-lg interactive" id="btn-garage-race">🏁 Test Ride!</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelectorAll('[data-up]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.click();
        const k = btn.getAttribute('data-up') as UpgradeKey;
        if (this.storage.buyUpgrade(charId, k)) {
          this.audio.playCoin();
          this.engine.refreshShowcaseLivery(charId);
          this.render();
        }
      });
    });

    this.root.querySelectorAll('[data-liv]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.click();
        const liv = btn.getAttribute('data-liv')!;
        if (this.storage.unlockOrEquipLivery(charId, liv)) {
          this.audio.playCoin();
          this.engine.refreshShowcaseLivery(charId);
          this.render();
        }
      });
    });

    this.root.querySelector('#btn-garage-race')?.addEventListener('click', () => {
      this.click();
      this.launchMode(this.storage.data.settings.lastMode || 'quick');
    });
  }

  private renderModes(): void {
    const track = this.storage.data.settings.preferredTrack;
    const tod = this.storage.data.settings.preferredTime;
    const modeKeys: GameModeId[] = ['career', 'quick', 'battle', 'survival', 'kick', 'timetrial'];

    this.root.innerHTML = `
      <div class="screen">
        ${this.renderTopBar('home')}
        <div class="glass-panel center-modal">
          <div class="panel-header" style="margin-bottom:0">
            <div class="panel-title">Game Modes</div>
          </div>

          <div class="selector-row">
            <span style="font-weight:800;font-size:0.82rem;color:#fde68a">Track:</span>
            ${(['highway', 'city', 'rally'] as TrackTheme[])
              .map(
                (t) =>
                  `<button class="btn btn-sm ${t === track ? 'btn-primary' : 'btn-ghost'}" data-track="${t}">
                    ${TRACK_INFO[t].icon} ${TRACK_INFO[t].label}
                  </button>`
              )
              .join('')}
            <span style="flex:1"></span>
            <button class="btn btn-sm ${tod === 'day' ? 'btn-primary' : 'btn-ghost'}" data-tod="day">☀️ Day</button>
            <button class="btn btn-sm ${tod === 'night' ? 'btn-primary' : 'btn-ghost'}" data-tod="night">🌙 Night</button>
          </div>

          <div class="modes-grid">
            ${modeKeys
              .map((m) => {
                const info = MODE_INFO[m];
                return `
                  <button class="mode-card" data-mode="${m}">
                    <div class="mode-icon">${info.icon}</div>
                    <div style="font-weight:900;font-size:1rem;color:${info.color}">${info.label}</div>
                    <div style="font-size:0.78rem;color:#cbd5e1;line-height:1.25">${info.desc}</div>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      </div>
    `;

    this.root.querySelectorAll('[data-track]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.click();
        const t = btn.getAttribute('data-track') as TrackTheme;
        this.storage.data.settings.preferredTrack = t;
        this.storage.save();
        this.engine.applyAtmosphere(t, this.storage.data.settings.preferredTime);
        this.render();
      });
    });

    this.root.querySelectorAll('[data-tod]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.click();
        const t = btn.getAttribute('data-tod') as TimeOfDay;
        this.storage.data.settings.preferredTime = t;
        this.storage.save();
        this.engine.applyAtmosphere(this.storage.data.settings.preferredTrack, t);
        this.render();
      });
    });

    this.root.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.click();
        const m = btn.getAttribute('data-mode') as GameModeId;
        if (m === 'career') {
          this.showScreen('career');
        } else {
          this.launchMode(m);
        }
      });
    });
  }

  private renderCareer(): void {
    const totalStars = this.storage.getTotalCareerStars();
    this.root.innerHTML = `
      <div class="screen">
        ${this.renderTopBar('modes')}
        <div class="glass-panel center-modal">
          <div class="panel-header" style="margin-bottom:0">
            <div class="panel-title">Career Mode</div>
            <div class="stars">⭐ ${totalStars} / ${CAREER_STAGES.length * 3}</div>
          </div>
          <div class="career-grid">
            ${CAREER_STAGES.map((st) => {
              const prevDone = st.id === 1 || (this.storage.data.careerStars[st.id - 1] || 0) > 0;
              const stars = this.storage.data.careerStars[st.id] || 0;
              return `
                <div class="career-card" style="opacity:${prevDone ? 1 : 0.6}">
                  <div style="display:flex;justify-content:space-between;align-items:center">
                    <strong style="color:#ff9933">Stage ${st.id}</strong>
                    <span class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span>
                  </div>
                  <div style="font-weight:900;font-size:0.96rem">${st.title}</div>
                  <div style="font-size:0.74rem;color:#cbd5e1">${st.subtitle} • ${(st.distance / 1000).toFixed(1)}km</div>
                  <div style="font-size:0.74rem;color:#fde68a">
                    Reward: ${st.rewardCoins} 🪙${st.unlockCharId ? ` + ${CHAR_MAP[st.unlockCharId].name}` : ''}
                  </div>
                  <button class="btn btn-sm ${prevDone ? 'btn-primary' : 'btn-ghost'}" data-stage="${st.id}" ${prevDone ? '' : 'disabled'}>
                    ${prevDone ? '🏁 Race!' : '🔒 Locked'}
                  </button>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;

    this.root.querySelectorAll('[data-stage]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.click();
        const sid = Number(btn.getAttribute('data-stage'));
        const st = CAREER_STAGES.find((x) => x.id === sid);
        if (!st) return;
        this.storage.data.settings.lastMode = 'career';
        this.storage.save();
        this.startRaceConfig({
          mode: st.mode,
          track: st.track,
          timeOfDay: st.timeOfDay,
          distance: st.distance,
          aiCount: st.opponents,
          aiSkill: st.aiSkill,
          careerStageId: st.id,
          koTarget: st.mode === 'kick' ? 5 : undefined,
        });
      });
    });
  }

  private renderSettings(): void {
    const s = this.storage.data.settings;
    this.root.innerHTML = `
      <div class="screen">
        ${this.renderTopBar('home')}
        <div class="glass-panel center-modal" style="max-width:600px">
          <div class="panel-title">Settings</div>

          <div class="setting-row">
            <label>Graphics Quality</label>
            <div style="display:flex;gap:6px">
              ${(['low', 'medium', 'high'] as const)
                .map(
                  (q) =>
                    `<button class="btn btn-sm ${s.graphics === q ? 'btn-primary' : 'btn-ghost'}" data-gfx="${q}">
                      ${q.toUpperCase()}
                    </button>`
                )
                .join('')}
            </div>
          </div>

          <div class="setting-row">
            <label>Camera Angle</label>
            <div style="display:flex;gap:6px">
              ${(['chase', 'dynamic', 'low'] as const)
                .map(
                  (c) =>
                    `<button class="btn btn-sm ${s.camera === c ? 'btn-primary' : 'btn-ghost'}" data-cam="${c}">
                      ${c.toUpperCase()}
                    </button>`
                )
                .join('')}
            </div>
          </div>

          <div class="setting-row">
            <label>Vibration Feedback</label>
            <button class="btn btn-sm ${s.vibration ? 'btn-green' : 'btn-ghost'}" id="btn-vib">
              ${s.vibration ? 'ON' : 'OFF'}
            </button>
          </div>

          <div class="setting-row">
            <label>Touch Control Size (${Math.round(s.controlScale * 100)}%)</label>
            <input type="range" id="range-ctrl" min="0.85" max="1.2" step="0.05" value="${s.controlScale}" />
          </div>

          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-sm" id="btn-replay-tut">❓ Replay Tutorial</button>
            <button class="btn btn-sm" data-nav="sound">🔊 Sound Settings</button>
            <button class="btn btn-sm btn-danger" id="btn-reset-save">
              ${this.confirmReset ? 'Tap Again to Reset!' : '🗑️ Reset Progress'}
            </button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelectorAll('[data-gfx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.click();
        const q = btn.getAttribute('data-gfx') as typeof s.graphics;
        s.graphics = q;
        this.storage.save();
        this.engine.applyGraphicsQuality(q);
        this.render();
      });
    });

    this.root.querySelectorAll('[data-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.click();
        s.camera = btn.getAttribute('data-cam') as typeof s.camera;
        this.storage.save();
        this.render();
      });
    });

    this.root.querySelector('#btn-vib')?.addEventListener('click', () => {
      this.click();
      s.vibration = !s.vibration;
      this.storage.save();
      this.render();
    });

    this.root.querySelector('#range-ctrl')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      s.controlScale = v;
      document.documentElement.style.setProperty('--control-scale', String(v));
      this.storage.save();
    });

    this.root.querySelector('#btn-replay-tut')?.addEventListener('click', () => {
      this.click();
      this.openTutorial();
    });

    this.root.querySelector('#btn-reset-save')?.addEventListener('click', () => {
      this.click();
      if (!this.confirmReset) {
        this.confirmReset = true;
        this.render();
      } else {
        this.storage.resetAll();
        this.audio.updateSettings(this.storage.data.settings);
        this.engine.setShowcaseCharacter(this.storage.data.selectedCharacter, 'wave');
        this.showScreen('home');
      }
    });
  }

  private renderSound(): void {
    const s = this.storage.data.settings;
    const tracks: MusicTrackId[] = ['hawaon_parody', 'dhol_dj', 'heer_parody', 'rally_drop'];

    this.root.innerHTML = `
      <div class="screen">
        ${this.renderTopBar('home')}
        <div class="glass-panel center-modal" style="max-width:650px">
          <div class="panel-title">Sound & Music Settings</div>

          <div class="setting-row">
            <label>🎵 Background Music</label>
            <button class="btn btn-sm ${s.musicOn ? 'btn-green' : 'btn-ghost'}" id="btn-snd-music">
              ${s.musicOn ? 'ON' : 'OFF'}
            </button>
          </div>

          <div class="setting-row">
            <label>💥 Sound Effects (Engine, Kick, Horn)</label>
            <button class="btn btn-sm ${s.sfxOn ? 'btn-green' : 'btn-ghost'}" id="btn-snd-sfx">
              ${s.sfxOn ? 'ON' : 'OFF'}
            </button>
          </div>

          <div class="setting-row">
            <label>🗣️ Funny Fictional Voice Dialogues</label>
            <button class="btn btn-sm ${s.voiceOn ? 'btn-green' : 'btn-ghost'}" id="btn-snd-voice">
              ${s.voiceOn ? 'ON' : 'OFF'}
            </button>
          </div>

          <div class="setting-row">
            <label>📢 Voice on All Popups (Crash, Boost, Kick)</label>
            <button class="btn btn-sm ${s.popupVoiceAll ? 'btn-green' : 'btn-ghost'}" id="btn-snd-popupvoice">
              ${s.popupVoiceAll ? 'ON' : 'OFF'}
            </button>
          </div>

          <div class="setting-row">
            <label>Master Volume</label>
            <input type="range" id="vol-master" min="0" max="1" step="0.05" value="${s.masterVolume}" />
          </div>
          <div class="setting-row">
            <label>Music Volume</label>
            <input type="range" id="vol-music" min="0" max="1" step="0.05" value="${s.musicVolume}" />
          </div>
          <div class="setting-row">
            <label>SFX Volume</label>
            <input type="range" id="vol-sfx" min="0" max="1" step="0.05" value="${s.sfxVolume}" />
          </div>

          <div style="font-weight:800;font-size:0.86rem;color:#fde68a">Choose Music Track</div>
          <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">
            ${tracks
              .map((tid) => {
                const info = MUSIC_TRACK_INFO[tid];
                return `
                  <button class="mode-card" style="padding:9px;border-color:${s.musicTrack === tid ? '#00f5d4' : ''}" data-mtrack="${tid}">
                    <div style="font-weight:800;font-size:0.85rem;color:${s.musicTrack === tid ? '#00f5d4' : '#fff'}">${info.title}</div>
                    <div style="font-size:0.7rem;color:#cbd5e1">${info.subtitle}</div>
                  </button>
                `;
              })
              .join('')}
          </div>
          <div id="heer-lyric-box" style="text-align:center;font-size:0.85rem;color:#fde68a;font-weight:700;min-height:20px"></div>

          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-sm btn-primary" id="btn-test-voice">🗣️ Test Funny Voice</button>
            <button class="btn btn-sm" id="btn-test-horn">📢 Test Horn</button>
            <button class="btn btn-sm" id="btn-test-kick">🦶 Test Kick SFX</button>
          </div>
        </div>
      </div>
    `;

    if ((s.musicTrack === 'heer_parody' || s.musicTrack === 'hawaon_parody') && s.musicOn) {
      this.startHeerLyrics(s.musicTrack === 'hawaon_parody' ? HAWAON_LYRIC_LINES : HEER_LYRIC_LINES);
    }

    const syncAudio = () => {
      this.storage.save();
      this.audio.updateSettings(s);
    };

    this.root.querySelector('#btn-snd-music')?.addEventListener('click', () => {
      this.click();
      s.musicOn = !s.musicOn;
      syncAudio();
      if (s.musicOn) this.audio.startMusic();
      this.render();
    });
    this.root.querySelector('#btn-snd-sfx')?.addEventListener('click', () => {
      this.click();
      s.sfxOn = !s.sfxOn;
      syncAudio();
      this.render();
    });
    this.root.querySelector('#btn-snd-voice')?.addEventListener('click', () => {
      this.click();
      s.voiceOn = !s.voiceOn;
      syncAudio();
      this.render();
    });
    this.root.querySelector('#btn-snd-popupvoice')?.addEventListener('click', () => {
      this.click();
      s.popupVoiceAll = !s.popupVoiceAll;
      syncAudio();
      this.render();
    });

    this.root.querySelector('#vol-master')?.addEventListener('input', (e) => {
      s.masterVolume = Number((e.target as HTMLInputElement).value);
      syncAudio();
    });
    this.root.querySelector('#vol-music')?.addEventListener('input', (e) => {
      s.musicVolume = Number((e.target as HTMLInputElement).value);
      syncAudio();
    });
    this.root.querySelector('#vol-sfx')?.addEventListener('input', (e) => {
      s.sfxVolume = Number((e.target as HTMLInputElement).value);
      syncAudio();
    });

    this.root.querySelectorAll('[data-mtrack]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.click();
        s.musicTrack = btn.getAttribute('data-mtrack') as MusicTrackId;
        s.musicOn = true;
        syncAudio();
        this.audio.startMusic();
        this.render();
      });
    });

    this.root.querySelector('#btn-test-voice')?.addEventListener('click', () => {
      this.audio.unlock();
      const cid = this.storage.data.selectedCharacter;
      const line =
        CHAR_MAP[cid].quotes.kick[
          Math.floor(Math.random() * CHAR_MAP[cid].quotes.kick.length)
        ];
      this.audio.speakCharacterLine(cid, line, true);
      this.showDialogue({
        characterId: cid,
        speakerName: CHAR_MAP[cid].name,
        accentColor: CHAR_MAP[cid].accentColor,
        avatarEmoji: CHAR_MAP[cid].avatarEmoji,
        text: line,
        mood: 'kick',
      });
    });
    this.root.querySelector('#btn-test-horn')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playHorn();
    });
    this.root.querySelector('#btn-test-kick')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playKickHit();
    });
  }

  private startHeerLyrics(lines: string[] = HEER_LYRIC_LINES): void {
    this.stopHeerLyrics();
    this.heerLyricIdx = 0;
    const box = document.getElementById('heer-lyric-box');
    if (box) box.textContent = lines[0];
    this.heerLyricTimer = window.setInterval(() => {
      this.heerLyricIdx = (this.heerLyricIdx + 1) % lines.length;
      const el = document.getElementById('heer-lyric-box');
      if (el) el.textContent = lines[this.heerLyricIdx];
    }, 3200);
  }

  private stopHeerLyrics(): void {
    if (this.heerLyricTimer !== null) {
      window.clearInterval(this.heerLyricTimer);
      this.heerLyricTimer = null;
    }
  }

  private renderRewards(): void {
    const canClaim = this.storage.canClaimDaily();
    const nextIdx = this.storage.data.dailyStreak % DAILY_REWARDS.length;

    this.root.innerHTML = `
      <div class="screen">
        ${this.renderTopBar('home')}
        <div class="glass-panel center-modal" style="max-width:680px">
          <div class="panel-header" style="margin-bottom:0">
            <div class="panel-title">Daily Rewards</div>
            <div style="font-weight:800;color:#fde68a">Streak: ${this.storage.data.dailyStreak} day(s)</div>
          </div>
          <div class="daily-grid">
            ${DAILY_REWARDS.map((r, i) => {
              const claimed = i < nextIdx && this.storage.data.dailyStreak > 0;
              const isNext = i === nextIdx && canClaim;
              return `
                <div class="daily-card ${claimed ? 'claimed' : ''} ${isNext ? 'next' : ''}">
                  <div style="font-size:0.78rem;font-weight:800;color:#cbd5e1">${r.label}</div>
                  <div style="font-size:1.4rem">🪙</div>
                  <div style="font-weight:900;color:#facc15">+${r.coins}</div>
                  <div style="font-size:0.68rem;color:${claimed ? '#10b981' : isNext ? '#00f5d4' : '#94a3b8'}">
                    ${claimed ? 'CLAIMED' : isNext ? 'READY!' : 'LOCKED'}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          <button class="btn btn-primary btn-lg" id="btn-claim-daily" ${canClaim ? '' : 'disabled'}>
            ${canClaim ? `🎁 Claim +${DAILY_REWARDS[nextIdx].coins} Coins!` : '✅ Come back tomorrow!'}
          </button>
        </div>
      </div>
    `;

    this.root.querySelector('#btn-claim-daily')?.addEventListener('click', () => {
      this.click();
      const got = this.storage.claimDaily();
      if (got > 0) {
        this.audio.playVictory();
        this.render();
      }
    });
  }

  private renderAchievements(): void {
    this.root.innerHTML = `
      <div class="screen">
        ${this.renderTopBar('home')}
        <div class="glass-panel center-modal">
          <div class="panel-title">Achievements</div>
          <div class="ach-list">
            ${ACHIEVEMENTS.map((a) => {
              const prog = this.storage.getAchievementProgress(a.statKey);
              const done = prog >= a.target;
              const claimed = this.storage.data.claimedAchievements.includes(a.id);
              return `
                <div class="ach-card">
                  <div>
                    <div style="font-weight:800;font-size:0.9rem">${a.icon} ${a.title}</div>
                    <div style="font-size:0.74rem;color:#cbd5e1">${a.desc}</div>
                    <div style="font-size:0.72rem;color:#facc15;font-weight:700;margin-top:2px">
                      ${Math.min(prog, a.target)} / ${a.target} • Reward: ${a.reward} 🪙
                    </div>
                  </div>
                  <button class="btn btn-sm ${claimed ? 'btn-ghost' : done ? 'btn-green' : 'btn-ghost'}" data-ach="${a.id}" ${done && !claimed ? '' : 'disabled'}>
                    ${claimed ? 'DONE' : done ? 'CLAIM' : 'IN PROG'}
                  </button>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;

    this.root.querySelectorAll('[data-ach]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.click();
        const id = btn.getAttribute('data-ach')!;
        const got = this.storage.claimAchievement(id);
        if (got > 0) {
          this.audio.playCoin();
          this.render();
        }
      });
    });
  }

  private renderTutorial(): void {
    const steps = [
      {
        icon: '👈👉',
        title: 'Steer & Dodge Traffic',
        body: 'Use LEFT / RIGHT touch buttons (or A/D, Arrow keys) to weave past cars, autos, “Horn OK Please” trucks & buses!',
      },
      {
        icon: '🦶💥',
        title: 'Funny Kick Attack!',
        body: 'When a rival pulls alongside, smash the pulsing KICK button (or Space / K) to send them flying in a ragdoll spin & steal +Nitro +Coins!',
      },
      {
        icon: '🔥🚀',
        title: 'Nitro & Near Misses',
        body: 'Hold NITRO (or Shift) for insane speed blur & flame jets. Brush close past traffic for Near-Miss combo coins!',
      },
      {
        icon: '🎵🏆',
        title: 'Music & Career Unlocks',
        body: 'Switch between Dhol DJ Beat, Rally Drop, and the parody track “Tu Meri Heer Hai” in Sound Settings. Win races to upgrade bikes & unlock all 6 characters!',
      },
    ];
    const st = steps[this.tutorialStep];

    this.root.innerHTML = `
      <div class="screen overlay-dim">
        <div class="glass-panel" style="max-width:460px;width:92vw;text-align:center;align-items:center">
          <div style="font-size:3rem">${st.icon}</div>
          <div class="panel-title">${st.title}</div>
          <p style="color:#e2e8f0;font-size:0.94rem;line-height:1.45">${st.body}</p>
          <div style="font-size:0.78rem;color:#94a3b8">Step ${this.tutorialStep + 1} / ${steps.length}</div>
          <div style="display:flex;gap:10px;width:100%;margin-top:4px">
            <button class="btn btn-ghost" style="flex:1" id="btn-tut-skip">Skip</button>
            <button class="btn btn-primary" style="flex:1" id="btn-tut-next">
              ${this.tutorialStep === steps.length - 1 ? 'Let’s Race! 🏁' : 'Next →'}
            </button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#btn-tut-skip')?.addEventListener('click', () => {
      this.click();
      this.storage.data.tutorialDone = true;
      this.storage.save();
      this.showScreen('home');
    });
    this.root.querySelector('#btn-tut-next')?.addEventListener('click', () => {
      this.click();
      if (this.tutorialStep < steps.length - 1) {
        this.tutorialStep++;
        this.renderTutorial();
      } else {
        this.storage.data.tutorialDone = true;
        this.storage.save();
        this.showScreen('home');
      }
    });
  }

  private renderRaceHud(): void {
    this.root.innerHTML = `
      <div class="screen hud-screen">
        <div class="hud-top">
          <div class="hud-cluster">
            <div class="hud-pill pos-pill">
              <span class="lbl">POS</span>
              <span class="val" id="hud-pos">1/6</span>
            </div>
            <div class="hud-pill">
              <span class="lbl">DIST</span>
              <span class="val" id="hud-dist">0m</span>
            </div>
            <div class="hud-pill">
              <span class="lbl" id="hud-extra-lbl">KOs</span>
              <span class="val" id="hud-extra-val" style="color:#ff9933">0</span>
            </div>
          </div>

          <div class="race-progress-bar">
            <div class="race-progress-fill" id="hud-prog-fill"></div>
            <div id="hud-prog-dots"></div>
          </div>

          <div class="hud-cluster">
            <button class="icon-chip" id="hud-horn">📢</button>
            <button class="icon-chip" id="hud-music">${this.storage.data.settings.musicOn ? '🎵' : '🔇'}</button>
            <button class="icon-chip" id="hud-pause">⏸️</button>
          </div>
        </div>
        <div id="heer-lyric-box" style="position:fixed;top:60px;left:50%;transform:translateX(-50%);font-size:0.78rem;font-weight:800;color:#fde68a;text-shadow:0 2px 6px rgba(0,0,0,0.85);pointer-events:none;white-space:nowrap;z-index:20"></div>

        <div class="hud-bottom">
          <div class="touch-group touch-left">
            <button class="pad-btn" id="pad-left"><span class="glyph">◀</span>LEFT</button>
            <button class="pad-btn" id="pad-right"><span class="glyph">▶</span>RIGHT</button>
          </div>

          <div class="hud-center-gauges">
            <div class="speedo-box">
              <div class="speedo-num" id="hud-speed">0</div>
              <div class="speedo-unit">KM/H</div>
            </div>
            <div class="nitro-meter"><div class="nitro-fill" id="hud-nitro-fill"></div></div>
          </div>

          <div class="touch-group touch-right">
            <div class="right-pad-col">
              <button class="pad-btn pad-kick" id="pad-kick">
                <div class="kick-cd-fill" id="hud-kick-cd"></div>
                <span class="glyph">🦶</span>
                <span>KICK</span>
              </button>
              <div class="right-pad-row">
                <button class="pad-btn pad-brake" id="pad-brake"><span class="glyph">🛑</span>BRAKE</button>
                <button class="pad-btn pad-nitro" id="pad-nitro"><span class="glyph">🔥</span>NITRO</button>
                <button class="pad-btn pad-accel" id="pad-accel"><span class="glyph">⚡</span>GAS</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="countdown-big" id="hud-countdown"></div>
      <div class="dialogue-toast" id="dialogue-toast"></div>
      <div class="action-popup" id="action-popup"></div>
      <div id="pause-overlay"></div>
    `;

    this.hudRefs = {
      pos: document.getElementById('hud-pos') || undefined,
      speed: document.getElementById('hud-speed') || undefined,
      dist: document.getElementById('hud-dist') || undefined,
      nitroFill: document.getElementById('hud-nitro-fill') || undefined,
      kickCd: document.getElementById('hud-kick-cd') || undefined,
      kickBtn: document.getElementById('pad-kick') || undefined,
      countdown: document.getElementById('hud-countdown') || undefined,
      progFill: document.getElementById('hud-prog-fill') || undefined,
      progDots: document.getElementById('hud-prog-dots') || undefined,
      musicBtn: document.getElementById('hud-music') || undefined,
      extraLabel: document.getElementById('hud-extra-lbl') || undefined,
      extraVal: document.getElementById('hud-extra-val') || undefined,
    };
    this.dialogueEl = document.getElementById('dialogue-toast');
    this.popupEl = document.getElementById('action-popup');

    const ms = this.storage.data.settings;
    if (ms.musicOn && (ms.musicTrack === 'hawaon_parody' || ms.musicTrack === 'heer_parody')) {
      this.startHeerLyrics(ms.musicTrack === 'hawaon_parody' ? HAWAON_LYRIC_LINES : HEER_LYRIC_LINES);
    }

    // Multi-touch pointer bindings!
    const bindHold = (id: string, onDown: () => void, onUp: () => void) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        el.setPointerCapture?.(e.pointerId);
        el.classList.add('active');
        this.audio.unlock();
        onDown();
      });
      const release = () => {
        el.classList.remove('active');
        onUp();
      };
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
      el.addEventListener('pointerleave', release);
    };

    bindHold(
      'pad-left',
      () => this.engine.setInput('left', true),
      () => this.engine.setInput('left', false)
    );
    bindHold(
      'pad-right',
      () => this.engine.setInput('right', true),
      () => this.engine.setInput('right', false)
    );
    bindHold(
      'pad-brake',
      () => this.engine.setInput('brake', true),
      () => this.engine.setInput('brake', false)
    );
    bindHold(
      'pad-nitro',
      () => this.engine.setInput('nitro', true),
      () => this.engine.setInput('nitro', false)
    );
    bindHold(
      'pad-accel',
      () => this.engine.setManualAccel(true),
      () => this.engine.setManualAccel(false)
    );

    document.getElementById('pad-kick')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.audio.unlock();
      this.engine.triggerKick();
    });

    document.getElementById('hud-horn')?.addEventListener('click', () => {
      this.engine.triggerHorn();
    });

    document.getElementById('hud-music')?.addEventListener('click', () => {
      const on = this.engine.toggleMusicQuick();
      if (this.hudRefs.musicBtn) this.hudRefs.musicBtn.textContent = on ? '🎵' : '🔇';
      const ms = this.storage.data.settings;
      if (on && (ms.musicTrack === 'hawaon_parody' || ms.musicTrack === 'heer_parody')) {
        this.startHeerLyrics(ms.musicTrack === 'hawaon_parody' ? HAWAON_LYRIC_LINES : HEER_LYRIC_LINES);
      } else {
        this.stopHeerLyrics();
        const box = document.getElementById('heer-lyric-box');
        if (box) box.textContent = '';
      }
    });

    document.getElementById('hud-pause')?.addEventListener('click', () => {
      this.click();
      this.togglePause();
    });
  }

  private togglePause(): void {
    if (this.screen !== 'race') return;
    this.pauseOpen = !this.pauseOpen;
    const container = document.getElementById('pause-overlay');
    if (!container) return;

    if (this.pauseOpen) {
      this.engine.pauseRace();
      const s = this.storage.data.settings;
      container.innerHTML = `
        <div class="screen overlay-dim">
          <div class="glass-panel" style="width:min(360px,90vw);text-align:center;gap:10px">
            <div class="panel-title">Paused</div>
            <button class="btn btn-primary btn-lg" id="btn-resume">▶️ Resume</button>
            <button class="btn" id="btn-restart">🔄 Restart Race</button>
            <div style="display:flex;gap:8px">
              <button class="btn btn-sm" style="flex:1" id="btn-p-music">Music: ${s.musicOn ? 'ON' : 'OFF'}</button>
              <button class="btn btn-sm" style="flex:1" id="btn-p-sfx">SFX: ${s.sfxOn ? 'ON' : 'OFF'}</button>
            </div>
            <button class="btn btn-danger" id="btn-exit-home">🏠 Exit Home</button>
          </div>
        </div>
      `;
      container.querySelector('#btn-resume')?.addEventListener('click', () => {
        this.click();
        this.togglePause();
      });
      container.querySelector('#btn-restart')?.addEventListener('click', () => {
        this.click();
        this.pauseOpen = false;
        container.innerHTML = '';
        this.engine.restartRace();
      });
      container.querySelector('#btn-p-music')?.addEventListener('click', (e) => {
        this.click();
        const on = this.engine.toggleMusicQuick();
        (e.target as HTMLElement).textContent = `Music: ${on ? 'ON' : 'OFF'}`;
        if (this.hudRefs.musicBtn) this.hudRefs.musicBtn.textContent = on ? '🎵' : '🔇';
      });
      container.querySelector('#btn-p-sfx')?.addEventListener('click', (e) => {
        this.click();
        s.sfxOn = !s.sfxOn;
        this.storage.save();
        this.audio.updateSettings(s);
        (e.target as HTMLElement).textContent = `SFX: ${s.sfxOn ? 'ON' : 'OFF'}`;
      });
      container.querySelector('#btn-exit-home')?.addEventListener('click', () => {
        this.click();
        this.pauseOpen = false;
        container.innerHTML = '';
        this.showScreen('home');
      });
    } else {
      container.innerHTML = '';
      this.engine.resumeRace();
    }
  }

  public updateHud(h: HudSnapshot): void {
    if (this.screen !== 'race') return;

    if (this.hudRefs.pos) this.hudRefs.pos.textContent = `${h.position}/${h.totalRacers}`;
    if (this.hudRefs.speed) this.hudRefs.speed.textContent = `${h.speedKmh}`;
    if (this.hudRefs.dist) {
      this.hudRefs.dist.textContent =
        h.mode === 'survival' ? `${h.distance}m` : `${Math.min(h.distance, h.targetDistance)}/${h.targetDistance}m`;
    }
    if (this.hudRefs.extraLabel && this.hudRefs.extraVal) {
      if (h.mode === 'survival') {
        this.hudRefs.extraLabel.textContent = 'SHIELDS';
        this.hudRefs.extraVal.textContent = '❤️'.repeat(Math.max(0, h.hearts));
      } else if (h.mode === 'timetrial') {
        this.hudRefs.extraLabel.textContent = 'TIME';
        this.hudRefs.extraVal.textContent = `${h.timeRemaining.toFixed(1)}s`;
      } else if (h.mode === 'kick') {
        this.hudRefs.extraLabel.textContent = 'KOs';
        this.hudRefs.extraVal.textContent = `${h.kos}/${h.koTarget}`;
      } else {
        this.hudRefs.extraLabel.textContent = 'KOs';
        this.hudRefs.extraVal.textContent = `${h.kos}`;
      }
    }

    if (this.hudRefs.nitroFill) {
      this.hudRefs.nitroFill.style.width = `${h.nitro}%`;
    }
    if (this.hudRefs.kickCd) {
      this.hudRefs.kickCd.style.height = `${Math.round(h.kickCooldown * 100)}%`;
    }
    if (this.hudRefs.kickBtn) {
      this.hudRefs.kickBtn.classList.toggle('target-near', h.kickAvailableTarget && h.kickCooldown === 0);
    }

    if (this.hudRefs.countdown) {
      if (h.phase === 'countdown') {
        this.hudRefs.countdown.textContent = h.countdownValue > 0 ? String(h.countdownValue) : 'GO!';
        this.hudRefs.countdown.style.display = 'block';
      } else {
        this.hudRefs.countdown.style.display = 'none';
      }
    }

    if (this.hudRefs.progFill && this.hudRefs.progDots) {
      const pPct = Math.min(100, (h.distance / Math.max(1, h.targetDistance)) * 100);
      this.hudRefs.progFill.style.width = `${pPct}%`;
      this.hudRefs.progDots.innerHTML = h.racerProgress
        .map(
          (r) =>
            `<span class="racer-dot ${r.isPlayer ? 'me' : ''}" style="left:${Math.round(r.progress * 100)}%;background:${r.color}"></span>`
        )
        .join('');
    }
  }

  public showDialogue(evt: DialogueEvent): void {
    if (!this.dialogueEl) return;
    this.dialogueEl.style.borderColor = evt.accentColor;
    this.dialogueEl.innerHTML = `
      <span style="font-size:1.3rem">${evt.avatarEmoji}</span>
      <div>
        <div class="dialogue-speaker" style="color:${evt.accentColor}">${evt.speakerName}</div>
        <div class="dialogue-text">“${evt.text}”</div>
      </div>
    `;
    this.dialogueEl.classList.add('show');
    if (this.dialogueTimer) window.clearTimeout(this.dialogueTimer);
    this.dialogueTimer = window.setTimeout(() => {
      this.dialogueEl?.classList.remove('show');
    }, 2600);
  }

  public showPopup(evt: PopupEvent): void {
    if (!this.popupEl) return;
    this.popupEl.innerHTML = `
      <div class="action-popup-main" style="color:${evt.color}">${evt.text}</div>
      ${evt.subtext ? `<div class="action-popup-sub">${evt.subtext}</div>` : ''}
    `;
    this.popupEl.classList.add('show');
    // Speak every event popup (crash, near miss, boost, kick, checkpoint, etc.)
    this.audio.speakPopupText(evt.text, evt.subtext);
    if (this.popupTimer) window.clearTimeout(this.popupTimer);
    this.popupTimer = window.setTimeout(() => {
      this.popupEl?.classList.remove('show');
    }, 950);
  }

  public showMotionBlur(amount: number): void {
    this.blurEl.style.opacity = String(amount);
  }

  public showScreenFlash(color: string): void {
    this.flashEl.style.background = color;
    this.flashEl.style.opacity = '1';
    setTimeout(() => {
      this.flashEl.style.opacity = '0';
    }, 150);
  }

  public onRaceFinish(result: RaceResult): void {
    this.lastResult = result;
    this.screen = 'results';
    this.render();
  }

  private renderResults(): void {
    const r = this.lastResult;
    if (!r) return;
    const claimableAch = this.storage.countClaimableAchievements();

    this.root.innerHTML = `
      <div class="screen" style="justify-content:center;align-items:center">
        <div class="glass-panel" style="width:min(520px,94vw);gap:8px;max-height:90vh">
          <div style="text-align:center">
            <div style="font-size:0.84rem;font-weight:800;color:${r.won ? '#10b981' : '#f87171'};letter-spacing:0.12em;text-transform:uppercase">
              ${r.won ? 'WAHH! KYA JEET HAI!' : 'CHAI BREAK & REMATCH!'}
            </div>
            <div class="panel-title">
              ${r.won ? '🏆' : '😅'} Rank #${r.position} / ${r.totalRacers}
            </div>
            <div class="stars" style="font-size:1.3rem">
              ${'★'.repeat(r.stars)}${'☆'.repeat(3 - r.stars)}
            </div>
            ${r.newRecord ? `<div style="color:#00f5d4;font-weight:900;font-size:0.8rem">NEW RECORD!</div>` : ''}
          </div>

          ${
            r.unlockedChar
              ? `<div style="background:rgba(16,185,129,0.22);border:1px solid #10b981;border-radius:12px;padding:7px;text-align:center;font-weight:900;color:#6ee7b7">
                  🎉 Unlocked New Racer: ${CHAR_MAP[r.unlockedChar].name}!
                </div>`
              : ''
          }

          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;text-align:center;background:rgba(255,255,255,0.06);border-radius:12px;padding:8px">
            <div><div style="font-size:0.68rem;color:#cbd5e1">COINS</div><div style="font-weight:900;color:#facc15">+${r.totalCoins} 🪙</div></div>
            <div><div style="font-size:0.68rem;color:#cbd5e1">KOs</div><div style="font-weight:900;color:#ff9933">${r.kos}</div></div>
            <div><div style="font-size:0.68rem;color:#cbd5e1">NEAR MISS</div><div style="font-weight:900;color:#38bdf8">${r.nearMisses}</div></div>
          </div>

          <div class="standings-table">
            ${r.standings
              .slice(0, 6)
              .map(
                (s) => `
                  <div class="standing-row ${s.isPlayer ? 'me' : ''}">
                    <span>#${s.position}</span>
                    <span>${s.emoji} ${s.name}</span>
                    <span style="color:#ff9933">${s.kos} KOs</span>
                    <span style="text-align:right;color:#cbd5e1">${s.distance}m</span>
                  </div>
                `
              )
              .join('')}
          </div>

          ${
            claimableAch > 0
              ? `<button class="btn btn-green btn-sm" data-nav="achievements">🏅 Claim ${claimableAch} New Achievement${claimableAch > 1 ? 's' : ''}!</button>`
              : ''
          }

          <div style="display:flex;gap:8px;margin-top:4px">
            <button class="btn btn-ghost" style="flex:1" data-nav="home">🏠 Home</button>
            <button class="btn btn-primary" style="flex:1" id="btn-retry-race">🔄 Race Again</button>
            ${
              r.careerStageId && r.won && r.careerStageId < CAREER_STAGES.length
                ? `<button class="btn btn-green" style="flex:1" id="btn-next-stage">Next →</button>`
                : ''
            }
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#btn-retry-race')?.addEventListener('click', () => {
      this.click();
      this.screen = 'race';
      this.render();
      this.engine.restartRace();
    });

    this.root.querySelector('#btn-next-stage')?.addEventListener('click', () => {
      this.click();
      const next = CAREER_STAGES.find((x) => x.id === (r.careerStageId ?? 0) + 1);
      if (!next) return;
      this.startRaceConfig({
        mode: next.mode,
        track: next.track,
        timeOfDay: next.timeOfDay,
        distance: next.distance,
        aiCount: next.opponents,
        aiSkill: next.aiSkill,
        careerStageId: next.id,
        koTarget: next.mode === 'kick' ? 5 : undefined,
      });
    });
  }

  private launchMode(mode: GameModeId): void {
    this.storage.data.settings.lastMode = mode;
    this.storage.save();
    const track = this.storage.data.settings.preferredTrack;
    const tod = this.storage.data.settings.preferredTime;

    if (mode === 'career') {
      this.showScreen('career');
      return;
    }

    this.startRaceConfig({
      mode,
      track,
      timeOfDay: tod,
      distance:
        mode === 'survival'
          ? 99999
          : mode === 'timetrial'
            ? 2400
            : mode === 'kick'
              ? 2800
              : 2500,
      aiCount: mode === 'survival' || mode === 'timetrial' ? 0 : 5,
      aiSkill: mode === 'battle' ? 0.92 : mode === 'kick' ? 0.88 : 0.82,
      koTarget: mode === 'kick' ? 5 : undefined,
      timeLimit: mode === 'timetrial' ? 46 : undefined,
    });
  }

  private startRaceConfig(cfg: Parameters<GameEngine['startRace']>[0]): void {
    this.screen = 'race';
    this.render();
    this.engine.startRace(cfg);
  }

  private bindKeyboard(): void {
    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      if (this.screen !== 'race') return;
      const k = e.key.toLowerCase();
      if (k === 'arrowleft' || k === 'a') this.engine.setInput('left', down);
      else if (k === 'arrowright' || k === 'd') this.engine.setInput('right', down);
      else if (k === 'arrowup' || k === 'w') this.engine.setManualAccel(down);
      else if (k === 'arrowdown' || k === 's') this.engine.setInput('brake', down);
      else if (k === 'shift' || k === 'n') this.engine.setInput('nitro', down);
      else if ((k === ' ' || k === 'k') && down) {
        e.preventDefault();
        this.engine.triggerKick();
      } else if (k === 'h' && down) {
        this.engine.triggerHorn();
      } else if ((k === 'p' || k === 'escape') && down) {
        this.togglePause();
      }
    };
    window.addEventListener('keydown', onKey(true));
    window.addEventListener('keyup', onKey(false));
  }
}
