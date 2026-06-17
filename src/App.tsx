/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import TitleScreen from './components/TitleScreen';
import UpgradeScreen from './components/UpgradeScreen';
import GameOverScreen from './components/GameOverScreen';
import GameCanvas, { GameCanvasHandle } from './components/GameCanvas';
import { PlayerState, GamePhase, ControlType } from './types';
import sfx from './audio';
import { Volume2, VolumeX, Shield, CircleAlert, Sparkles, Trophy, HelpCircle, X } from 'lucide-react';

const createInitialPlayerState = (): PlayerState => ({
  x: 0,
  y: 0,
  radius: 10, // Small hitbox, high playability!
  speed: 4.2,
  hp: 4,
  maxHp: 4,
  shield: 0,
  maxShield: 0,
  shieldRechargeTimer: 0,
  score: 0,
  scrap: 0,
  totalScrapCollected: 0,
  level: 1,
  xp: 0,
  xpNeeded: 8,
  fireRateLevel: 1,
  bulletCountLevel: 1,
  homingLevel: 0,
  damageLevel: 1,
  lifeBulletLevel: 1,
  magnetLevel: 0,
  slowmoLevel: 0,
  slowmoMax: 100,
  slowmoCharge: 0,
  timeSlowed: false,
  invulnerabilityFrames: 0,
  lastShotTime: 0,
  lastMissTime: 0,
  gutsUsed: false,
  resurrectionCooldown: 0,
});

export default function App() {
  const [phase, setPhase] = useState<GamePhase>('TITLE');
  const [controlType, setControlType] = useState<ControlType>('MOUSE');
  const [difficulty, setDifficulty] = useState<'EASY' | 'NORMAL' | 'HARD'>('NORMAL');
  
  const [player, setPlayer] = useState<PlayerState>(createInitialPlayerState());
  const [wave, setWave] = useState(1);
  const [isMuted, setIsMuted] = useState(sfx.getMuted());
  const [showHowToPlay, setShowHowToPlay] = useState(false);

  // Local persistent high scores
  const [highScore, setHighScore] = useState(0);
  const [highestWave, setHighestWave] = useState(1);

  const [gameOverStats, setGameOverStats] = useState({
    score: 0,
    wave: 1,
    scraps: 0,
    nearMisses: 0,
    bossesKilled: 0,
    isVictory: false,
  });

  const canvasRef = useRef<GameCanvasHandle>(null);

  // Retrieve score records on load
  useEffect(() => {
    const storageKey = `bullet_dodge_scores_${difficulty.toLowerCase()}`;
    const rawScores = localStorage.getItem(storageKey);
    if (rawScores) {
      try {
        const parsed = JSON.parse(rawScores);
        if (parsed && parsed.length > 0) {
          setHighScore(parsed[0].score);
          // Find max wave reached
          const maxWave = Math.max(...parsed.map((p: any) => p.wave));
          setHighestWave(maxWave);
        }
      } catch (e) {}
    } else {
      setHighScore(0);
      setHighestWave(1);
    }
  }, [difficulty, phase]);

  const handleStartGame = (selectedControl: ControlType, selectedDiff: 'EASY' | 'NORMAL' | 'HARD') => {
    setControlType(selectedControl);
    setDifficulty(selectedDiff);

    // Initialize difficulty factors
    const defaultPlayer = createInitialPlayerState();
    if (selectedDiff === 'EASY') {
      defaultPlayer.maxHp = 6;
      defaultPlayer.hp = 6;
      defaultPlayer.maxShield = 0;
      defaultPlayer.shield = 0;
      defaultPlayer.speed = 4.8;
      defaultPlayer.xpNeeded = 5; // level up even faster
    } else if (selectedDiff === 'HARD') {
      defaultPlayer.maxHp = 3;
      defaultPlayer.hp = 3;
      defaultPlayer.maxShield = 0;
      defaultPlayer.shield = 0;
      defaultPlayer.speed = 3.8;
      defaultPlayer.xpNeeded = 12; // harder difficulty threshold
    }

    setPlayer(defaultPlayer);
    setWave(1);
    setPhase('PLAYING');

    // Trigger dynamic Synth background soundtrack
    sfx.startBGM();

    if (canvasRef.current) {
      canvasRef.current.resetGame();
    }
  };

  const handleLevelUp = () => {
    setPhase('UPGRADE');
  };

  const handleSelectUpgrade = (upgradeId: string) => {
    setPlayer(prev => {
      const next = { ...prev };
      
      switch (upgradeId) {
        case 'FIRE_RATE':
          next.fireRateLevel = Math.min(10, next.fireRateLevel + 1);
          break;
        case 'SPREAD':
          next.bulletCountLevel = Math.min(5, next.bulletCountLevel + 1);
          break;
        case 'HOMING':
          next.homingLevel = Math.min(5, next.homingLevel + 1);
          break;
        case 'DAMAGE':
          next.damageLevel = Math.min(12, next.damageLevel + 1);
          break;
        case 'LIFE_BULLET':
          next.lifeBulletLevel = Math.min(10, next.lifeBulletLevel + 1);
          break;
        case 'AEGIS':
          next.maxShield = Math.min(5, next.maxShield + 1);
          next.shield = next.maxShield;
          next.shieldRechargeTimer = 0; // immediate recharge
          break;
        case 'MAGNET':
          next.magnetLevel = Math.min(5, next.magnetLevel + 1);
          break;
        case 'CHRONOS':
          next.slowmoLevel = Math.min(5, next.slowmoLevel + 1);
          next.slowmoCharge = 100; // full charge
          break;
        case 'HULL_UP':
          next.maxHp = next.maxHp + 1;
          const restoredHp = Math.round(next.maxHp * 0.5);
          next.hp = Math.min(next.maxHp, next.hp + restoredHp);
          break;
        default:
          break;
      }

      return next;
    });

    // Resume playing back the action
    setPhase('PLAYING');
    sfx.startBGM();
  };

  const handleGameOver = (stats: { score: number; wave: number; scraps: number; nearMisses: number; bossesKilled: number; isVictory?: boolean }) => {
    setGameOverStats({
      score: stats.score,
      wave: stats.wave,
      scraps: stats.scraps,
      nearMisses: stats.nearMisses,
      bossesKilled: stats.bossesKilled,
      isVictory: stats.isVictory || false,
    });
    setPhase('GAMEOVER');
  };

  const handleRestart = () => {
    handleStartGame(controlType, difficulty);
  };

  const handleHome = () => {
    setPhase('TITLE');
    sfx.stopBGM();
  };

  const handleMuteToggle = () => {
    const muted = sfx.toggleMute();
    setIsMuted(muted);
  };

  return (
    <div className="relative w-screen h-screen flex items-center justify-center bg-slate-950 overflow-hidden text-white font-sans antialiased select-none">
      {/* Absolute ambient grid wallpaper decoration in background */}
      <div className="absolute inset-0 bg-[#020617] bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(120,119,198,0.18),rgba(255,255,255,0))]"></div>

      {/* Main Arcade Simulator Framing Enclosure (Standard Portrait Game Cabinet Ratio) */}
      <div className="relative w-full h-full max-w-lg md:max-h-[920px] md:h-[95vh] md:rounded-2xl md:border border-slate-900 md:shadow-[0_0_50px_rgba(6,182,212,0.15)] flex flex-col justify-between overflow-hidden bg-slate-950 animate-fade-in shadow-2xl">
        
        {/* Inner header frame detailing current status */}
        <div className="absolute top-0 inset-x-0 h-10 bg-slate-950/80 border-b border-slate-900/60 z-30 flex items-center justify-between px-4 backdrop-blur">
          <div className="flex items-center gap-1.5 opacity-70">
            <Shield className="w-4 h-4 text-cyan-400 rotate-12" />
            <span className="text-[10px] font-mono tracking-widest text-cyan-400 font-bold uppercase">EVASION SYSTEM ACTIVE</span>
          </div>

          <div className="flex items-center gap-3">
            <button 
              onClick={() => { sfx.playLaser(1.1); setShowHowToPlay(true); }}
              className="pointer-events-auto text-[10px] font-mono text-slate-400 hover:text-white cursor-pointer transition flex items-center gap-1"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              ヘルプ
            </button>

            <button
              onClick={handleMuteToggle}
              className="pointer-events-auto text-slate-500 hover:text-cyan-400 transition cursor-pointer flex items-center justify-center"
              id="sound-indicator"
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-red-500" /> : <Volume2 className="w-4 h-4 text-cyan-500" />}
            </button>
          </div>
        </div>

        {/* Content Screens switcher */}
        <div className="relative flex-1 w-full h-full pt-10">
          
          {/* Main game loop canvas active at all stages to maintain background scrolling loops */}
          <div className={`w-full h-full transition-opacity duration-300 ${phase === 'PLAYING' ? 'opacity-100' : 'opacity-20 pointer-events-none'}`}>
            <GameCanvas
              ref={canvasRef}
              controlType={controlType}
              difficulty={difficulty}
              player={player}
              onUpdatePlayer={setPlayer}
              onLevelUp={handleLevelUp}
              onGameOver={handleGameOver}
              wave={wave}
              setWave={setWave}
              activePhase={phase}
            />
          </div>

          {/* Overlays on different stages */}
          {phase === 'TITLE' && (
            <TitleScreen
              onStartGame={handleStartGame}
              highScore={highScore}
              highestWave={highestWave}
            />
          )}

          {phase === 'UPGRADE' && (
            <UpgradeScreen
              player={player}
              onSelectUpgrade={handleSelectUpgrade}
              wave={wave}
            />
          )}

          {phase === 'GAMEOVER' && (
            <GameOverScreen
              score={gameOverStats.score}
              wave={gameOverStats.wave}
              scraps={gameOverStats.scraps}
              nearMisses={gameOverStats.nearMisses}
              bossesKilled={gameOverStats.bossesKilled}
              difficulty={difficulty}
              onRestart={handleRestart}
              onHome={handleHome}
              isVictory={gameOverStats.isVictory}
            />
          )}
        </div>

        {/* Dynamic Scanline aesthetic border bottom rim */}
        <div className="h-1 bg-gradient-to-r from-cyan-500 via-purple-500 to-pink-500 opacity-60 z-30"></div>
      </div>

      {/* How To Play Help Dialog Popup */}
      {showHowToPlay && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50 animate-fade-in backdrop-blur-sm">
          <div className="bg-slate-950 border border-slate-900 rounded-2xl w-full max-w-sm p-6 relative font-sans shadow-2xl text-slate-300 space-y-4">
            <button 
              onClick={() => { sfx.playLaser(0.8); setShowHowToPlay(false); }}
              className="absolute top-4 right-4 text-slate-500 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="border-b border-slate-900 pb-2">
              <h3 className="text-sm font-mono tracking-widest text-cyan-400 font-extrabold uppercase">
                🚀 BULLET AVOIDANCE DIRECTIVE
              </h3>
              <p className="text-xs text-slate-500 font-mono mt-0.5">操縦ライセンス・トレーニングマニュアル</p>
            </div>

            <div className="space-y-3.5 text-xs text-left">
              <div className="space-y-1">
                <span className="font-bold text-white block">🕹️ 基本操縦方法</span>
                <p className="leading-relaxed">
                  タイトル画面で選択した方式（マウス追従、キーボード矢印/WASD、タッチスライド）で自機を動かします。
                  キャノンは常に<strong>全自動でオートファイヤ</strong>されるため、回避に専念してください！
                </p>
              </div>

              <div className="space-y-1">
                <span className="font-bold text-white block">🔮 アイテム回収 & レベルアップ</span>
                <p className="leading-relaxed">
                  敵を撃破した際や、大ボス撃破時に出現する黄色い「ナノスクラップ」を回収すると、経験値(XP)を獲得してレベルアップします。
                  レベルが上がると、3枚の強化モジュールから好きな性能を1つ選択して自機をパワーアップできます！
                </p>
              </div>

              <div className="space-y-1">
                <span className="font-bold text-white block">⏳ 時間調律 (クロノス・ドライブ)</span>
                <p className="leading-relaxed">
                  クロノス強化を施している場合、<strong>スペースキー(または画面のSPACEボタン)</strong>を押すことでスローモーションを発動！
                  敵弾が極限まで遅くなり、狭い弾幕をくぐり抜けるチャンスが生まれます。
                </p>
              </div>

              <div className="space-y-1">
                <span className="font-bold text-white block text-amber-400">⚡ ニアミス・システム (高得点の秘訣！)</span>
                <p className="leading-relaxed">
                  弾丸の極限近く（判定衝突の寸前）に踏みとどまると、「ニアミス」が発生。
                  ボーナスポイントが入るほか、スローモーションを駆動するクロノスゲージが<strong>急激にフル回復</strong>します！
                </p>
              </div>
            </div>

            <button 
              onClick={() => { sfx.playLaser(0.8); setShowHowToPlay(false); }}
              className="w-full py-2 bg-slate-900 hover:bg-slate-800 border border-slate-800 text-cyan-400 font-mono text-xs tracking-wider rounded-lg transition font-extrabold cursor-pointer"
            >
              マニュアルを了解
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
