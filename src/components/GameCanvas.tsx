/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useEffect, useState, useImperativeHandle, forwardRef } from 'react';
import { PlayerState, Bullet, Enemy, Particle, Scrap, ControlType, EnemyType } from '../types';
import sfx from '../audio';
import { Zap, Shield, Sparkles, Activity } from 'lucide-react';

// Help helper functions for infinite procedural styling and scaling difficulty
const getFactionSetup = (wave: number) => {
  // Rotate factions/styles every 3 waves
  const factionIndex = Math.floor((wave - 1) / 3);
  
  const factionPrefixes = ["サイバー", "ヴォイド", "ヴェノム", "アストラル", "ソーラー", "プリズム", "グラビティ", "クォーク", "プラズマ", "カオス", "ニュートラ", "ノヴァ"];
  const factionSuffixes = ["インベーダー", "レギオン", "ネビュラ", "スウォーム", "ジェネシス", "フォース", "シンジケート", "コロニー", "オーダー", "クラン"];
  const prefix = factionPrefixes[factionIndex % factionPrefixes.length];
  const suffix = factionSuffixes[Math.floor(factionIndex / 2) % factionSuffixes.length];
  const factionName = `${prefix}・${suffix}`;

  // Infinite color shifting hue space
  const baseHue = (factionIndex * 85) % 360;
  
  const scoutColor = `hsl(${baseHue}, 95%, 60%)`;
  const fighterColor = `hsl(${(baseHue + 40) % 360}, 95%, 55%)`;
  const spiralerColor = `hsl(${(baseHue + 120) % 360}, 95%, 50%)`;
  const bomberColor = `hsl(${(baseHue + 220) % 360}, 95%, 45%)`;
  
  const bulletColors = {
    scout: `hsl(${(baseHue + 180) % 360}, 100%, 60%)`, // high-contrast complementary bullet colors
    fighter: `hsl(${(baseHue + 210) % 360}, 100%, 60%)`,
    spiraler: `hsl(${(baseHue + 300) % 360}, 100%, 65%)`,
    bomber: `hsl(${(baseHue + 90) % 360}, 100%, 55%)`
  };

  return {
    factionName,
    scoutColor,
    fighterColor,
    spiralerColor,
    bomberColor,
    bulletColors,
    baseHue
  };
};

const getBossSetup = (wave: number) => {
  // The current wave dictates the boss generation
  const bossNames = [
    "終端核 オペレーター", 
    "超重力戦艦 ジェネシス", 
    "量子特異点 シュレディンガー", 
    "絶対零度 ブリザード", 
    "次元崩壊 ディレイザー", 
    "無限蛇 ウロボロス", 
    "銀河消滅 アポカリプス",
    "世界の闇"
  ];
  
  const selectedName = wave === 8 ? "世界の闇" : bossNames[(wave - 1) % bossNames.length];
  const fullName = wave === 8 ? "世界の闇（ラスボス）" : `第 ${wave} 世代進化ボス『${selectedName} Mk-${1 + Math.floor((wave - 1) / bossNames.length)}』`;
  
  const hue = wave === 8 ? 330 : (wave * 115) % 360;
  const color = wave === 8 ? '#0a0a0d' : `hsl(${hue}, 100%, 50%)`;
  const targetBeamColor = wave === 8 ? 'rgba(244, 63, 94, 0.45)' : `hsla(${hue}, 100%, 65%, 0.35)`;
  const deathBeamColor = wave === 8 ? '#f43f5e' : `hsl(${(hue + 180) % 360}, 100%, 55%)`;
  
  return {
    fullName,
    color,
    targetBeamColor,
    deathBeamColor,
    tier: wave
  };
};

interface GameCanvasProps {
  controlType: ControlType;
  difficulty: 'EASY' | 'NORMAL' | 'HARD';
  player: PlayerState;
  onUpdatePlayer: (updater: (prev: PlayerState) => PlayerState) => void;
  onLevelUp: () => void;
  onGameOver: (stats: { score: number; wave: number; scraps: number; nearMisses: number; bossesKilled: number }) => void;
  wave: number;
  setWave: React.Dispatch<React.SetStateAction<number>>;
  activePhase: string;
}

export interface GameCanvasHandle {
  resetGame: () => void;
}

export const GameCanvas = forwardRef<GameCanvasHandle, GameCanvasProps>(({
  controlType,
  difficulty,
  player,
  onUpdatePlayer,
  onLevelUp,
  onGameOver,
  wave,
  setWave,
  activePhase,
}, ref) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // References for mutable game entities, processed deep in requestAnimationFrame (RAF) to avoid React re-render lag
  const playerRef = useRef<PlayerState>({ ...player });
  const keysRef = useRef<{ [key: string]: boolean }>({});
  const mouseRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const bulletsRef = useRef<Bullet[]>([]);
  const enemiesRef = useRef<Enemy[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const scrapsRef = useRef<Scrap[]>([]);
  
  // Game state references
  const gameStateRef = useRef({
    wave,
    difficulty,
    isActive: false,
    stageTimer: 60000, // 60 seconds (1 minute) per wave
    spawnTimer: 0,
    bossKilledCount: 0,
    nearMissCount: 0,
    controlType,
    screenShake: 0,
    bossWarning: false,
    bossWarningTimer: 0,
    slowmoActive: false,
    lastTime: 0,
    bossSpawned: false, // Whether boss has spawned in current wave
    twinRageTextTimer: 0,
    gutsTextTimer: 0,
    resurrectTextTimer: 0,
    spawnCount: 0, // 敵出現のカウンタ
  });

  const [slowmoPercent, setSlowmoPercent] = useState(0);
  const [stageProgress, setStageProgress] = useState(1);
  const [bossHpPercent, setBossHpPercent] = useState<number | null>(null);
  const [bossActiveName, setBossActiveName] = useState<string>('');
  const [darknessShieldTime, setDarknessShieldTime] = useState<number | null>(null);
  const darknessShieldTimeRef = useRef<number | null>(null);

  // Keep playerRef synchronized when levels change
  useEffect(() => {
    playerRef.current = { ...player };
  }, [player]);

  // Synchronize phase and properties
  useEffect(() => {
    gameStateRef.current.controlType = controlType;
    gameStateRef.current.difficulty = difficulty;
    gameStateRef.current.isActive = activePhase === 'PLAYING';
    gameStateRef.current.wave = wave;
    if (activePhase === 'PLAYING') {
      gameStateRef.current.lastTime = performance.now();
    }
  }, [controlType, difficulty, activePhase, wave]);

  // Exposure of gameplay controls
  useImperativeHandle(ref, () => ({
    resetGame() {
      bulletsRef.current = [];
      enemiesRef.current = [];
      particlesRef.current = [];
      scrapsRef.current = [];
      gameStateRef.current.wave = 1;
      gameStateRef.current.stageTimer = 60000;
      gameStateRef.current.spawnTimer = 0;
      gameStateRef.current.bossKilledCount = 0;
      gameStateRef.current.nearMissCount = 0;
      gameStateRef.current.bossWarning = false;
      gameStateRef.current.bossWarningTimer = 0;
      gameStateRef.current.slowmoActive = false;
      gameStateRef.current.screenShake = 0;
      gameStateRef.current.bossSpawned = false;
      gameStateRef.current.twinRageTextTimer = 0;
      gameStateRef.current.gutsTextTimer = 0;
      gameStateRef.current.resurrectTextTimer = 0;
      gameStateRef.current.spawnCount = 0;
      sfx.setBossMode(false);
    }
  }));

  // Keyboard controls listeners
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = true;
      
      // Trigger slow motion with spacebar
      if (e.key === ' ' && activePhase === 'PLAYING') {
        e.preventDefault();
        triggerSlowMotion();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [activePhase]);

  // Touch & Mouse capture listeners
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!canvasRef.current) return;
      const rect = canvasRef.current.getBoundingClientRect();
      const currentDensity = window.devicePixelRatio || 1;
      
      // Calculate mouse coord relative to responsive canvas drawing
      mouseRef.current.x = (e.clientX - rect.left) * (canvasRef.current.width / rect.width / currentDensity);
      mouseRef.current.y = (e.clientY - rect.top) * (canvasRef.current.height / rect.height / currentDensity);
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!canvasRef.current || e.touches.length === 0) return;
      const rect = canvasRef.current.getBoundingClientRect();
      const currentDensity = window.devicePixelRatio || 1;
      const touch = e.touches[0];

      // Translate dragging actions
      mouseRef.current.x = (touch.clientX - rect.left) * (canvasRef.current.width / rect.width / currentDensity);
      mouseRef.current.y = (touch.clientY - rect.top) * (canvasRef.current.height / rect.height / currentDensity);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('touchmove', handleTouchMove);
    };
  }, []);

  // Set up resize observer as per guidelines
  useEffect(() => {
    if (!containerRef.current || !canvasRef.current) return;

    const canvas = canvasRef.current;
    
    const scaleCanvas = () => {
      const rect = containerRef.current!.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      
      // Standard resolution inside portrait simulator box
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.scale(dpr, dpr);
      }
    };

    const resizeObserver = new ResizeObserver(() => {
      scaleCanvas();
    });

    resizeObserver.observe(containerRef.current);
    scaleCanvas();

    return () => {
      resizeObserver.disconnect();
    };
  }, []);

  // Core Game Loop
  useEffect(() => {
    let animationId: number;
    let timerId: number;

    const tick = (now: number) => {
      if (!gameStateRef.current.isActive || !canvasRef.current) {
        animationId = requestAnimationFrame(tick);
        return;
      }

      const elapsed = Math.min(now - gameStateRef.current.lastTime, 100); // capped to prevent giant steps
      gameStateRef.current.lastTime = now;

      // Update game objects
      updateGame(elapsed);

      // Render items
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) {
        renderGame(ctx);
      }

      animationId = requestAnimationFrame(tick);
    };

    animationId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(animationId);
    };
  }, [activePhase]);

  // Particle explosion trigger
  const createExplosion = (x: number, y: number, color: string, count = 4) => {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * 3 + 1;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: Math.random() * 3 + 1,
        color,
        alpha: 1,
        life: 0,
        maxLife: Math.random() * 30 + 15,
      });
    }
  };

  const triggerSlowMotion = () => {
    const pl = playerRef.current;
    if (pl.slowmoLevel === 0 || pl.slowmoCharge < 20 || gameStateRef.current.slowmoActive) return;

    gameStateRef.current.slowmoActive = true;
    sfx.playTimeSlow();

    // Spawn high-tech concentric outline ring particles
    for (let r = 50; r <= 250; r += 50) {
      for (let theta = 0; theta < Math.PI * 2; theta += Math.PI / 4) {
        particlesRef.current.push({
          x: pl.x + Math.cos(theta) * r,
          y: pl.y + Math.sin(theta) * r,
          vx: -Math.cos(theta) * 2,
          vy: -Math.sin(theta) * 2,
          size: 2,
          color: '#818cf8',
          alpha: 0.8,
          life: 0,
          maxLife: 25,
        });
      }
    }
  };

  // Upgrades difficulty parameters
  const getDifficultyFactors = () => {
    switch (difficulty) {
      case 'EASY': return { hp: 0.7, bulletSpeed: 0.65, spawnFreq: 0.8, hpRestore: 1.5 };
      case 'HARD': return { hp: 1.4, bulletSpeed: 1.25, spawnFreq: 1.3, hpRestore: 0.7 };
      default: return { hp: 1.0, bulletSpeed: 1.0, spawnFreq: 1.0, hpRestore: 1.0 };
    }
  };

  // Spawn Enemy Engines
  const spawnEnemy = (width: number, height: number) => {
    const dFactors = getDifficultyFactors();

    // Prevent spawning regular enemies if boss warning is active
    if (gameStateRef.current.bossWarning) return;

    // Except for Twin Bosses (even waves), other bosses spawn standard minor enemies alongside them
    const activeBosses = enemiesRef.current.filter(e => e.isBoss && e.hp > 0);
    const hasActiveBoss = activeBosses.length > 0;
    const isEvenWave = gameStateRef.current.wave % 2 === 0;

    if (hasActiveBoss && isEvenWave) {
      // Twin bosses -> NO normal enemies spawned
      return;
    }

    // Normal Enemy Spawner (only runs when stageTimer is active above 0)
    gameStateRef.current.spawnTimer -= 16.66; // approx step
    if (gameStateRef.current.spawnTimer <= 0) {
      const typeChance = Math.random();
      let type: EnemyType = 'SCOUT';
      let hp = 1;
      let widthImg = 22;
      let heightImg = 20;
      let scoreVal = 100;
      
      const faction = getFactionSetup(gameStateRef.current.wave);
      let col = faction.scoutColor;

      // Unlock harder types based on wave progress
      if (typeChance > 0.8 && gameStateRef.current.wave >= 3) {
        type = 'SPIRALER';
        hp = 14;
        widthImg = 28;
        heightImg = 28;
        scoreVal = 400;
        col = faction.spiralerColor;
      } else if (typeChance > 0.55 && gameStateRef.current.wave >= 2) {
        type = 'FIGHTER';
        hp = 8;
        widthImg = 26;
        heightImg = 22;
        scoreVal = 250;
        col = faction.fighterColor;
      } else if (typeChance > 0.35 && gameStateRef.current.wave >= 4) {
        type = 'BOMBER';
        hp = 20;
        widthImg = 35;
        heightImg = 30;
        scoreVal = 500;
        col = faction.bomberColor;
      }
      
      // Dynamic player level based multipliers (upscaled coefficients for enhanced game difficulty)
      const levelHPMult = 1 + (playerRef.current.level - 1) * 0.48; 
      const levelSpeedMult = 1 + (playerRef.current.level - 1) * 0.035;

      hp = Math.round(hp * dFactors.hp * (1 + (gameStateRef.current.wave - 1) * 0.38) * levelHPMult);

      // Increment spawn count to calculate deterministic sequential attributes
      gameStateRef.current.spawnCount++;
      const currentCount = gameStateRef.current.spawnCount;

      // Determine spawn location and trajectory deterministically based on sequential slots (removes random spawn)
      const lane = currentCount % 6; // 6 lanes across screen
      let enemyX = 40 + lane * (width - 80) / 5;
      let enemyY = -30;
      let enemyVx = 0; // Purely straight tracks
      let enemyVy = (1.2 + gameStateRef.current.wave * 0.04) * levelSpeedMult;

      if (gameStateRef.current.wave >= 5) {
        // Sequential cycle over 4 edges: 0: Top, 1: Bottom, 2: Left, 3: Right
        const edge = currentCount % 4;
        const speedBase = (1.2 + gameStateRef.current.wave * 0.04) * levelSpeedMult;

        if (edge === 0) {
          // Top edge (moves downwards)
          enemyX = 40 + (currentCount % 5) * (width - 80) / 4;
          enemyY = -30;
          enemyVx = 0;
          enemyVy = speedBase;
        } else if (edge === 1) {
          // Bottom edge (moves upwards)
          enemyX = 40 + (currentCount % 5) * (width - 80) / 4;
          enemyY = height + 30;
          enemyVx = 0;
          enemyVy = -speedBase;
        } else if (edge === 2) {
          // Left edge (moves rightward)
          enemyX = -30;
          enemyY = 80 + (currentCount % 5) * (height * 0.6 - 100) / 4;
          enemyVx = speedBase;
          enemyVy = 0;
        } else if (edge === 3) {
          // Right edge (moves leftward)
          enemyX = width + 30;
          enemyY = 80 + (currentCount % 5) * (height * 0.6 - 100) / 4;
          enemyVx = -speedBase;
          enemyVy = 0;
        }
      }

      enemiesRef.current.push({
        id: Math.random().toString(),
        x: enemyX,
        y: enemyY,
        vx: enemyVx,
        vy: enemyVy,
        width: widthImg,
        height: heightImg,
        hp,
        maxHp: hp,
        type,
        shootTimer: Math.random() * 80 + 50,
        shootInterval: type === 'SPIRALER' ? 45 : type === 'FIGHTER' ? 100 : type === 'BOMBER' ? 140 : 120,
        patternIndex: 0,
        color: col,
        scoreValue: scoreVal,
        isBoss: false,
      });

      // Reset timer with staging speed modifiers
      if (hasActiveBoss) {
        // Shorter delay during boss battles to keep them actively accompanying the boss
        gameStateRef.current.spawnTimer = (800 - Math.min(gameStateRef.current.wave * 50, 400)) / dFactors.spawnFreq;
      } else {
        gameStateRef.current.spawnTimer = (1800 - Math.min(gameStateRef.current.wave * 120, 1000)) / dFactors.spawnFreq;
      }
    }
  };

  const spawnBoss = (width: number) => {
    const dFactors = getDifficultyFactors();
    const scaleFactor = 1 + (gameStateRef.current.wave - 1) * 0.65; // steady dynamic power curves
    
    // Boss scales up alongside player level only in Wave 1. From Wave 2 onwards, prevent level-dependent inflation to ensure fair combat
    const isW1 = gameStateRef.current.wave === 1;
    const bossLevelHPMult = isW1 ? (1 + (playerRef.current.level - 1) * 0.55) : 1.0;
    const bossHp = Math.round(150 * scaleFactor * dFactors.hp * bossLevelHPMult);
    const bSetup = getBossSetup(gameStateRef.current.wave);

    const isEvenWave = gameStateRef.current.wave % 2 === 0;

    if (isEvenWave) {
      // Twin bosses
      const twinHp = Math.round(bossHp * 0.65);
      const hueA = (gameStateRef.current.wave * 115) % 360;
      const hueB = (hueA + 180) % 360;

      // Left twin: TWIN_SPIRAL (Alpha)
      enemiesRef.current.push({
        id: `BOSS_WAVE_${gameStateRef.current.wave}_ALPHA`,
        x: width / 4,
        y: -100,
        targetX: width / 3,
        targetY: 110,
        vx: 0,
        vy: 1,
        width: 62 + Math.min(gameStateRef.current.wave * 2, 20),
        height: 52 + Math.min(gameStateRef.current.wave * 1.5, 15),
        hp: twinHp,
        maxHp: twinHp,
        type: 'BOSS',
        subType: 'TWIN_SPIRAL',
        shootTimer: 50,
        shootInterval: 5,
        patternIndex: 0,
        color: `hsl(${hueA}, 100%, 60%)`,
        scoreValue: 2500 * gameStateRef.current.wave,
        isBoss: true,
        bossPhase: 1,
      });

      // Right twin: TWIN_BEAM (Beta)
      enemiesRef.current.push({
        id: `BOSS_WAVE_${gameStateRef.current.wave}_BETA`,
        x: (3 * width) / 4,
        y: -130, // slight delayed ingress
        targetX: (2 * width) / 3,
        targetY: 110,
        vx: 0,
        vy: 1,
        width: 62 + Math.min(gameStateRef.current.wave * 2, 20),
        height: 52 + Math.min(gameStateRef.current.wave * 1.5, 15),
        hp: twinHp,
        maxHp: twinHp,
        type: 'BOSS',
        subType: 'TWIN_BEAM',
        shootTimer: 95, // off-sync starting interval
        shootInterval: 5,
        patternIndex: 0,
        color: `hsl(${hueB}, 100%, 61%)`,
        scoreValue: 2500 * gameStateRef.current.wave,
        isBoss: true,
        bossPhase: 1,
      });

      setBossActiveName(`双子コア『アルファα』＆『ベータβ』(WAVE ${gameStateRef.current.wave})`);
    } else if (gameStateRef.current.wave === 5) {
      // Spawn 4 Elite Minion Bosses (Scout, Fighter, Bomber, Spiraler)
      const eliteHp = Math.round(bossHp * 0.45); // Individually extremely tanky normal-type enemies
      const colors = ['#38bdf8', '#fb7185', '#fb923c', '#c084fc'];

      for (let i = 0; i < 4; i++) {
        enemiesRef.current.push({
          id: `BOSS_WAVE_5_ELITE_${i}`,
          x: (width / 5) * (i + 1),
          y: -80 - i * 30, // Staggered entrance
          targetX: (width / 5) * (i + 1),
          targetY: 100 + (i % 2) * 40,
          vx: 0,
          vy: 1,
          width: 38,
          height: 38,
          hp: eliteHp,
          maxHp: eliteHp,
          type: 'BOSS',
          subType: 'ELITE_MINION',
          shootTimer: 45 + i * 15,
          shootInterval: i === 3 ? 40 : i === 1 ? 55 : i === 2 ? 80 : 45,
          patternIndex: i, // Specific minion type identifier
          color: colors[i],
          scoreValue: 1250 * 5,
          isBoss: true,
        });
      }
      setBossActiveName(`特級精鋭エリート戦隊『クアッドフォース』(WAVE 5)`);
    } else if (gameStateRef.current.wave === 8) {
      // 最終ボス『世界の闇』
      const bossHp8 = Math.round(bossHp * 1.8); // Very chunky final boss HP
      enemiesRef.current.push({
        id: `BOSS_WAVE_8`,
        x: width / 2,
        y: -100,
        targetX: width / 2,
        targetY: 125, // deeper enter position
        vx: 0,
        vy: 0.8,
        width: 155, // Extremely giant!
        height: 135, // Extremely giant!
        hp: bossHp8,
        maxHp: bossHp8,
        type: 'BOSS',
        subType: 'WORLD_DARKNESS',
        shootTimer: 60,
        shootInterval: 5,
        patternIndex: 0,
        color: '#0a0a0d', // Pure deep space darkness
        scoreValue: 50000,
        isBoss: true,
        bossPhase: 1,
        spawnTime: performance.now(),
      });
      setBossActiveName("最終極限：世界の闇 ー万物の終焉ー");
    } else {
      // Flagship boss
      enemiesRef.current.push({
        id: `BOSS_WAVE_${gameStateRef.current.wave}`,
        x: width / 2,
        y: -80,
        targetX: width / 2,
        targetY: 100,
        vx: 0,
        vy: 1,
        width: 70 + Math.min(gameStateRef.current.wave * 3, 30),
        height: 60 + Math.min(gameStateRef.current.wave * 2, 20),
        hp: bossHp,
        maxHp: bossHp,
        type: 'BOSS',
        subType: 'FLAGSHIP',
        shootTimer: 60,
        shootInterval: 5,
        patternIndex: 0,
        color: bSetup.color,
        scoreValue: 5000 * gameStateRef.current.wave,
        isBoss: true,
        bossPhase: 1,
      });

      setBossActiveName(bSetup.fullName);
    }

    setBossHpPercent(100);
  };

  const updateGame = (elapsed: number) => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const width = canvas.width / (window.devicePixelRatio || 1);
    const height = canvas.height / (window.devicePixelRatio || 1);
    const dFactors = getDifficultyFactors();

    // Clear temporary single-frame laser beam bullets from the previous frame before processing
    bulletsRef.current = bulletsRef.current.filter(b => b.id !== 'BOSS_DEATH_BEAM' && b.id !== 'BOSS_TARGET_BEAM');

    const pl = playerRef.current;

    // -------------------------------- FINAL BOSS SHIELD COUNTDOWN --------------------
    const darknessBoss = enemiesRef.current.find(e => e.subType === 'WORLD_DARKNESS' && e.hp > 0);
    if (darknessBoss) {
      const elapsed = performance.now() - (darknessBoss.spawnTime || 0);
      const remaining = Math.max(0, 20 - Math.floor(elapsed / 1000));
      if (remaining !== darknessShieldTimeRef.current) {
        darknessShieldTimeRef.current = remaining;
        setDarknessShieldTime(remaining);
      }
    } else {
      if (darknessShieldTimeRef.current !== null) {
        darknessShieldTimeRef.current = null;
        setDarknessShieldTime(null);
      }
    }

    // -------------------------------- PLAYER MOVEMENT --------------------------------
    if (controlType === 'KEYBOARD') {
      let dx = 0;
      let dy = 0;
      if (keysRef.current['arrowleft'] || keysRef.current['a']) dx = -1;
      if (keysRef.current['arrowright'] || keysRef.current['d']) dx = 1;
      if (keysRef.current['arrowup'] || keysRef.current['w']) dy = -1;
      if (keysRef.current['arrowdown'] || keysRef.current['s']) dy = 1;

      // Normalize diagonal speed vectors
      if (dx !== 0 && dy !== 0) {
        dx *= 0.7071;
        dy *= 0.7071;
      }

      pl.x += dx * pl.speed;
      pl.y += dy * pl.speed;
    } else {
      // Follow mouse cursor or slide touch
      const lerpSpeed = 0.45; // ultra responsive controls
      pl.x += (mouseRef.current.x - pl.x) * lerpSpeed;
      pl.y += (mouseRef.current.y - pl.y) * lerpSpeed;
    }

    // Bind boundary layout
    pl.x = Math.max(pl.radius + 10, Math.min(width - pl.radius - 10, pl.x));
    pl.y = Math.max(pl.radius + 40, Math.min(height - pl.radius - 30, pl.y));

    // Handle iframe click-out boundaries
    if (mouseRef.current.x === 0 && mouseRef.current.y === 0) {
      if (controlType !== 'KEYBOARD') {
        pl.x = width / 2;
        pl.y = height - 80;
      }
    }

    // Invincibility ticks
    if (pl.invulnerabilityFrames > 0) {
      pl.invulnerabilityFrames--;
    }

    // Shield auto recharge setup
    if (pl.maxShield > 0 && pl.shield < pl.maxShield) {
      pl.shieldRechargeTimer--;
      if (pl.shieldRechargeTimer <= 0) {
        pl.shield = Math.min(pl.maxShield, pl.shield + 1);
        try {
          sfx.playShieldAbsorb();
        } catch (e) {}
        
        // Spawn sparks around player
        for (let j = 0; j < 8; j++) {
          const theta = (j / 8) * Math.PI * 2;
          particlesRef.current.push({
            x: pl.x,
            y: pl.y,
            vx: Math.cos(theta) * 2.5,
            vy: Math.sin(theta) * 2.5,
            size: 1.5,
            color: '#10b981',
            alpha: 1,
            life: 0,
            maxLife: 15,
          });
        }
        
        // Dynamic re-charging delta: 20s base, reduced by 2s per upgrade level
        pl.shieldRechargeTimer = (20 - pl.maxShield * 2.5) * 60;
      }
    }

    // Slow-Mo depleter logic
    if (gameStateRef.current.slowmoActive) {
      pl.slowmoCharge -= 0.35 + (5 - pl.slowmoLevel) * 0.05; // drains slower at high levels
      setSlowmoPercent(Math.max(0, pl.slowmoCharge));
      if (pl.slowmoCharge <= 0) {
        gameStateRef.current.slowmoActive = false;
        pl.slowmoCharge = 0;
      }
    } else {
      // charges very slowly by default
      pl.slowmoCharge = Math.min(100, pl.slowmoCharge + 0.03);
      setSlowmoPercent(pl.slowmoCharge);
    }

    // Apply screen shake reduction decay
    if (gameStateRef.current.screenShake > 0) {
      gameStateRef.current.screenShake -= 0.5;
    }

    // Decay twin rage text warning timer
    if (gameStateRef.current.twinRageTextTimer > 0) {
      gameStateRef.current.twinRageTextTimer--;
    }
    if (gameStateRef.current.gutsTextTimer > 0) {
      gameStateRef.current.gutsTextTimer--;
    }
    if (gameStateRef.current.resurrectTextTimer > 0) {
      gameStateRef.current.resurrectTextTimer--;
    }
    if (pl.resurrectionCooldown && pl.resurrectionCooldown > 0) {
      pl.resurrectionCooldown--;
    }

    // -------------------------------- BOSS WARNING & SPAWN TRIGGER --------------------------------
    if (gameStateRef.current.bossWarning) {
      gameStateRef.current.bossWarningTimer--;
      if (gameStateRef.current.bossWarningTimer % 30 === 0) {
        try {
          sfx.playWarning();
        } catch (e) {}
      }
      if (gameStateRef.current.bossWarningTimer <= 0) {
        gameStateRef.current.bossWarning = false;
        spawnBoss(width);
      }
    }

    // -------------------------------- STAGE TIMING PROGRESS --------------------------------
    const bossExists = enemiesRef.current.some(e => e.isBoss);
    sfx.setBossMode(bossExists || gameStateRef.current.bossWarning);
    
    if (!bossExists && !gameStateRef.current.bossWarning) {
      if (!gameStateRef.current.bossSpawned) {
        gameStateRef.current.stageTimer = Math.max(0, gameStateRef.current.stageTimer - elapsed);
      }
      
      const progress = Math.max(0, gameStateRef.current.stageTimer) / 60000;
      setStageProgress(progress);

      // Stage time is up and boss hasn't spawned yet -> trigger BOSS WARNING!
      if (gameStateRef.current.stageTimer <= 0 && !gameStateRef.current.bossSpawned) {
        gameStateRef.current.bossWarning = true;
        gameStateRef.current.bossWarningTimer = 180; // 3 seconds at 60fps
        gameStateRef.current.bossSpawned = true;
        
        try {
          sfx.playWarning();
        } catch (e) {}

        // Wipe current lesser enemies with fireworks for boss enter
        enemiesRef.current.forEach(en => {
          createExplosion(en.x, en.y, en.color, 12);
        });
        enemiesRef.current = [];

        const bSetup = getBossSetup(gameStateRef.current.wave);
        setBossActiveName(bSetup.fullName);
      }
    }

    // Spawn normal hostiles if time remains before boss, OR during a non-twin boss fight!
    const isEvenWave = gameStateRef.current.wave % 2 === 0;
    const allowSpawnInBoss = bossExists && !isEvenWave;
    if ((gameStateRef.current.stageTimer > 0 || allowSpawnInBoss) && !gameStateRef.current.bossWarning) {
      spawnEnemy(width, height);
    }

    // -------------------------------- PLAYER AUTO-FIRE --------------------------------
    const nowTime = performance.now();
    // Fire Rate speeds up with level (180ms base down to 70ms at level 10)
    const baseFireRate = 350 - pl.fireRateLevel * 25; 
    if (nowTime - pl.lastShotTime > baseFireRate) {
      pl.lastShotTime = nowTime;
      
      // Play a tiny laser sound occasionally to avoid sonic overfatigue, pitch scale with level
      if (Math.random() > 0.4) {
        sfx.playLaser(1 + pl.fireRateLevel * 0.05);
      }

      const bulletDmg = 1 + pl.damageLevel * 0.25;

      // ライフ弾 (LIFE BULLET) - ライフを火力に変換して発射！
      // プレイヤーの現在HPに比例して、サイズが大きくなり、大ダメージを与えるハート型の強力なライフ弾
      const lvl = pl.lifeBulletLevel || 1;
      const lifeBulletRadius = Math.min(22, 4.0 + pl.hp * 0.7 * (1 + lvl * 0.15)); // HPが多いほど大きいが最大22pxに制限
      const lifeBulletDmg = bulletDmg * (1 + pl.hp * 0.75 * (1 + lvl * 0.35)); // HP1ごとに大幅な特効ボーナス
      
      const lifeShots = lvl >= 7 ? 3 : (lvl >= 4 ? 2 : 1);
      if (lifeShots === 1) {
        bulletsRef.current.push({
          id: `life-${Math.random()}`,
          x: pl.x,
          y: pl.y - 12,
          vx: 0,
          vy: -8.5,
          radius: lifeBulletRadius,
          type: 'PLAYER',
          color: '#ff3366',
          damage: lifeBulletDmg,
          isLifeBullet: true,
        });
      } else if (lifeShots === 2) {
        bulletsRef.current.push({
          id: `life-a-${Math.random()}`,
          x: pl.x - 8,
          y: pl.y - 12,
          vx: -0.6,
          vy: -8.5,
          radius: lifeBulletRadius,
          type: 'PLAYER',
          color: '#ff1493',
          damage: lifeBulletDmg * 0.9,
          isLifeBullet: true,
        });
        bulletsRef.current.push({
          id: `life-b-${Math.random()}`,
          x: pl.x + 8,
          y: pl.y - 12,
          vx: 0.6,
          vy: -8.5,
          radius: lifeBulletRadius,
          type: 'PLAYER',
          color: '#ff1493',
          damage: lifeBulletDmg * 0.9,
          isLifeBullet: true,
        });
      } else {
        bulletsRef.current.push({
          id: `life-a-${Math.random()}`,
          x: pl.x,
          y: pl.y - 12,
          vx: 0,
          vy: -9,
          radius: lifeBulletRadius * 1.1,
          type: 'PLAYER',
          color: '#ff3366',
          damage: lifeBulletDmg,
          isLifeBullet: true,
        });
        bulletsRef.current.push({
          id: `life-b-${Math.random()}`,
          x: pl.x - 12,
          y: pl.y - 8,
          vx: -1.5,
          vy: -8.5,
          radius: lifeBulletRadius * 0.9,
          type: 'PLAYER',
          color: '#ff007f',
          damage: lifeBulletDmg * 0.8,
          isLifeBullet: true,
        });
        bulletsRef.current.push({
          id: `life-c-${Math.random()}`,
          x: pl.x + 12,
          y: pl.y - 8,
          vx: 1.5,
          vy: -8.5,
          radius: lifeBulletRadius * 0.9,
          type: 'PLAYER',
          color: '#ff007f',
          damage: lifeBulletDmg * 0.8,
          isLifeBullet: true,
        });
      }

      // Bullet layout configurations depending on Spread level (REMOVED - ライフ弾だけで戦うため通常の弾を削除)



      // Homing Missiles firing
      if (pl.homingLevel > 0) {
        for (let j = 0; j < pl.homingLevel; j++) {
          const spreadAngle = pl.homingLevel === 1 ? 0 : -0.5 + (j / (pl.homingLevel - 1)) * 1.0;
          const angle = -Math.PI / 2 + spreadAngle * 0.6; // upward arc initially
          bulletsRef.current.push({
            id: Math.random().toString(),
            x: pl.x + (pl.homingLevel === 1 ? 0 : (j - (pl.homingLevel - 1) / 2) * 6),
            y: pl.y - 5,
            vx: Math.cos(angle) * 5.2,
            vy: Math.sin(angle) * 5.2,
            radius: 3.5,
            type: 'HOMING_PLAYER',
            color: '#fb7185', // gorgeous pink/rose bullet color
            damage: bulletDmg * 0.85,
          });
        }
      }

    }

    // -------------------------------- ENEMIES AI & BULLET GENERATION --------------------------------
    enemiesRef.current.forEach(en => {
      // Hostile behaviors updates
      if (en.isBoss) {
        const bSetup = getBossSetup(gameStateRef.current.wave);
        // Only allow level based speed scaling in Wave 1. Thereafter level doesn't speed up bosses.
        const levelSpeedMult = gameStateRef.current.wave === 1 ? (1 + (pl.level - 1) * 0.025) : 1.0;

        if (en.subType === 'ELITE_MINION') {
          // Slow hovering wander towards their target spots
          if (en.targetX !== undefined && en.targetY !== undefined) {
            en.x += (en.targetX - en.x) * 0.03;
            en.y += (en.targetY - en.y) * 0.03;

            if (Math.abs(en.x - en.targetX) < 10) {
              en.targetX = (width / 5) * (en.patternIndex + 1) + (Math.random() * 40 - 20);
              en.targetY = 100 + (en.patternIndex % 2) * 40 + (Math.random() * 30 - 15);
            }
          }

          // Elite Minion shooting logic representing Scout, Fighter, Bomber, Spiraler types
          en.shootTimer--;
          if (en.shootTimer <= 0) {
            en.shootTimer = en.shootInterval;
            sfx.playEnemyLaser();

            const bulSpeed = 2.4 * dFactors.bulletSpeed * levelSpeedMult;

            if (en.patternIndex === 0) {
              // Elite SCOUT: Aimed double shot
              const theta = Math.atan2(pl.y - en.y, pl.x - en.x);
              for (let offset = -8; offset <= 8; offset += 16) {
                bulletsRef.current.push({
                   id: Math.random().toString(),
                   x: en.x + Math.cos(theta + Math.PI/2) * offset,
                   y: en.y + Math.sin(theta + Math.PI/2) * offset,
                   vx: Math.cos(theta) * bulSpeed,
                   vy: Math.sin(theta) * bulSpeed,
                   radius: 5,
                   type: 'ENEMY',
                   color: en.color,
                   damage: 1,
                });
              }
            } else if (en.patternIndex === 1) {
              // Elite FIGHTER: 5-way downward fan directed at the player
              const baseTheta = Math.atan2(pl.y - en.y, pl.x - en.x);
              const spreadAngles = [-0.35, -0.17, 0, 0.17, 0.35];
              spreadAngles.forEach(ang => {
                bulletsRef.current.push({
                  id: Math.random().toString(),
                  x: en.x,
                  y: en.y + 12,
                  vx: Math.cos(baseTheta + ang) * bulSpeed,
                  vy: Math.sin(baseTheta + ang) * bulSpeed,
                  radius: 4.5,
                  type: 'ENEMY',
                  color: en.color,
                  damage: 1,
                });
              });
            } else if (en.patternIndex === 2) {
              // Elite BOMBER: 3 bouncy heavy balls
              const theta = Math.atan2(pl.y - en.y, pl.x - en.x);
              bulletsRef.current.push({
                id: Math.random().toString(),
                x: en.x,
                y: en.y + 15,
                vx: Math.cos(theta) * bulSpeed * 0.95,
                vy: Math.sin(theta) * bulSpeed * 0.95,
                radius: 7,
                type: 'BOUNCY_ENEMY',
                color: en.color,
                damage: 1,
                bounces: 3,
              });
              bulletsRef.current.push({
                id: Math.random().toString(),
                x: en.x,
                y: en.y + 15,
                vx: Math.cos(theta - 0.22) * bulSpeed * 0.95,
                vy: Math.sin(theta - 0.22) * bulSpeed * 0.95,
                radius: 6,
                type: 'BOUNCY_ENEMY',
                color: en.color,
                damage: 1,
                bounces: 2,
              });
              bulletsRef.current.push({
                id: Math.random().toString(),
                x: en.x,
                y: en.y + 15,
                vx: Math.cos(theta + 0.22) * bulSpeed * 0.95,
                vy: Math.sin(theta + 0.22) * bulSpeed * 0.95,
                radius: 6,
                type: 'BOUNCY_ENEMY',
                color: en.color,
                damage: 1,
                bounces: 2,
              });
            } else if (en.patternIndex === 3) {
              // Elite SPIRALER: 4-way rotating concentric spiral
              const offsetAngle = (performance.now() * 0.002) % (Math.PI * 2);
              for (let k = 0; k < 4; k++) {
                const ang = offsetAngle + (k / 4) * Math.PI * 2;
                bulletsRef.current.push({
                  id: Math.random().toString(),
                  x: en.x,
                  y: en.y + 12,
                  vx: Math.cos(ang) * bulSpeed * 0.85,
                  vy: Math.sin(ang) * bulSpeed * 0.85,
                  radius: 4,
                  type: 'ENEMY',
                  color: en.color,
                  damage: 1,
                });
              }
            }
          }
        } else {
          // Move into target position (flagship / twins / mini-cores)
          if (en.targetX !== undefined && en.targetY !== undefined) {
            en.x += (en.targetX - en.x) * 0.02;
            en.y += (en.targetY - en.y) * 0.02;

            // Slow hovering wander
            if (Math.abs(en.x - en.targetX) < 10) {
              if (en.subType === 'TWIN_SPIRAL') {
                en.targetX = Math.random() * (width / 2 - 100) + 45;
              } else if (en.subType === 'TWIN_BEAM') {
                en.targetX = Math.random() * (width / 2 - 100) + (width / 2 + 55);
              } else {
                en.targetX = Math.random() * (width - 160) + 80;
              }
            }
          }

          if (en.subType === 'TWIN_SPIRAL') {
          en.shootTimer--;
          if (en.shootTimer <= 0) {
            sfx.playEnemyLaser();

            // Symmetrical multi-spiral (up to 6 directions depending on wave)
            const dirs = en.isRaged
              ? 6
              : Math.min(6, 3 + Math.floor((gameStateRef.current.wave - 2) / 2));

            // Spiral sweep rotation
            const sweepSpeed = en.isRaged ? 9 : 4 + Math.min(gameStateRef.current.wave * 0.4, 4);
            en.patternIndex = (en.patternIndex + sweepSpeed) % 360;
            const theta = (en.patternIndex * Math.PI) / 180;
            const bulletSpeed = (2.2 + gameStateRef.current.wave * 0.05) * dFactors.bulletSpeed * (en.isRaged ? 1.3 : 1.0) * levelSpeedMult;

            for (let i = 0; i < dirs; i++) {
              const ang = theta + (i / dirs) * Math.PI * 2;
              const bulletCol = `hsl(${(en.patternIndex + (i / dirs) * 360) % 360}, 100%, 65%)`;

              bulletsRef.current.push({
                id: Math.random().toString(),
                x: en.x,
                y: en.y + 15,
                vx: Math.cos(ang) * bulletSpeed,
                vy: Math.sin(ang) * bulletSpeed,
                radius: 4,
                type: 'ENEMY',
                color: bulletCol,
                damage: 1,
              });
            }

            // Fire rate interval (much faster if enraged)
            en.shootTimer = en.isRaged ? 4 : Math.max(5, 8 - Math.floor(gameStateRef.current.wave / 4));
          }
        } else if (en.subType === 'TWIN_BEAM') {
          if (gameStateRef.current.wave === 2) {
            // First twin boss: shoot actual balls (spherical bullets) instead of high-power death laser
            en.shootTimer--;
            if (en.shootTimer <= 0) {
              sfx.playEnemyLaser();

              // Shoot 5-way spread of circular bullets directed at the player
              const baseAngle = Math.atan2(pl.y - en.y, pl.x - en.x);
              const numBullets = en.isRaged ? 7 : 5;
              const spreadAngle = Math.PI / 6; // 30 degrees
              const speed = (2.2 + gameStateRef.current.wave * 0.05) * dFactors.bulletSpeed * levelSpeedMult;

              for (let i = 0; i < numBullets; i++) {
                const offset = (i - (numBullets - 1) / 2) * (spreadAngle / (numBullets - 1 || 1));
                const finalAng = baseAngle + offset;
                bulletsRef.current.push({
                  id: Math.random().toString(),
                  x: en.x,
                  y: en.y + 15,
                  vx: Math.cos(finalAng) * speed,
                  vy: Math.sin(finalAng) * speed,
                  radius: 5.5,
                  type: 'ENEMY',
                  color: '#fc6a8c',
                  damage: 1,
                });
              }
              en.shootTimer = en.isRaged ? 14 : 28; // fire rate
            }
          } else {
            en.shootTimer--;
            const currentPhase = en.bossPhase || 1;

            // --- Every frame updates while in state ---
            if (currentPhase === 2 && en.shootTimer > 0) {
              // Track player position with a red warning guide laser
              const targetAngle = Math.atan2(pl.y - en.y, pl.x - en.x);
              bulletsRef.current.push({
                id: 'BOSS_TARGET_BEAM',
                x: en.x,
                y: en.y + 20,
                vx: 0,
                vy: 0,
                radius: 1,
                type: 'BOSS_BEAM',
                color: bSetup.targetBeamColor,
                damage: 0,
                angle: targetAngle,
                length: 2000,
              });
              en.patternIndex = targetAngle; // Lock aiming direction
            } else if (currentPhase === 3 && en.shootTimer > 0) {
              // Fire the actual massive laser
              const radius = (12 + Math.min(gameStateRef.current.wave, 10)) * (en.isRaged ? 1.55 : 1.0);
              bulletsRef.current.push({
                id: 'BOSS_DEATH_BEAM',
                x: en.x,
                y: en.y + 20,
                vx: 0,
                vy: 0,
                radius,
                type: 'BOSS_BEAM',
                color: bSetup.deathBeamColor,
                damage: 1,
                angle: en.patternIndex,
                length: 2000,
              });
              if (Math.random() < 0.25) {
                gameStateRef.current.screenShake = Math.max(gameStateRef.current.screenShake, 4);
              }
            }

            // --- State transitions ---
            if (en.shootTimer <= 0) {
              if (currentPhase === 1) {
                // Start charge up/guide laser phase
                try {
                  sfx.playWarning();
                } catch (e) {}
                en.bossPhase = 2;
                en.shootTimer = en.isRaged ? 45 : Math.max(50, 80 - gameStateRef.current.wave * 3);
              } else if (currentPhase === 2) {
                // Actually fire the main weapon
                try {
                  sfx.playExplosion('large');
                } catch (e) {}
                gameStateRef.current.screenShake = 11 + Math.min(gameStateRef.current.wave, 10);
                en.bossPhase = 3;
                en.shootTimer = en.isRaged ? 30 : 25; // Weapon fire duration (frames)
              } else if (currentPhase === 3) {
                // Return to idle recharge phase
                en.bossPhase = 1;
                en.shootTimer = en.isRaged ? 60 : Math.max(80, 140 - gameStateRef.current.wave * 5);
              }
            }
          }
        } else if (en.subType === 'MINI_CORE') {
          // Splitting nimbly orbiting mini cores: fast concentric spirals
          en.shootTimer--;
          if (en.shootTimer <= 0) {
            sfx.playEnemyLaser();

            en.patternIndex = (en.patternIndex + 22) % 360;
            const theta = (en.patternIndex * Math.PI) / 180;
            const dirs = 4;
            const bulletSpeed = (2.4 + gameStateRef.current.wave * 0.04) * dFactors.bulletSpeed * levelSpeedMult;

            for (let i = 0; i < dirs; i++) {
              const ang = theta + (i / dirs) * Math.PI * 2;
              bulletsRef.current.push({
                id: Math.random().toString(),
                x: en.x,
                y: en.y + 10,
                vx: Math.cos(ang) * bulletSpeed,
                vy: Math.sin(ang) * bulletSpeed,
                radius: 4.5,
                type: 'ENEMY',
                color: en.color,
                damage: 1,
              });
            }
            en.shootTimer = 16; // rapid fire
          }
        } else {
          // Standard / Flagship Boss: Multi-spiral + aimed death beams
          en.shootTimer--;
          const currentPhase = en.bossPhase || 1;

          // --- Every frame updates while in state ---
          if (currentPhase === 2 && en.shootTimer > 0) {
            // Warning guide beam tracking player
            const targetAngle = Math.atan2(pl.y - en.y, pl.x - en.x);
            bulletsRef.current.push({
              id: 'BOSS_TARGET_BEAM',
              x: en.x,
              y: en.y + 20,
              vx: 0,
              vy: 0,
              radius: 1,
              type: 'BOSS_BEAM',
              color: bSetup.targetBeamColor,
              damage: 0.05,
              angle: targetAngle,
              length: 2000,
            });
            en.patternIndex = targetAngle;
          } else if (currentPhase === 3 && en.shootTimer > 0) {
            // Fire flagship ultimate laser
            const radius = 15 + Math.min(gameStateRef.current.wave * 1.5, 15);
            bulletsRef.current.push({
              id: 'BOSS_DEATH_BEAM',
              x: en.x,
              y: en.y + 20,
              vx: 0,
              vy: 0,
              radius,
              type: 'BOSS_BEAM',
              color: bSetup.deathBeamColor,
              damage: 1,
              angle: en.patternIndex,
              length: 2000,
            });
            if (Math.random() < 0.25) {
              gameStateRef.current.screenShake = Math.max(gameStateRef.current.screenShake, 5);
            }
          }

          // --- State transitions ---
          if (en.shootTimer <= 0) {
            if (currentPhase === 1) {
              // Phase 1: Spiral bullets (regular attack patterns)
              sfx.playEnemyLaser();

              const sweepSpeed = 5 + Math.min(gameStateRef.current.wave * 0.5, 6);
              en.patternIndex = (en.patternIndex + sweepSpeed) % 360;
              const theta = (en.patternIndex * Math.PI) / 180;
              let bulletSpeed = (2.8 + gameStateRef.current.wave * 0.06) * dFactors.bulletSpeed * levelSpeedMult;
              if (gameStateRef.current.wave === 1) {
                bulletSpeed *= 0.55; // Much slower, accessible speed for the first boss
              }

              // Spiral opposite poles
              bulletsRef.current.push({
                id: Math.random().toString(),
                x: en.x,
                y: en.y + 15,
                vx: Math.cos(theta) * bulletSpeed,
                vy: Math.sin(theta) * bulletSpeed,
                radius: 4,
                type: 'ENEMY',
                color: bSetup.color,
                damage: 1,
              });
              bulletsRef.current.push({
                id: Math.random().toString(),
                x: en.x,
                y: en.y + 15,
                vx: -Math.cos(theta) * bulletSpeed,
                vy: -Math.sin(theta) * bulletSpeed,
                radius: 4,
                type: 'ENEMY',
                color: bSetup.color,
                damage: 1,
              });

              if (gameStateRef.current.wave >= 2) {
                const theta2 = theta + Math.PI / 2;
                bulletsRef.current.push({
                  id: Math.random().toString(),
                  x: en.x,
                  y: en.y + 15,
                  vx: Math.cos(theta2) * bulletSpeed,
                  vy: Math.sin(theta2) * bulletSpeed,
                  radius: 4,
                  type: 'ENEMY',
                  color: bSetup.color,
                  damage: 1,
                });
                bulletsRef.current.push({
                  id: Math.random().toString(),
                  x: en.x,
                  y: en.y + 15,
                  vx: -Math.cos(theta2) * bulletSpeed,
                  vy: -Math.sin(theta2) * bulletSpeed,
                  radius: 4,
                  type: 'ENEMY',
                  color: bSetup.color,
                  damage: 1,
                });
              }

              // Drop bullet-hell density for the first boss specifically
              en.shootTimer = gameStateRef.current.wave === 1 ? 18 : Math.max(3, 5 - Math.floor(gameStateRef.current.wave / 4));

              // First boss (wave 1) has no targeted death beam laser attack to avoid early game frustration
              if (gameStateRef.current.wave > 1 && Math.random() < 0.007 + (gameStateRef.current.wave * 0.001)) {
                try {
                  sfx.playWarning();
                } catch (e) {}
                en.bossPhase = 2;
                en.shootTimer = Math.max(60, 90 - gameStateRef.current.wave * 4);
              }
            } else if (currentPhase === 2) {
              // Charge up Complete: Trigger blast transition
              try {
                sfx.playExplosion('large');
              } catch (e) {}
              gameStateRef.current.screenShake = 12 + Math.min(gameStateRef.current.wave, 10);
              en.bossPhase = 3;
              en.shootTimer = 30; // Blast duration (frames)
            } else if (currentPhase === 3) {
              // Return to normal firing phase
              en.bossPhase = 1;
              en.shootTimer = Math.max(75, 120 - gameStateRef.current.wave * 4);
            }
          }
        }
      }
      } else {
        // Standard Enemy tracking & movement
        en.x += en.vx;
        en.y += en.vy;

        // Bounce scouting ships off screen edges
        if (en.type === 'SCOUT') {
          if (en.x <= 15 || en.x >= width - 15) {
            en.vx *= -1;
          }
        }

        en.shootTimer--;
        if (en.shootTimer <= 0) {
          en.shootTimer = en.shootInterval;
          sfx.playEnemyLaser();

          const bulSpeed = (2.2 + gameStateRef.current.wave * 0.12) * dFactors.bulletSpeed;
          const faction = getFactionSetup(gameStateRef.current.wave);

          if (en.type === 'SCOUT') {
            // Simple direct aimed shot
            const theta = Math.atan2(pl.y - en.y, pl.x - en.x);
            bulletsRef.current.push({
              id: Math.random().toString(),
              x: en.x,
              y: en.y + 10,
              vx: Math.cos(theta) * bulSpeed,
              vy: Math.sin(theta) * bulSpeed,
              radius: 4.5,
              type: 'ENEMY',
              color: faction.bulletColors.scout,
              damage: 1,
            });
          } else if (en.type === 'FIGHTER') {
            // 3-way fan bullet shot downwards
            const baseTheta = Math.atan2(pl.y - en.y, pl.x - en.x);
            const spreadAngles = [-0.25, 0, 0.25];
            spreadAngles.forEach(ang => {
              bulletsRef.current.push({
                id: Math.random().toString(),
                x: en.x,
                y: en.y + 12,
                vx: Math.cos(baseTheta + ang) * bulSpeed,
                vy: Math.sin(baseTheta + ang) * bulSpeed,
                radius: 4,
                type: 'ENEMY',
                color: faction.bulletColors.fighter,
                damage: 1,
              });
            });
          } else if (en.type === 'SPIRALER') {
            // Spinning rapid output
            en.patternIndex = (en.patternIndex + 25) % 360;
            const theta = (en.patternIndex * Math.PI) / 180;
            bulletsRef.current.push({
              id: Math.random().toString(),
              x: en.x,
              y: en.y,
              vx: Math.cos(theta) * bulSpeed * 0.9,
              vy: Math.sin(theta) * bulSpeed * 0.9,
              radius: 4,
              type: 'ENEMY',
              color: faction.bulletColors.spiraler,
              damage: 1,
            });
            en.shootTimer = 16; 
          } else if (en.type === 'BOMBER') {
            // Dense slow-bouncy projectiles launching multi circles
            for (let i = 0; i < 8; i++) {
              const theta = (i / 8) * Math.PI * 2;
              bulletsRef.current.push({
                id: Math.random().toString(),
                x: en.x,
                y: en.y,
                vx: Math.cos(theta) * (bulSpeed * 0.6),
                vy: Math.sin(theta) * (bulSpeed * 0.6),
                radius: 5,
                type: 'BOUNCY_ENEMY',
                color: faction.bulletColors.bomber,
                damage: 1,
                bounces: 3,
              });
            }
          }
        }
      }
    });

    const newEnemiesToSpawn: Enemy[] = [];

    // Remove enemies who fell off bottom bounds or have dead status
    enemiesRef.current = enemiesRef.current.filter(en => {
      // From wave 5 onwards enemies emerge from all sides, so allow them to enter but prune them if they stray too far out of bounds
      if (gameStateRef.current.wave >= 5) {
        if (en.y > height + 100 || en.y < -100 || en.x < -100 || en.x > width + 100) return false;
      } else {
        if (en.y > height + 50) return false;
      }

      if (en.hp <= 0) {
        // Destroyed!
        createExplosion(en.x, en.y, en.color, en.isBoss ? 45 : 12);
        pl.score += en.scoreValue;

        // Sound effect
        try {
          sfx.playExplosion(en.isBoss ? 'boss' : 'small');
        } catch (e) {}

        if (en.isBoss) {
          gameStateRef.current.bossKilledCount++;
          gameStateRef.current.screenShake = 15;

          const otherBoss = enemiesRef.current.find(e => e.isBoss && e !== en && e.hp > 0);
          const curSplitLevel = en.splitLevel || 0;
          const shouldSplit = curSplitLevel < 2 && gameStateRef.current.wave >= 3 && gameStateRef.current.wave !== 5 && en.subType !== 'ELITE_MINION';

          if (otherBoss && curSplitLevel === 0) {
            // Sibling is still alive! Trigger TWIN RAGE!
            otherBoss.isRaged = true;
            gameStateRef.current.twinRageTextTimer = 180; // 3 seconds at 60fps
            
            if (otherBoss.subType === 'TWIN_SPIRAL') {
              setBossActiveName(`暴走螺旋：『アルファα』 (WAVE ${gameStateRef.current.wave})`);
            } else if (otherBoss.subType === 'TWIN_BEAM') {
              setBossActiveName(`暴走極光：『ベータβ』 (WAVE ${gameStateRef.current.wave})`);
            }

            try {
              sfx.playWarning();
            } catch (err) {}

            gameStateRef.current.screenShake = 24;

            // Calculate boss reward scaling multiplier based on difficulty:
            // Easy = 40% reduction (0.6 remaining), Normal = 60% reduction (0.4 remaining), Hard = 80% reduction (0.2 remaining)
            let rewardMult = 0.4;
            if (difficulty === 'EASY') rewardMult = 0.6;
            else if (difficulty === 'HARD') rewardMult = 0.2;

            // Spawn smaller cluster of milestone HEAL droplets for destroying one of the twins
            const scrapCount = Math.round(10 * dFactors.hpRestore * rewardMult);
            for (let m = 0; m < scrapCount; m++) {
              scrapsRef.current.push({
                id: Math.random().toString(),
                x: en.x + (Math.random() * 40 - 20),
                y: en.y + (Math.random() * 40 - 20),
                vx: (Math.random() * 4 - 2),
                vy: (Math.random() * -3 - 2),
                value: 0,
                type: 'HEAL',
                radius: 5.5,
              });
            }
          } else if (shouldSplit) {
            // Split further (Large -> 2x Mid -> 4x Small)
            const nextSplitLevel = curSplitLevel + 1;
            const childSize = nextSplitLevel === 1 ? 38 : 24;
            const newBossHp = Math.round(en.maxHp * 0.45);
            const scoreVal = Math.round(en.scoreValue * 0.35);

            if (nextSplitLevel === 1) {
              setBossActiveName(`分裂探査コア・中型『ガンマγ』＆『デルタδ』 (WAVE ${gameStateRef.current.wave})`);
            } else {
              setBossActiveName(`分裂探査コア・小型『プサイψ』＆『オメガω』 (WAVE ${gameStateRef.current.wave})`);
            }
            
            try {
              sfx.playWarning();
            } catch (err) {}

            gameStateRef.current.screenShake = 22;

            // Spawn 2 split mini-boss cores!
            const colors = nextSplitLevel === 1 ? ['#f43f5e', '#a855f7'] : ['#ec4899', '#3b82f6'];
            for (let s = 0; s < 2; s++) {
              newEnemiesToSpawn.push({
                id: `${en.id}_SPLIT_${s}`,
                x: en.x,
                y: en.y,
                targetX: en.x + (s === 0 ? -90 : 90),
                targetY: Math.max(100, en.y + (Math.random() * 40 - 20)),
                vx: s === 0 ? -2.2 : 2.2,
                vy: 0.6,
                width: childSize,
                height: childSize,
                hp: newBossHp,
                maxHp: newBossHp,
                type: 'BOSS',
                subType: 'MINI_CORE',
                shootTimer: 35 + s * 22,
                shootInterval: nextSplitLevel === 1 ? 20 : 25,
                patternIndex: s * 180,
                color: colors[s],
                scoreValue: scoreVal,
                isBoss: true,
                isSplitCore: true,
                splitLevel: nextSplitLevel,
              });
            }
          } else {
            // Wait until all other cores/fragments are defeated before starting shop phase!
            const activeBossCount = enemiesRef.current.filter(e => e.isBoss && e.hp > 0 && e !== en).length;
            if (activeBossCount > 0) {
              return false;
            }

            // All bosses are dead! Go to levels up shop
            setBossHpPercent(null);

            // Clear remaining enemy bullets to give player a breather
            bulletsRef.current = bulletsRef.current.filter(b => b.type === 'PLAYER' || b.type === 'HOMING_PLAYER');

            // Calculate overall reward reduction scaling factor
            let rewardMult = 0.4;
            if (difficulty === 'EASY') rewardMult = 0.6;
            else if (difficulty === 'HARD') rewardMult = 0.2;

            // Drop dynamic heap of high-grade health droplets instead of scrap crystals
            const scrapCount = Math.round(15 * dFactors.hpRestore * rewardMult);
            for (let m = 0; m < scrapCount; m++) {
              scrapsRef.current.push({
                id: Math.random().toString(),
                x: en.x + (Math.random() * 60 - 30),
                y: en.y + (Math.random() * 40 - 20),
                vx: (Math.random() * 4 - 2),
                vy: (Math.random() * -3 - 2),
                value: 0,
                type: 'HEAL',
                radius: 5.5,
              });
            }

            // Force spawning full health canisters, scaled by reward modifier
            const healthDropCount = Math.max(1, Math.round(3 * rewardMult));
            for (let h = 0; h < healthDropCount; h++) {
              scrapsRef.current.push({
                id: Math.random().toString(),
                x: en.x + (h - (healthDropCount - 1) / 2) * 30,
                y: en.y,
                vx: (Math.random() * 2 - 1),
                vy: -2,
                value: 0,
                type: 'HEAL',
                radius: 6,
              });
            }

            // If we are at wave 8, and the boss (世界の闇) dies: GO TO VICTORY CLEAR!
            if (gameStateRef.current.wave === 8) {
              gameStateRef.current.isActive = false;
              sfx.stopBGM();
              onGameOver({
                score: playerRef.current.score + 50000,
                wave: 8,
                scraps: playerRef.current.totalScrapCollected,
                nearMisses: gameStateRef.current.nearMissCount,
                bossesKilled: gameStateRef.current.bossKilledCount + 1,
                isVictory: true,
              });
              return false;
            }

            // Dynamic Loop: Advance game wave and open reward shop immediately
            setWave(prev => {
              const nextWave = prev + 1;
              gameStateRef.current.wave = nextWave;
              gameStateRef.current.stageTimer = 60000;
              gameStateRef.current.spawnTimer = 0;
              gameStateRef.current.bossSpawned = false;
              return nextWave;
            });

            triggerLevelUp();
          }
        } else {
          // 75% chance to drop health (HEAL) droplet from accompanying minor enemies (SCRAP is removed completely)
          const dropChance = Math.random();
          if (dropChance < 0.75) {
            // Heal droplet
            scrapsRef.current.push({
              id: Math.random().toString(),
              x: en.x,
              y: en.y,
              vx: 0,
              vy: -1.2,
              value: 0,
              type: 'HEAL',
              radius: 5.5,
            });
          }
        }
        return false;
      }
      return true;
    });

    if (newEnemiesToSpawn.length > 0) {
      enemiesRef.current.push(...newEnemiesToSpawn);
    }

    // -------------------------------- BULLETS PHYSICS UPDATE --------------------------------
    const slowMod = gameStateRef.current.slowmoActive ? 0.35 : 1.0;

    bulletsRef.current.forEach(bul => {
      const isEn = bul.type === 'ENEMY' || bul.type === 'BOSS_BEAM' || bul.type === 'BOUNCY_ENEMY';
      const actualSlow = isEn ? slowMod : 1.0;


      if (bul.type === 'HOMING_PLAYER') {
        // Find nearest active enemy
        let nearestEnemy: any = null;
        let minDist = Infinity;
        enemiesRef.current.forEach(en => {
          if (en.hp > 0) {
            const d = Math.hypot(en.x - bul.x, en.y - bul.y);
            if (d < minDist) {
              minDist = d;
              nearestEnemy = en;
            }
          }
        });

        if (nearestEnemy) {
          const dx = nearestEnemy.x - bul.x;
          const dy = nearestEnemy.y - bul.y;
          const targetAngle = Math.atan2(dy, dx);
          const currentAngle = Math.atan2(bul.vy, bul.vx);
          
          let angleDiff = targetAngle - currentAngle;
          while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
          while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
          
          const turnSpeed = 0.16; // high maneuvering tracking
          const newAngle = currentAngle + Math.max(-turnSpeed, Math.min(turnSpeed, angleDiff));
          const speed = 9.0; // high velocity homing
          bul.vx = Math.cos(newAngle) * speed;
          bul.vy = Math.sin(newAngle) * speed;
        }
      }

      bul.x += bul.vx * actualSlow;
      bul.y += bul.vy * actualSlow;

      // Handle bouncy bullets
      if (bul.type === 'BOUNCY_ENEMY' && bul.bounces && bul.bounces > 0) {
        if (bul.x < 10 || bul.x > width - 10) {
          bul.vx *= -1;
          bul.bounces--;
          // spawn small sparkle
          createExplosion(bul.x, bul.y, bul.color, 3);
        }
      }
    });

    // Remove off-bounds bullets
    bulletsRef.current = bulletsRef.current.filter(b => {
      // Keep death and target beams active during this frame's update so collision & draw processes them.
      // They are cleanly removed at the start of the next frame.
      if (b.id === 'BOSS_DEATH_BEAM' || b.id === 'BOSS_TARGET_BEAM') return true;

      return b.x >= -60 && b.x <= width + 60 && b.y >= -60 && b.y <= height + 60;
    });

    // -------------------------------- ITEMS (SCRAPS) UPDATE & ATTRACTION --------------------
    scrapsRef.current.forEach(scp => {
      scp.y += 1.2; // slow fall down
      scp.x += scp.vx;
      scp.vy += 0.05; // tiny gravity
      scp.vx *= 0.98;

      // Magnet attraction calculation
      // Radius expands dramatically from 50px up to 250px with levels
      const magnetRange = 55 + pl.magnetLevel * 40;
      const distToPlayer = Math.hypot(pl.x - scp.x, pl.y - scp.y);
      scp.lastDistToPlayer = distToPlayer;

      if (distToPlayer < magnetRange) {
        // Accelerate item towards the player
        const speed = 5.5;
        const theta = Math.atan2(pl.y - scp.y, pl.x - scp.x);
        scp.x += Math.cos(theta) * speed;
        scp.y += Math.sin(theta) * speed;
      }
    });

    // Manage Item Pickups
    scrapsRef.current = scrapsRef.current.filter(scp => {
      const dist = scp.lastDistToPlayer !== undefined ? scp.lastDistToPlayer : Math.hypot(pl.x - scp.x, pl.y - scp.y);
      if (dist < pl.radius + scp.radius) {
        // Picked Up!
        if (scp.type === 'SCRAP') {
          pl.scrap += scp.value;
          pl.totalScrapCollected += scp.value;
          pl.score += scp.value * 50;

          // Experience gains triggers
          pl.xp += scp.value;
          if (pl.xp >= pl.xpNeeded) {
            pl.xp -= pl.xpNeeded;
            pl.xpNeeded = Math.round(pl.xpNeeded * 1.35 + 8);
            pl.level++;
            // Set stageTimer to 0 so returning leads immediately into boss time
            gameStateRef.current.stageTimer = 0;
            // Signal Level up phase!
            triggerLevelUp();
          }

          // Sound effect
          try {
            sfx.playLaser(1.9);
          } catch (e) {}
        } else if (scp.type === 'HEAL') {
          // If life is full, increase both max life and current life!
          if (pl.hp >= pl.maxHp) {
            pl.maxHp += 1;
            pl.hp += 1;
          } else {
            // Restores standard 25% of max health (minimum 1 HP)
            pl.hp = Math.min(pl.maxHp, pl.hp + Math.max(1, Math.round(pl.maxHp * 0.25)));
          }

          // Grant scrap currency and score to fuel the upgrade economy
          pl.scrap += 2;
          pl.totalScrapCollected += 2;
          pl.score += 200;

          // Gain 4 XP also when restoring HP/receiving heal! (リフをもらっても経験値が上がる)
          const healXp = 4;
          pl.xp += healXp;
          if (pl.xp >= pl.xpNeeded) {
            pl.xp -= pl.xpNeeded;
            pl.xpNeeded = Math.round(pl.xpNeeded * 1.35 + 8);
            pl.level++;
            gameStateRef.current.stageTimer = 0;
            triggerLevelUp();
          }

          sfx.playUpgrade();
          
          for (let j = 0; j < 4; j++) {
            particlesRef.current.push({
              x: pl.x + (Math.random() * 16 - 8),
              y: pl.y + (Math.random() * 16 - 8),
              vx: 0,
              vy: -1.2,
              size: 2,
              color: '#f472b6',
              alpha: 1,
              life: 0,
              maxLife: 15,
            });
          }
        } else if (scp.type === 'SHIELD_REGEN') {
          // Replenish full shield layer
          if (pl.maxShield > 0) {
            pl.shield = pl.maxShield;
            sfx.playShieldAbsorb();
          }
        }
        return false;
      }
      return scp.y < height + 20; // out of bounds cleaning
    });

    // -------------------------------- COLLISION MECHANICS --------------------
    bulletsRef.current.forEach(bul => {
      // 1) Player Bullets hitting enemies
      if (bul.type === 'PLAYER' || bul.type === 'HOMING_PLAYER') {
        enemiesRef.current.forEach(en => {
          // Bounding intersects
          const isHitting = (
            bul.x >= en.x - en.width/2 &&
            bul.x <= en.x + en.width/2 &&
            bul.y >= en.y - en.height/2 &&
            bul.y <= en.y + en.height/2
          );

          if (isHitting && en.hp > 0) {
            // ２０秒生き残らなければ本体にダメージが通らない世界の闇ラスボス仕様
            let isImmune = false;
            if (en.subType === 'WORLD_DARKNESS') {
              const secondsElapsed = en.spawnTime ? (performance.now() - en.spawnTime) / 1000 : 0;
              if (secondsElapsed < 20) {
                isImmune = true;
              }
            }

            if (isImmune) {
              // 闇の結界（無効化エフェクト：ハート/ピンクのスパークを散布）
              createExplosion(bul.x, bul.y, '#ff007f', 3);
              bul.y = -100; // 弾丸を消滅
              return;
            }

            en.hp -= bul.damage;
            // Spawn sparks and flash - minimized for performance boost!
            createExplosion(bul.x, bul.y, '#e2e8f0', 1);

            bul.y = -100 // force removal of bullet

            if (en.isBoss) {
              const bosses = enemiesRef.current.filter(e => e.isBoss && e.hp > 0);
              if (bosses.length > 0) {
                const totalHp = bosses.reduce((sum, b) => sum + b.hp, 0);
                const totalMaxHp = bosses.reduce((sum, b) => sum + b.maxHp, 0);
                setBossHpPercent(Math.max(1, Math.min(100, Math.round((totalHp / totalMaxHp) * 100))));
              }
            }
          }
        });
      }

      // 2) Enemy Bullets hitting Player
      else if (bul.type === 'ENEMY' || bul.type === 'BOSS_BEAM' || bul.type === 'BOUNCY_ENEMY') {
        const isLaserBeam = bul.type === 'BOSS_BEAM';
        
        // Custom beam checking or spherical hit check
        let isCollision = false;

        if (isLaserBeam) {
          // If warning marker, skip physical damage
          if (bul.id === 'BOSS_TARGET_BEAM') return;

          // Projected beam intersection line checking
          // Bullet coordinate is start, angle is angle, length is 2000.
          // Calculate distance from point (player) to line (beam vector)
          const angle = bul.angle || 0;
          const x2 = bul.x + Math.cos(angle) * 1000;
          const y2 = bul.y + Math.sin(angle) * 1000;

          // Math line distance
          const numerator = Math.abs((y2 - bul.y) * pl.x - (x2 - bul.x) * pl.y + x2 * bul.y - y2 * bul.x);
          const denominator = Math.hypot(y2 - bul.y, x2 - bul.x);
          const distance = numerator / (denominator || 1);

          // If within fatness thickness radius of beam
          if (distance < pl.radius + bul.radius) {
            // Confirm the player is on the firing side, not behind boss
            const dotProduct = (pl.x - bul.x) * Math.cos(angle) + (pl.y - bul.y) * Math.sin(angle);
            if (dotProduct > 0) {
              isCollision = true;
            }
          }
        } else {
          const dist = Math.hypot(pl.x - bul.x, pl.y - bul.y);
          isCollision = dist < pl.radius + bul.radius;

          // ---------------- NEAR MISS detection loop ----------------
          if (!isCollision && dist < pl.radius + bul.radius + 18) {
            const timeNow = performance.now();
            if (timeNow - pl.lastMissTime > 250) { // 250ms interval between misses to prevent score hyperinflation
              pl.lastMissTime = timeNow;
              gameStateRef.current.nearMissCount++;
              pl.score += 250; // near miss bounty!
              
              // Increment Chronos Drive charge instantly!
              pl.slowmoCharge = Math.min(100, pl.slowmoCharge + 3.0 + pl.slowmoLevel * 0.8);
              setSlowmoPercent(pl.slowmoCharge);

              // Play simple cute chime
              try {
                sfx.playLaser(1.8);
              } catch (e) {}

              // Near-miss drift particle indicator
              particlesRef.current.push({
                x: pl.x,
                y: pl.y - 12,
                vx: (Math.random() * 2 - 1) * 0.5,
                vy: -2,
                size: 2,
                color: '#fbbf24',
                alpha: 1,
                life: 0,
                maxLife: 30,
              });
            }
          }
        }

        // physical take damage impact
        if (isCollision && pl.invulnerabilityFrames === 0) {
          // Gain 3 XP when taking damage/impact!
          const damageXp = 3;
          pl.xp += damageXp;
          pl.scrap += 1; // rewarded on taking damage
          pl.totalScrapCollected += 1;
          pl.score += 100;

          if (pl.xp >= pl.xpNeeded) {
            pl.xp -= pl.xpNeeded;
            pl.xpNeeded = Math.round(pl.xpNeeded * 1.35 + 8);
            pl.level++;
            gameStateRef.current.stageTimer = 0;
            triggerLevelUp();
          }

          // Blocked by Aegis Shield?
          if (pl.shield > 0) {
            pl.shield--;
            pl.invulnerabilityFrames = 60; // 1s visual grace
            sfx.playPlayerHit();
            gameStateRef.current.screenShake = 6;
            
            // reset recharge delays
            pl.shieldRechargeTimer = (20 - pl.maxShield * 2.5) * 60;

            // Spawn green shield shieldburst sparks - Optimized count!
            for (let j = 0; j < 6; j++) {
              const theta = (j / 6) * Math.PI * 2;
              particlesRef.current.push({
                x: pl.x,
                y: pl.y,
                vx: Math.cos(theta) * 3,
                vy: Math.sin(theta) * 3,
                size: 1.5,
                color: '#34d399',
                alpha: 1,
                life: 0,
                maxLife: 12,
              });
            }
          } else {
            // Direct structural damage with scaling! (あえて避けずに被弾することで成長するゲームシステム)
            let bulletDmg = bul.damage || 1;
            // Scale up enemy bullet damage based on wave progress and player level!
            const enemyPowerScale = (1 + (gameStateRef.current.wave - 1) * 0.45) * (1 + (pl.level - 1) * 0.08);
            bulletDmg = Math.max(1, Math.round(bulletDmg * enemyPowerScale));

            pl.hp = Math.max(0, pl.hp - bulletDmg);
            pl.invulnerabilityFrames = 80; // 1.3 seconds frames
            sfx.playPlayerHit();
            gameStateRef.current.screenShake = 12;

            // Crimson hit explosion
            for (let j = 0; j < 15; j++) {
              const theta = (j / 15) * Math.PI * 2;
              particlesRef.current.push({
                x: pl.x,
                y: pl.y,
                vx: Math.cos(theta) * (Math.random() * 3 + 2),
                vy: Math.sin(theta) * (Math.random() * 3 + 2),
                size: 2.5,
                color: '#f87171',
                alpha: 1,
                life: 0,
                maxLife: 25,
              });
            }

            // Guts (食いしばり) and Resurrection (復活) mechanics
            if (pl.hp <= 0) {
              const isLevelMaxRes = pl.level >= 10;
              if (isLevelMaxRes && (!pl.resurrectionCooldown || pl.resurrectionCooldown <= 0)) {
                // MAX Level Resurrection! full HP restoration once every 100 seconds
                pl.hp = pl.maxHp;
                pl.resurrectionCooldown = 6000; // 100 seconds (6000 frames)
                pl.invulnerabilityFrames = 180; // 3 seconds invulnerability
                gameStateRef.current.resurrectTextTimer = 150; // 2.5 seconds warning
                gameStateRef.current.screenShake = 22;

                try {
                  sfx.playUpgrade();
                } catch (e) {}

                // Spectral visual cyan particles explosion
                for (let j = 0; j < 40; j++) {
                  const theta = (j / 40) * Math.PI * 2;
                  const spd = Math.random() * 5 + 3;
                  particlesRef.current.push({
                    x: pl.x,
                    y: pl.y,
                    vx: Math.cos(theta) * spd,
                    vy: Math.sin(theta) * spd,
                    size: 3.5,
                    color: '#06b6d4',
                    alpha: 1,
                    life: 0,
                    maxLife: 45,
                  });
                }
              } else if (!pl.gutsUsed) {
                // One-time clench-teeth Guts clench survival! (Survive with 1 HP)
                pl.hp = 1;
                pl.gutsUsed = true;
                pl.invulnerabilityFrames = 120; // 2 seconds invulnerability
                gameStateRef.current.gutsTextTimer = 150; // 2.5 seconds text warning
                gameStateRef.current.screenShake = 18;

                try {
                  sfx.playShieldAbsorb();
                } catch (e) {}

                // Intense orange explosion
                for (let j = 0; j < 30; j++) {
                  const theta = (j / 30) * Math.PI * 2;
                  const spd = Math.random() * 4 + 2;
                  particlesRef.current.push({
                    x: pl.x,
                    y: pl.y,
                    vx: Math.cos(theta) * spd,
                    vy: Math.sin(theta) * spd,
                    size: 3.0,
                    color: '#f97316',
                    alpha: 1,
                    life: 0,
                    maxLife: 35,
                  });
                }
              } else {
                // Truly dead
                gameStateRef.current.isActive = false;
                sfx.stopBGM();
                onGameOver({
                  score: pl.score,
                  wave: gameStateRef.current.wave,
                  scraps: pl.totalScrapCollected,
                  nearMisses: gameStateRef.current.nearMissCount,
                  bossesKilled: gameStateRef.current.bossKilledCount,
                });
              }
            }
          }
        }
      }
    });

    // -------------------------------- PARTICLES PHYSICS --------------------------------
    particlesRef.current.forEach(part => {
      part.x += part.vx;
      part.y += part.vy;
      part.life++;
      part.alpha = Math.max(0, 1 - part.life / part.maxLife);
    });

    particlesRef.current = particlesRef.current.filter(p => p.life < p.maxLife);

    if (particlesRef.current.length > 60) {
      particlesRef.current = particlesRef.current.slice(-60);
    }

    // Save final state changes up to original state hook
    onUpdatePlayer(() => ({ ...pl }));
  };

  const triggerLevelUp = () => {
    gameStateRef.current.isActive = false;
    onLevelUp();
  };

  // -------------------------------- RENDERING ENGINE (CANVAS DRAWINGS) ----------------
  const renderGame = (ctx: CanvasRenderingContext2D) => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const w = canvas.width / (window.devicePixelRatio || 1);
    const h = canvas.height / (window.devicePixelRatio || 1);

    ctx.clearRect(0, 0, w, h);

    // Save context for screenshake warping translation matrix
    ctx.save();
    if (gameStateRef.current.screenShake > 0) {
      const shakeX = (Math.random() * 2 - 1) * gameStateRef.current.screenShake;
      const shakeY = (Math.random() * 2 - 1) * gameStateRef.current.screenShake;
      ctx.translate(shakeX, shakeY);
    }

    // A) Tech grid overlay backdrop drawing
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.5)';
    ctx.lineWidth = 1;
    const spacing = 45;
    const timeFactor = (performance.now() * 0.05) % spacing;

    // Single unified path for grid lines greatly reduces draw calls (highly optimized!)
    ctx.beginPath();
    // Scrolling vertical lines
    for (let x = 0; x < w; x += spacing) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    // Scrolling horizontal lines giving speed look
    for (let y = timeFactor; y < h; y += spacing) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    // B) Draw Drops Items (Scraps / Heals)
    scrapsRef.current.forEach(scp => {
      ctx.save();
      
      if (scp.type === 'SCRAP') {
        const seed = parseInt(scp.id.slice(-4), 16) || 0;
        const curHue = (seed + performance.now() * 0.15) % 360;
        const scrapCol = `hsl(${curHue}, 100%, 65%)`;

        ctx.fillStyle = scrapCol;
        ctx.beginPath();
        // Diamond shaped core, slightly bigger for supreme visibility
        ctx.moveTo(scp.x, scp.y - scp.radius - 1);
        ctx.lineTo(scp.x + scp.radius + 1, scp.y);
        ctx.lineTo(scp.x, scp.y + scp.radius + 1);
        ctx.lineTo(scp.x - scp.radius - 1, scp.y);
        ctx.closePath();
        ctx.fill();

        // Inner glowing hyper-bright white core
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(scp.x, scp.y - scp.radius * 0.45);
        ctx.lineTo(scp.x + scp.radius * 0.45, scp.y);
        ctx.lineTo(scp.x, scp.y + scp.radius * 0.45);
        ctx.lineTo(scp.x - scp.radius * 0.45, scp.y);
        ctx.closePath();
        ctx.fill();
      } else if (scp.type === 'HEAL') {
        ctx.fillStyle = '#ec4899'; // Heart / Pink canister
        ctx.beginPath();
        // Cross layout
        ctx.rect(scp.x - 2, scp.y - scp.radius, 4, scp.radius * 2);
        ctx.rect(scp.x - scp.radius, scp.y - 2, scp.radius * 2, 4);
        ctx.fill();
      } else if (scp.type === 'SHIELD_REGEN') {
        ctx.fillStyle = '#10b981'; // Emerald cell
        ctx.beginPath();
        ctx.arc(scp.x, scp.y, scp.radius, 0, Math.PI * 2);
        ctx.fill();
        // white center core icon
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(scp.x, scp.y, scp.radius * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      
      ctx.restore();
    });

    // C) Draw Bullets
    bulletsRef.current.forEach(bul => {
      ctx.save();

      if (bul.type === 'BOSS_BEAM') {
        const angle = bul.angle || 0;
        const beamX = bul.x + Math.cos(angle) * (bul.length || 1000);
        const beamY = bul.y + Math.sin(angle) * (bul.length || 1000);

        if (bul.id === 'BOSS_TARGET_BEAM') {
          // REMOVED: Do not draw target indicators (効果のタゲ表示を削除)
        } else {
          ctx.strokeStyle = bul.color;
          ctx.lineWidth = bul.radius * 2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(bul.x, bul.y);
          ctx.lineTo(beamX, beamY);
          ctx.stroke();
        }
      } else {
        if (bul.isLifeBullet) {
          // Beautiful pulse heart shape for LIFE BULLET
          const pulse = 1 + Math.sin(performance.now() * 0.015) * 0.08;
          const r = bul.radius * pulse;
          
          ctx.fillStyle = '#ff1155'; // Vibrant ruby pink
          ctx.shadowBlur = 12;
          ctx.shadowColor = '#f43f5e';
          ctx.beginPath();
          ctx.moveTo(bul.x, bul.y - r * 0.4);
          ctx.bezierCurveTo(bul.x - r * 0.7, bul.y - r * 1.1, bul.x - r * 1.2, bul.y - r * 0.4, bul.x, bul.y + r);
          ctx.bezierCurveTo(bul.x + r * 1.2, bul.y - r * 0.4, bul.x + r * 0.7, bul.y - r * 1.1, bul.x, bul.y - r * 0.4);
          ctx.fill();
        } else {
          // Fast flat circular bullet rendering
          ctx.fillStyle = bul.color;
          ctx.beginPath();
          ctx.arc(bul.x, bul.y, bul.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    });

    // D) Draw Enemies
    enemiesRef.current.forEach(en => {
      ctx.save();

      if (en.isBoss) {
        if (en.subType === 'MINI_CORE') {
          // Sleek spinning diamond core modules for splitting boss pieces
          const rot = (performance.now() * 0.004) % (Math.PI * 2);
          ctx.translate(en.x, en.y);
          ctx.rotate(rot);

          ctx.fillStyle = en.color;
          ctx.beginPath();
          ctx.moveTo(0, -en.height / 2);
          ctx.lineTo(en.width / 2, 0);
          ctx.lineTo(0, en.height / 2);
          ctx.lineTo(-en.width / 2, 0);
          ctx.closePath();
          ctx.fill();

          // inner power core ring
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(0, 0, 8, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = en.color;
          ctx.beginPath();
          ctx.arc(0, 0, 4, 0, Math.PI * 2);
          ctx.fill();
        } else if (en.subType === 'ELITE_MINION') {
          // Render larger, glowing versions of the 4 basic types (Scout, Fighter, Bomber, Spiraler)
          ctx.fillStyle = en.color;
          ctx.beginPath();

          if (en.patternIndex === 0) {
            // SCOUT shape but enhanced size
            ctx.moveTo(en.x, en.y + en.height * 0.6);
            ctx.lineTo(en.x + en.width * 0.65, en.y - en.height * 0.6);
            ctx.lineTo(en.x - en.width * 0.65, en.y - en.height * 0.6);
          } else if (en.patternIndex === 1) {
            // FIGHTER shape but enhanced size
            ctx.moveTo(en.x, en.y - en.height * 0.4);
            ctx.lineTo(en.x + en.width * 0.65, en.y + en.height * 0.6);
            ctx.lineTo(en.x + en.width * 0.45, en.y - en.height * 0.6);
            ctx.lineTo(en.x - en.width * 0.45, en.y - en.height * 0.6);
            ctx.lineTo(en.x - en.width * 0.65, en.y + en.height * 0.6);
          } else if (en.patternIndex === 2) {
            // BOMBER shape but enhanced size
            ctx.moveTo(en.x, en.y - en.height * 0.6);
            ctx.lineTo(en.x + en.width * 0.6, en.y - en.height * 0.3);
            ctx.lineTo(en.x + en.width * 0.6, en.y + en.height * 0.6);
            ctx.lineTo(en.x - en.width * 0.6, en.y + en.height * 0.6);
            ctx.lineTo(en.x - en.width * 0.6, en.y - en.height * 0.3);
          } else if (en.patternIndex === 3) {
            // SPIRALER shape but enhanced size
            ctx.arc(en.x, en.y, en.width * 0.6, 0, Math.PI * 2);
          }

          ctx.closePath();
          ctx.fill();

          // High-tech glowing core indicators of elite minions
          const corePulse = Math.sin(performance.now() * 0.015) * 1.5;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(en.x, en.y, 5 + corePulse, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = en.color;
          ctx.beginPath();
          ctx.arc(en.x, en.y, 2.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (en.subType === 'WORLD_DARKNESS') {
          // 最終極限：世界の闇 ー万物の終焉ー (とても巨大で黒い闇のラスボス)
          ctx.fillStyle = '#05050a'; // Pure black obsidian
          ctx.strokeStyle = '#f43f5e'; // Neon Rose edge of love clashing with darkness
          ctx.lineWidth = 4;

          ctx.beginPath();
          ctx.moveTo(en.x, en.y - en.height / 2);
          ctx.lineTo(en.x + en.width / 2, en.y - en.height * 0.15);
          ctx.lineTo(en.x + en.width * 0.4, en.y + en.height * 0.25);
          ctx.lineTo(en.x + en.width * 0.15, en.y + en.height / 2);
          ctx.lineTo(en.x - en.width * 0.15, en.y + en.height / 2);
          ctx.lineTo(en.x - en.width * 0.4, en.y + en.height * 0.25);
          ctx.lineTo(en.x - en.width / 2, en.y - en.height * 0.15);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Pulsing dark aura nodes orbiting
          const rot = (performance.now() * 0.002) % (Math.PI * 2);
          for (let i = 0; i < 6; i++) {
            const angle = rot + (i * Math.PI / 3);
            const ox = en.x + Math.cos(angle) * (en.width * 0.65);
            const oy = en.y + Math.sin(angle) * (en.height * 0.65);
            ctx.fillStyle = '#0f0f13';
            ctx.strokeStyle = '#a855f7';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(ox, oy, 13, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            // Heart inside the dark system
            ctx.fillStyle = '#f43f5e';
            ctx.font = '11px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('♥', ox, oy);
          }

          // Glowing heart core of struggle representing love clashing with system darkness
          const coreSize = 25;
          const pulse = Math.sin(performance.now() * 0.008) * 3;
          ctx.fillStyle = '#1c1917';
          ctx.beginPath();
          ctx.arc(en.x, en.y, coreSize + pulse, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#f43f5e';
          ctx.font = '24px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('💖', en.x, en.y);

          // If boss is immune (first 20 seconds) - Draw giant rotating barrier shields
          const elapsed = performance.now() - (en.spawnTime || 0);
          const remaining = Math.max(0, 20 - Math.floor(elapsed / 1000));
          if (remaining > 0) {
            ctx.strokeStyle = `rgba(244, 63, 94, ${0.45 + Math.sin(performance.now() * 0.009) * 0.2})`;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(en.x, en.y, en.width * 0.82, 0, Math.PI * 2);
            ctx.stroke();

            ctx.setLineDash([10, 15]);
            ctx.strokeStyle = '#a855f7';
            ctx.beginPath();
            ctx.arc(en.x, en.y, en.width * 0.88, -performance.now() * 0.0012, Math.PI * 2 - performance.now() * 0.0012);
            ctx.stroke();
            ctx.setLineDash([]); // Reset
          }
        } else {
          // Massive sci-fi boss spaceship
          ctx.fillStyle = en.color;
          ctx.beginPath();
          ctx.moveTo(en.x, en.y - en.height / 2);
          ctx.lineTo(en.x + en.width / 2, en.y - en.height / 3);
          ctx.lineTo(en.x + en.width * 0.4, en.y + en.height * 0.3);
          ctx.lineTo(en.x + en.width * 0.15, en.y + en.height / 2);
          ctx.lineTo(en.x - en.width * 0.15, en.y + en.height / 2);
          ctx.lineTo(en.x - en.width * 0.4, en.y + en.height * 0.3);
          ctx.lineTo(en.x - en.width / 2, en.y - en.height / 3);
          ctx.closePath();
          ctx.fill();

          // Glowing Core Reactors - Removed heavy Canvas shadow effects for peak 60FPS
          const coreSize = 10;
          const timePulse = Math.sin(performance.now() * 0.01) * 2;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(en.x, en.y, coreSize + timePulse, 0, Math.PI * 2);
          ctx.fill();
          
          ctx.fillStyle = '#06b6d4';
          ctx.beginPath();
          ctx.arc(en.x, en.y, (coreSize + timePulse) * 0.6, 0, Math.PI * 2);
          ctx.fill();

          // Left Reactor wing glows
          ctx.fillStyle = '#f43f5e';
          ctx.beginPath();
          ctx.arc(en.x - en.width * 0.3, en.y - en.height * 0.1, 4, 0, Math.PI * 2);
          ctx.arc(en.x + en.width * 0.3, en.y - en.height * 0.1, 4, 0, Math.PI * 2);
          ctx.fill();

          // Converging alert rings highlighting laser charging actions
          // REMOVED (効果のタゲ表示を削除)
        }
      } else {
        // Standard spaceships drawings
        ctx.fillStyle = en.color;
        ctx.beginPath();

        if (en.type === 'SCOUT') {
          // Sharp delta arrow wing facing down
          ctx.moveTo(en.x, en.y + en.height/2);
          ctx.lineTo(en.x + en.width/2, en.y - en.height/2);
          ctx.lineTo(en.x - en.width/2, en.y - en.height/2);
        } else if (en.type === 'FIGHTER') {
          // Double wing tie-fighter style
          ctx.moveTo(en.x, en.y - en.height/3);
          ctx.lineTo(en.x + en.width/2, en.y + en.height/2);
          ctx.lineTo(en.x + en.width/3, en.y - en.height/2);
          ctx.lineTo(en.x - en.width/3, en.y - en.height/2);
          ctx.lineTo(en.x - en.width/2, en.y + en.height/2);
        } else if (en.type === 'SPIRALER') {
          // Octagonal swirl shield ship
          ctx.beginPath();
          ctx.arc(en.x, en.y, en.width / 2, 0, Math.PI * 2);
        } else if (en.type === 'BOMBER') {
          // Hexagonal tank layout
          ctx.moveTo(en.x, en.y - en.height/2);
          ctx.lineTo(en.x + en.width/2, en.y - en.height/4);
          ctx.lineTo(en.x + en.width/2, en.y + en.height/2);
          ctx.lineTo(en.x - en.width/2, en.y + en.height/2);
          ctx.lineTo(en.x - en.width/2, en.y - en.height/4);
        }

        ctx.closePath();
        ctx.fill();

        // Tiny eye indicators
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(en.x - 3, en.y + 1, 1.5, 0, Math.PI * 2);
        ctx.arc(en.x + 3, en.y + 1, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Small Health segment indicators above boss / heavy fighters
      if (en.hp < en.maxHp && !en.isBoss) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(en.x - 12, en.y - en.height/2 - 6, 24, 3);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(en.x - 12, en.y - en.height/2 - 6, 24 * (en.hp / en.maxHp), 3);
      }

      ctx.restore();
    });

    // E) Draw Player Spaceship
    const pl = playerRef.current;
    ctx.save();
    
    // Flickering indicator when invulnerable

    const isVisible = pl.invulnerabilityFrames === 0 || Math.floor(pl.invulnerabilityFrames / 4) % 2 === 0;

    if (isVisible) {
      // Sleek triangular starfighter geometry looking upwards
      ctx.fillStyle = '#06b6d4';
      ctx.beginPath();
      ctx.moveTo(pl.x, pl.y - pl.radius - 4); // sharp nose tip
      ctx.lineTo(pl.x + pl.radius, pl.y + pl.radius); // right wing tip
      ctx.lineTo(pl.x + pl.radius * 0.4, pl.y + pl.radius * 0.5); // base indent
      ctx.lineTo(pl.x - pl.radius * 0.4, pl.y + pl.radius * 0.5); // base indent
      ctx.lineTo(pl.x - pl.radius, pl.y + pl.radius); // left wing tip
      ctx.closePath();
      ctx.fill();

      // Glowing thruster engine trial
      ctx.fillStyle = Math.random() > 0.5 ? '#f43f5e' : '#fb923c';
      ctx.beginPath();
      ctx.moveTo(pl.x - 3, pl.y + pl.radius * 0.6);
      ctx.lineTo(pl.x + 3, pl.y + pl.radius * 0.6);
      ctx.lineTo(pl.x, pl.y + pl.radius * 1.3);
      ctx.closePath();
      ctx.fill();

      // High-Contrast cockpit glass
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(pl.x, pl.y - 4);
      ctx.lineTo(pl.x + 3, pl.y + 2);
      ctx.lineTo(pl.x - 3, pl.y + 2);
      ctx.closePath();
      ctx.fill();

      // Draw Aegis protective shield ring if available to players
      if (pl.maxShield > 0 && pl.shield > 0) {
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.65)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(pl.x, pl.y, pl.radius + 8, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Draw Time Slow visual distortion zone when slowmo is active
      if (gameStateRef.current.slowmoActive) {
        ctx.strokeStyle = 'rgba(99, 102, 241, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(pl.x, pl.y, 160, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();

    // F) Draw Particles - Highly optimized batch drawing with superfast fillRect!
    ctx.save();
    particlesRef.current.forEach(part => {
      ctx.globalAlpha = part.alpha;
      ctx.fillStyle = part.color;
      ctx.fillRect(part.x - part.size / 2, part.y - part.size / 2, part.size, part.size);
    });
    ctx.restore();

    // G) UI / Score overlay printed visually on canvas (Near-Miss messages)
    // We print a small text overlay with near-miss count or warnings
    if (gameStateRef.current.bossWarning) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f43f5e';
      ctx.font = 'bold 16px "Space Grotesk", sans-serif';
      
      const blink = Math.floor(performance.now() / 200) % 2 === 0;
      if (blink) {
        ctx.fillText('◀ WARNING: ENEMY MASSIVE BOSS DETECTED ▶', w / 2, h / 2 - 40);
      }
      ctx.font = '10px monospace';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText('オーヴァーロード級戦艦が上空より突入します', w / 2, h / 2 - 20);
      ctx.restore();
    }

    if (gameStateRef.current.twinRageTextTimer > 0) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f43f5e';
      ctx.font = 'bold 18px "Space Grotesk", sans-serif';
      
      const blink = Math.floor(performance.now() / 150) % 2 === 0;
      if (blink) {
        ctx.fillText('★ ツインレイジ：極限暴走状態 ★', w / 2, h / 2 - 80);
      }
      ctx.font = '10px monospace';
      ctx.fillStyle = '#fb7185';
      ctx.fillText('相方が撃破され残されたコアが暴走！攻撃が極限強化されました！', w / 2, h / 2 - 55);
      ctx.restore();
    }

    if (gameStateRef.current.gutsTextTimer > 0) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f97316';
      ctx.font = 'bold 20px "Space Grotesk", sans-serif';
      ctx.fillText('💥 限界突破：食いしばり！ 💥', w / 2, h / 2 - 120);
      ctx.font = '11px monospace';
      ctx.fillStyle = '#fdba74';
      ctx.fillText('致命傷を踏みとどまった！コア無敵同調：エネルギーチャージ中', w / 2, h / 2 - 95);
      ctx.restore();
    }

    if (gameStateRef.current.resurrectTextTimer > 0) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 20px "Space Grotesk", sans-serif';
      ctx.fillText('🛡️ 再起動：システムフルリカバリー！ 🛡️', w / 2, h / 2 - 120);
      ctx.font = '11px monospace';
      ctx.fillStyle = '#22d3ee';
      ctx.fillText('レベルマックス覚醒：命の炉が完全に再起動した！', w / 2, h / 2 - 95);
      ctx.restore();
    }

    ctx.restore(); // Restore shaking
  };

  return (
    <div className="relative w-full h-full flex flex-col justify-between select-none">
      {/* 0. Darkness shield alert top indicator */}
      {darknessShieldTime !== null && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 bg-slate-950/90 border border-pink-500/50 px-4 py-2 rounded-lg shadow-xl backdrop-blur-md z-30 w-[90%] text-center pointer-events-none">
          {darknessShieldTime > 0 ? (
            <div className="flex items-center justify-between gap-3">
              <span className="text-[10px] font-mono tracking-wider font-extrabold text-pink-400 animate-pulse uppercase">
                🛡️ 世界の闇の結界（無敵状態）
              </span>
              <span className="text-xs font-black font-mono text-pink-500 animate-bounce">
                耐え抜け: {darknessShieldTime}秒
              </span>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <span className="text-[10px] font-mono tracking-wider font-extrabold text-emerald-400 uppercase animate-pulse">
                💖 結界消滅！愛の反撃チャンス！
              </span>
              <span className="text-xs font-mono font-black text-emerald-400 animate-bounce">
                ATTACK ALLOWED!
              </span>
            </div>
          )}
        </div>
      )}

      {/* 1. Header indicators dashboard overlay */}
      <div className="absolute top-4 left-4 right-4 flex items-center justify-between z-20 pointer-events-none">
        {/* Left health, level indicators */}
        <div className="flex flex-col gap-1.5 bg-slate-950/80 px-3 py-2 rounded-lg border border-slate-900 shadow-md backdrop-blur">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] uppercase font-mono tracking-wider text-slate-500 font-extrabold">HULL SHIELD:</span>
            <div className="flex gap-0.5">
              {Array.from({ length: player.maxHp }).map((_, i) => (
                <div
                  key={i}
                  className={`xs:w-3.5 xs:h-2 h-1.5 w-2 flex-grow rounded-sm border ${
                    i < player.hp 
                      ? 'bg-rose-500 border-rose-400' 
                      : 'bg-slate-900 border-slate-950'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Level progress bar */}
          <div className="flex items-center gap-2">
            <span className="text-[9px] font-mono font-bold text-cyan-400">LV.{player.level}</span>
            <div className="h-1.5 w-24 bg-slate-900 rounded-sm overflow-hidden border border-slate-950">
              <div className="h-full bg-cyan-400 transition-all duration-300" style={{ width: `${(player.xp / player.xpNeeded) * 100}%` }}></div>
            </div>
            <span className="text-[8px] font-mono text-slate-500">{player.xp}/{player.xpNeeded}</span>
          </div>

          {/* Guts & Resurrection Status Indicators */}
          <div className="flex flex-col gap-1 mt-1 border-t border-slate-900/80 pt-1.5 text-[9px] font-mono">
            {/* Guts Status */}
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-slate-500 text-[8px] uppercase font-bold">GUTS (食いしばり):</span>
              {player.gutsUsed ? (
                <span className="text-rose-500 font-bold bg-rose-950/40 px-1 rounded text-[8px]">USED (発動済)</span>
              ) : (
                <span className="text-orange-400 font-bold bg-orange-950/40 px-1 rounded text-[8px] animate-pulse">READY (生存可能)</span>
              )}
            </div>

            {/* Resurrection Status */}
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-slate-500 text-[8px] uppercase font-bold">RESURRECT (復活):</span>
              {player.level < 10 ? (
                <span className="text-slate-600 bg-slate-900/60 px-1 rounded text-[8px]">LOCK (LV.10開放)</span>
              ) : player.resurrectionCooldown && player.resurrectionCooldown > 0 ? (
                <span className="text-amber-500 font-bold bg-amber-950/40 px-1 rounded text-[8px]">
                  {Math.ceil(player.resurrectionCooldown / 60)}s
                </span>
              ) : (
                <span className="text-cyan-400 font-bold bg-cyan-950/40 px-1 rounded text-[8px] animate-pulse">⚡ READY</span>
              )}
            </div>
          </div>

          {/* Aegis charging cell */}
          {player.maxShield > 0 && (
            <div className="flex items-center gap-2 text-[9px] font-mono text-emerald-400">
              <Shield className="w-3 h-3 text-emerald-400" />
              <span>BARRIER: {player.shield}/{player.maxShield}</span>
              {player.shield < player.maxShield && (
                <span className="text-[8px] text-slate-500 animate-pulse">RECHARGING</span>
              )}
            </div>
          )}
        </div>

        {/* Right Stage and Scoring stats */}
        <div className="flex flex-col items-end gap-1 bg-slate-950/80 px-4 py-2 rounded-lg border border-slate-900 shadow-md backdrop-blur">
          <div className="text-[10px] font-mono text-slate-500">
            WAVE <span className="text-white font-black text-xs">#{wave}</span>
          </div>
          
          <div className="text-sm font-mono font-black text-amber-400">
            {player.score.toLocaleString()} <span className="text-[8px] text-slate-400 font-normal">pts</span>
          </div>

          <div className="flex items-center gap-1">
            <span className="text-[8px] font-mono text-slate-400 uppercase">SCRAP: </span>
            <span className="text-xs font-mono font-bold text-amber-500">{player.scrap}</span>
          </div>
        </div>
      </div>

      {/* 2. Canvas Core element */}
      <div ref={containerRef} className="absolute inset-0 w-full h-full bg-[#020617] cursor-crosshair overflow-hidden border border-slate-900/60 rounded-2xl shadow-inner z-0">
        <canvas ref={canvasRef} className="block" />
      </div>

      {/* 3. Bottom Dashboard Overlay panel */}
      <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between pointer-events-none z-20">
        {/* Slowmo charging indicator fuel meter (Left) */}
        {player.slowmoLevel > 0 ? (
          <div className="flex flex-col gap-1 bg-slate-950/80 p-2.5 rounded-lg border border-slate-900 shadow-md backdrop-blur">
            <span className="text-[8px] uppercase tracking-wider text-indigo-400 font-mono font-black flex items-center gap-1">
              <Zap className="w-3 h-3 text-indigo-400 animate-pulse" /> Chronos DRIVE
            </span>
            <div className="flex items-center gap-2">
              <div className="h-2.5 w-24 bg-slate-900 border border-slate-950 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-100 ${
                    slowmoPercent >= 100 
                      ? 'bg-indigo-400 shadow-[0_0_8px_rgba(129,140,248,0.6)] animate-pulse' 
                      : slowmoPercent >= 20 ? 'bg-indigo-500' : 'bg-slate-700'
                  }`}
                  style={{ width: `${slowmoPercent}%` }}
                ></div>
              </div>

              {/* Space click key helper */}
              <button
                onClick={triggerSlowMotion}
                className={`pointer-events-auto px-2 py-0.5 rounded text-[8px] font-mono font-black border transition ${
                  slowmoPercent >= 20 
                    ? 'bg-indigo-600 border-indigo-400 text-white cursor-pointer active:scale-90 hover:bg-indigo-505' 
                    : 'bg-slate-900 border-slate-800 text-slate-600 cursor-not-allowed'
                }`}
              >
                SPACE
              </button>
            </div>
          </div>
        ) : (
          <div></div>
        )}

        {/* Level Timer / Clean stage percentage (Right) */}
        {bossHpPercent === null ? (
          <div className="bg-slate-950/80 p-2 rounded-lg border border-slate-900 font-mono text-[9px] text-slate-400 backdrop-blur">
            WAVE CLEANING: <span className="text-white font-bold">{Math.round(stageProgress * 100)}%</span>
          </div>
        ) : (
          <div className="w-48 bg-slate-950/90 border border-slate-900 p-2.5 rounded-lg shadow-xl backdrop-blur">
            <span className="text-[8px] font-mono text-rose-500 font-bold block truncate">{bossActiveName}</span>
            <div className="h-2 w-full bg-slate-900 border border-slate-950 rounded-sm overflow-hidden mt-1">
              <div className="h-full bg-rose-600 transition-all duration-100" style={{ width: `${bossHpPercent}%` }}></div>
            </div>
            {darknessShieldTime !== null && darknessShieldTime > 0 ? (
              <span className="text-[8px] font-mono text-pink-400 text-right block mt-0.5 animate-pulse font-bold">
                闇の結界 活性化中 ({darknessShieldTime}秒)
              </span>
            ) : (
              <span className="text-[8px] font-mono text-slate-500 text-right block mt-0.5">BOSS HULL: {bossHpPercent}%</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

GameCanvas.displayName = 'GameCanvas';
export default GameCanvas;
