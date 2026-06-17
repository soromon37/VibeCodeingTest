/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// Upgrades that the player can choose from
export interface Upgrade {
  id: string;
  name: string;
  description: string;
  icon: string;
  level: number;
  maxLevel: number;
  cost: number;
  baseCost: number;
  effect: (player: PlayerState) => void;
}

export type ControlType = 'MOUSE' | 'KEYBOARD' | 'TOUCH';

export type GamePhase = 'TITLE' | 'PLAYING' | 'UPGRADE' | 'GAMEOVER' | 'HOW_TO_PLAY';

export interface PlayerState {
  x: number;
  y: number;
  radius: number;
  speed: number;
  hp: number;
  maxHp: number;
  shield: number; // Auto-regenerating temporary shield
  maxShield: number;
  shieldRechargeTimer: number;
  score: number;
  scrap: number; // Spendable resource
  totalScrapCollected: number;
  level: number;
  xp: number;
  xpNeeded: number;
  
  // Shooting Upgrades
  fireRateLevel: number;
  bulletCountLevel: number; // 1, 2, 3 (Spread)
  homingLevel: number; // Automatic targeting
  damageLevel: number;
  lifeBulletLevel: number; // ライフ弾強化レベル
  
  // Utility Upgrades
  magnetLevel: number; // Attract scrap
  slowmoLevel: number; // Slow duration / reload
  slowmoMax: number;
  slowmoCharge: number;
  timeSlowed: boolean;
  
  invulnerabilityFrames: number;
  lastShotTime: number;
  lastMissTime: number; // Near miss effect
  gutsUsed: boolean; // 食いしばり使用フラグ
  resurrectionCooldown: number; // 復活の100秒クールダウン用
}

export type BulletType = 'PLAYER' | 'ENEMY' | 'HOMING_PLAYER' | 'BOSS_BEAM' | 'BOUNCY_ENEMY';

export interface Bullet {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  type: BulletType;
  color: string;
  damage: number;
  angle?: number; // for lasers/beams
  length?: number; // for lasers
  bounces?: number; // bouncy walls
  isLifeBullet?: boolean;
}

export type EnemyType = 'SCOUT' | 'FIGHTER' | 'BOMBER' | 'SPIRALER' | 'BOSS';

export interface Enemy {
  id: string;
  x: number;
  y: number;
  targetX?: number; // movement destinations
  targetY?: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  hp: number;
  maxHp: number;
  type: EnemyType;
  shootTimer: number;
  shootInterval: number;
  patternIndex: number;
  color: string;
  subType?: string;
  scoreValue: number;
  isBoss: boolean;
  bossPhase?: number;
  isRaged?: boolean;
  isSplitCore?: boolean;
  splitLevel?: number;
  spawnTime?: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
}

export interface Scrap {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  type: 'SCRAP' | 'HEAL' | 'SHIELD_REGEN';
  radius: number;
  lastDistToPlayer?: number;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  progress: number;
  target: number;
}

export interface HighScore {
  score: number;
  wave: number;
  date: string;
}
