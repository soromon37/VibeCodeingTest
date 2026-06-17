/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { Sparkles, Shield, Cpu, Activity, Zap, Layers, RefreshCw, Star, Heart, Target } from 'lucide-react';
import { PlayerState } from '../types';
import sfx from '../audio';

interface UpgradeOption {
  id: string;
  name: string;
  description: string;
  details: string;
  icon: string | React.ReactNode;
  level: number;
  maxLevel: number;
  color: string;
  shadowColor: string;
}

interface UpgradeScreenProps {
  player: PlayerState;
  onSelectUpgrade: (upgradeId: string) => void;
  wave: number;
}

export default function UpgradeScreen({ player, onSelectUpgrade, wave }: UpgradeScreenProps) {
  // We dynamically build the list of upgrade paths based on the player's current levels
  const availableUpgrades = useMemo<UpgradeOption[]>(() => {
    return [
      {
        id: 'FIRE_RATE',
        name: '高次元高速射撃サーボ',
        description: '弾幕の連射サイクルを劇的に加速させ、DPS（秒間ダメージ）を引き上げます。',
        details: `連射強化: Lv. ${player.fireRateLevel} → ${player.fireRateLevel + 1} (最大10)`,
        icon: <Zap className="w-8 h-8 text-amber-400 animate-pulse" />,
        level: player.fireRateLevel,
        maxLevel: 10,
        color: 'from-amber-950/40 to-amber-900/10 border-amber-500/50 text-amber-400',
        shadowColor: 'shadow-amber-950/50 hover:shadow-amber-500/20',
      },
      {
        id: 'DAMAGE',
        name: 'フォトン重加圧チャージャー',
        description: 'プラズマ弾の加重圧縮を高め、一撃の威力を強力に増加させます。',
        details: `攻撃力増加: Lv. ${player.damageLevel} → ${player.damageLevel + 1} (最大12)`,
        icon: <Cpu className="w-8 h-8 text-rose-400" />,
        level: player.damageLevel,
        maxLevel: 12,
        color: 'from-rose-950/40 to-rose-900/10 border-rose-500/50 text-rose-400',
        shadowColor: 'shadow-rose-950/50 hover:shadow-rose-500/20',
      },
      {
        id: 'LIFE_BULLET',
        name: '命力プラズマ連動心脈',
        description: '自機の現在HPに比例してサイズと威力が劇的に高まる「ライフ弾」の基本連動効率を永久に強化します。',
        details: `ライフ弾強化: Lv. ${player.lifeBulletLevel || 1} → ${(player.lifeBulletLevel || 1) + 1} (最大10)`,
        icon: <Heart className="w-8 h-8 text-rose-500 animate-pulse" />,
        level: player.lifeBulletLevel || 1,
        maxLevel: 10,
        color: 'from-rose-950/50 to-rose-900/10 border-rose-500/50 text-rose-400',
        shadowColor: 'shadow-rose-950/50 hover:shadow-rose-500/20',
      },
      {
        id: 'MAGNET',
        name: 'ナノ磁力コレクター',
        description: '機体の周辺に局所重力磁場を展開し、戦闘中の回収クリスタルを強力に引き寄せます。',
        details: `マグネット吸引力: Lv. ${player.magnetLevel} → ${player.magnetLevel + 1} (最大5)`,
        icon: <RefreshCw className="w-8 h-8 text-cyan-400" />,
        level: player.magnetLevel,
        maxLevel: 5,
        color: 'from-cyan-950/40 to-cyan-900/10 border-cyan-500/50 text-cyan-400',
        shadowColor: 'shadow-cyan-950/50 hover:shadow-cyan-500/20',
      },
      {
        id: 'CHRONOS',
        name: 'クロノス・タイムドライブ',
        description: '時間の流れをスローモーションにするドライブ。一定値まで修復することで発動効率を高めます。',
        details: `タイムスロー強化: Lv. ${player.slowmoLevel} → ${player.slowmoLevel + 1} (最大5)`,
        icon: <Activity className="w-8 h-8 text-indigo-400" />,
        level: player.slowmoLevel,
        maxLevel: 5,
        color: 'from-indigo-950/40 to-indigo-900/10 border-indigo-500/50 text-indigo-400',
        shadowColor: 'shadow-indigo-950/50 hover:shadow-indigo-500/20',
      },
    ];
  }, [player]);

  // Select 3 random options from available ones that haven't hit their max level
  const chosenOptions = useMemo(() => {
    const filters = availableUpgrades.filter(op => op.level < op.maxLevel);
    // Shuffle and pick 3
    const shuffled = [...filters].sort(() => 0.5 - Math.random());
    return shuffled.slice(0, 3);
  }, [availableUpgrades]);

  const handleSelect = (id: string) => {
    sfx.playUpgrade();
    onSelectUpgrade(id);
  };

  const playHoverSound = () => {
    try {
      sfx.playLaser(1.6);
    } catch (e) {}
  };

  return (
    <div className="absolute inset-0 flex flex-col justify-between items-center p-6 bg-slate-950/90 backdrop-blur-md z-40 selection:bg-cyan-500 selection:text-black">
      {/* Laser overlay decoration */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(15,23,42,0)_30%,rgba(2,6,23,0.85)_100%)] z-0"></div>

      {/* Top Banner */}
      <div className="w-full max-w-xl text-center z-10 border-b border-slate-800 pb-4">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-cyan-950/50 border border-cyan-800 text-cyan-400 rounded-full text-[10px] font-mono tracking-widest uppercase mb-2">
          <Star className="w-3.5 h-3.5 fill-current animate-spin-slow" /> LEVEL-UP SYNCHRONIZED
        </div>
        <h2 className="text-2xl font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-purple-400 to-pink-400 font-sans tracking-tight">
          機体アップデート同調
        </h2>
        <p className="text-xs font-mono text-slate-400 mt-1">
          回収されたナノスクラップより、機体に適応する強化パーツを選択してください。
        </p>
      </div>

      {/* Options Cards Grid */}
      <div className="w-full max-w-3xl grid grid-cols-1 md:grid-cols-3 gap-4 my-auto py-4 z-10">
        {chosenOptions.map((opt) => (
          <button
            key={opt.id}
            onClick={() => handleSelect(opt.id)}
            onMouseEnter={playHoverSound}
            className={`group relative flex flex-col justify-between p-5 rounded-xl border bg-gradient-to-b ${opt.color} text-left shadow-lg ${opt.shadowColor} hover:scale-[1.03] active:scale-[0.98] transition-all duration-300 min-h-[220px] cursor-pointer`}
            id={`upgrade-card-${opt.id.toLowerCase()}`}
          >
            {/* Ambient neon pulse border on hovering */}
            <div className="absolute inset-0 border border-white/0 group-hover:border-white/25 rounded-xl duration-300 pointer-events-none"></div>

            {/* Top Row with icon & title */}
            <div>
              <div className="flex justify-between items-start mb-3">
                <div className="p-2 bg-slate-950/80 rounded-lg border border-slate-800 shadow-inner group-hover:border-white/30 duration-300">
                  {opt.icon}
                </div>
                {opt.level > 0 && opt.maxLevel > 0 && (
                  <span className="font-mono text-[9px] px-2 py-0.5 rounded-full border bg-slate-950/80 border-slate-800 text-slate-400 uppercase">
                    Lv. {opt.level} / {opt.maxLevel}
                  </span>
                )}
                {opt.id === 'HULL_UP' && (
                  <span className="font-mono text-[9px] px-2 py-0.5 rounded-full border bg-pink-950/40 border-pink-500/30 text-pink-400 uppercase">
                    REPAIR
                  </span>
                )}
              </div>

              <h3 className="text-sm font-black tracking-tight group-hover:text-white transition-colors duration-200">
                {opt.name}
              </h3>
              <p className="text-[11px] text-slate-400 leading-normal mt-1 w-full font-sans">
                {opt.description}
              </p>
            </div>

            {/* Bottom Row showing effect detail */}
            <div className="mt-4 border-t border-slate-800/80 pt-3 flex flex-col justify-end">
              <span className="text-[10px] font-mono text-slate-500 block mb-1">EFFECT ADJUSTMENT:</span>
              <span className="text-xs font-bold text-white group-hover:text-emerald-300 duration-200">
                {opt.details}
              </span>
            </div>
          </button>
        ))}

        {/* Fallback if cards array empty */}
        {chosenOptions.length === 0 && (
          <div className="col-span-full text-center p-8 bg-slate-900 border border-slate-800 text-slate-400 rounded-xl">
            <p className="text-xs font-mono">利用可能なモジュールがありません。限界まで強化されています！</p>
            <button
              onClick={() => onSelectUpgrade('HULL_UP')}
              className="mt-4 px-4 py-2 bg-pink-600 hover:bg-pink-500 text-white font-mono text-xs font-bold rounded-lg cursor-pointer"
            >
              ナノ装甲修復を実行する (+50% 修復)
            </button>
          </div>
        )}
      </div>

      {/* Stats Board feet */}
      <div className="w-full max-w-xl flex items-center justify-around bg-slate-950/60 p-3 rounded-xl border border-slate-900 font-mono text-xs text-slate-400 z-10 backdrop-blur">
        <div>
          <span>SCORE: </span>
          <span className="text-white font-bold">{player.score.toLocaleString()}</span>
        </div>
        <div className="h-4 w-[1px] bg-slate-800"></div>
        <div>
          <span>CURRENT WAVE: </span>
          <span className="text-cyan-400 font-bold">{wave}</span>
        </div>
        <div className="h-4 w-[1px] bg-slate-800"></div>
        <div>
          <span>REMAINING HULL: </span>
          <span className="text-pink-500 font-bold">{player.hp} / {player.maxHp}</span>
        </div>
      </div>
    </div>
  );
}
