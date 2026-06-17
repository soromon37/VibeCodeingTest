/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Play, Volume2, VolumeX, Shield, Award, Sparkles, Cpu, Crosshair, Zap, Keyboard, MousePointer, Move } from 'lucide-react';
import { ControlType } from '../types';
import sfx from '../audio';

interface TitleScreenProps {
  onStartGame: (controlType: ControlType, difficulty: 'EASY' | 'NORMAL' | 'HARD') => void;
  highScore: number;
  highestWave: number;
}

export default function TitleScreen({ onStartGame, highScore, highestWave }: TitleScreenProps) {
  const [controlType, setControlType] = useState<ControlType>('MOUSE');
  const [difficulty, setDifficulty] = useState<'EASY' | 'NORMAL' | 'HARD'>('NORMAL');
  const [isMuted, setIsMuted] = useState(sfx.getMuted());
  const [showAchievements, setShowAchievements] = useState(false);

  const handleMuteToggle = () => {
    const muted = sfx.toggleMute();
    setIsMuted(muted);
    sfx.playLaser(0.8);
  };

  const handleStart = () => {
    sfx.playUpgrade();
    onStartGame(controlType, difficulty);
  };

  const playHoverSfx = () => {
    try {
      sfx.playLaser(1.5);
    } catch (e) {}
  };

  // Mock Achievements
  const achievements = [
    { title: 'ファーストコンタクト', desc: 'ステージ1をクリアする', icon: '🚀', achieved: highestWave >= 2 },
    { title: 'ボスバスター', desc: '大ボス「オーヴァーロード・オメガ」を撃破する', icon: '👾', achieved: highestWave >= 6 },
    { title: '不死身の操縦士', desc: '1セッションで体力を最大まで強化する', icon: '🛡️', achieved: highScore > 15000 },
    { title: '弾幕の支配者', desc: 'ハイスコア50,000点以上を獲得する', icon: '✨', achieved: highScore >= 50000 },
    { title: 'クロノス・マスター', desc: 'スローモーション能力を最大までアップグレードする', icon: '⏳', achieved: highScore > 30000 },
  ];

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-between p-6 overflow-y-auto selection:bg-cyan-500 selection:text-black">
      {/* Dynamic scanline overlay */}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.25)_50%),linear-gradient(90deg,rgba(255,0,0,0.06),rgba(0,255,0,0.02),rgba(0,0,255,0.06))] bg-[size:100%_4px,3px_100%] z-50"></div>

      {/* Top Bar */}
      <div className="w-full max-w-lg flex justify-end items-center z-10">
        <button
          onClick={handleMuteToggle}
          onMouseEnter={playHoverSfx}
          className="p-2 bg-slate-950/60 border border-slate-800 text-slate-400 hover:text-cyan-400 rounded-full transition-all duration-200 z-10 shadow-lg cursor-pointer flex items-center justify-center backdrop-blur"
          title="Mute / Unmute"
          id="mute-button"
        >
          {isMuted ? <VolumeX className="w-5 h-5 text-red-500" /> : <Volume2 className="w-5 h-5 text-cyan-400" />}
        </button>
      </div>

      {/* Game Title */}
      <div className="flex flex-col items-center justify-center my-auto py-6 z-10">
        <div className="relative group text-center select-none">
          {/* Neon Glow behind Title */}
          <div className="absolute -inset-1 rounded-xl bg-gradient-to-r from-cyan-600 via-purple-600 to-pink-600 opacity-70 blur-xl group-hover:opacity-100 transition-duration-1000 animate-pulse"></div>

          <div className="relative bg-black/80 px-8 py-5 rounded-2xl border border-slate-800/80 shadow-2xl backdrop-blur-md">
            <span className="text-xs uppercase tracking-widest font-mono text-pink-400 font-extrabold block mb-1">
              あえて避けない！限界突破シューティング
            </span>
            <h1 className="text-3xl md:text-4xl font-extrabold font-sans text-transparent bg-clip-text bg-gradient-to-r from-pink-400 via-rose-500 to-amber-400 tracking-tighter mb-1">
              No-Dodge Invincible
            </h1>
            <h2 className="text-sm md:text-base font-bold tracking-wider text-rose-200 font-sans">
              射撃 ✖ 避けないことで成長する無敵感
            </h2>
          </div>
        </div>

        {/* Dynamic game pitch */}
        <p className="text-center font-mono text-xs text-slate-300 mt-4 max-w-sm leading-relaxed px-4 bg-slate-950/60 py-2.5 border border-slate-900 rounded-xl">
          <span className="text-pink-400 font-bold">【避けないことが成長のカギ】</span><br/>
          あえて敵の攻撃を避けないことで、極限の経験値を稼ぎ進化せよ！敵からの被弾で強大な「ライフ弾」がさらに超スケーリング。回復アイテムを貰い、限界突破の無敵パワーを呼び覚ませ！
        </p>

        {/* Overlay Cards panel */}
        <div className="w-full max-w-md mt-6 transition-all duration-300">
          <div className="bg-slate-950/85 border border-slate-800/80 p-5 rounded-xl backdrop-blur shadow-2xl space-y-4">
            {/* 1. Controller Config */}
            <div>
              <label className="text-[10px] font-mono tracking-wider text-slate-400 uppercase font-black mb-2 flex items-center gap-1">
                <Cpu className="w-3.5 h-3.5 text-cyan-400" />
                操作方法の選択 (CONTROLS)
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={() => { setControlType('MOUSE'); sfx.playLaser(1.2); }}
                  className={`flex flex-col items-center justify-center p-2 rounded-lg border text-center transition-all ${
                    controlType === 'MOUSE'
                      ? 'bg-cyan-950/40 border-cyan-500 text-cyan-400 shadow-[0_0_10px_rgba(6,182,212,0.15)] font-bold'
                      : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                  id="ctrl-mouse"
                >
                  <MousePointer className="w-5 h-5 mb-1" />
                  <span className="text-xs">マウス</span>
                  <span className="text-[8px] opacity-60 font-mono">追従移動</span>
                </button>

                <button
                  onClick={() => { setControlType('KEYBOARD'); sfx.playLaser(1.2); }}
                  className={`flex flex-col items-center justify-center p-2 rounded-lg border text-center transition-all ${
                    controlType === 'KEYBOARD'
                      ? 'bg-purple-950/40 border-purple-500 text-purple-400 shadow-[0_0_10px_rgba(168,85,247,0.15)] font-bold'
                      : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                  id="ctrl-keyboard"
                >
                  <Keyboard className="w-5 h-5 mb-1" />
                  <span className="text-xs">キーボード</span>
                  <span className="text-[8px] opacity-60 font-mono">WASD / 矢印</span>
                </button>

                <button
                  onClick={() => { setControlType('TOUCH'); sfx.playLaser(1.2); }}
                  className={`flex flex-col items-center justify-center p-2 rounded-lg border text-center transition-all ${
                    controlType === 'TOUCH'
                      ? 'bg-pink-950/40 border-pink-500 text-pink-400 shadow-[0_0_10px_rgba(236,72,153,0.15)] font-bold'
                      : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                  id="ctrl-touch"
                >
                  <Move className="w-5 h-5 mb-1" />
                  <span className="text-xs">タッチ</span>
                  <span className="text-[8px] opacity-60 font-mono">スライドドラッグ</span>
                </button>
              </div>
            </div>

            {/* 2. Game Start Button */}
            <div>
              <label className="text-[10px] font-mono tracking-wider text-slate-400 uppercase font-black mb-2 flex items-center gap-1">
                <Play className="w-3.5 h-3.5 text-cyan-400" />
                ゲーム開始 (START MISSION)
              </label>
              
              <button
                onClick={handleStart}
                onMouseEnter={playHoverSfx}
                className="group relative w-full h-14 bg-gradient-to-r from-cyan-500 via-purple-600 to-pink-500 text-white font-extrabold text-base uppercase tracking-widest rounded-xl shadow-[0_0_15px_rgba(6,182,212,0.3)] hover:shadow-[0_0_25px_rgba(6,182,212,0.5)] active:scale-95 transition-all duration-300 cursor-pointer overflow-hidden flex items-center justify-center gap-2"
                id="btn-play-normal"
              >
                <div className="absolute inset-0 bg-white/10 translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-1000 ease-out"></div>
                <Play className="w-5 h-5 fill-current text-white animate-pulse" />
                <span>ゲームスタート</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Start Button & Tip panel */}
      <div className="w-full max-w-sm flex flex-col items-center gap-3 z-10">
        {/* Tip / Reminder bar */}
        <span className="text-[10px] font-mono text-slate-400 flex items-center justify-center gap-1 bg-slate-950/60 px-4 py-2.5 rounded-full border border-slate-900 shadow text-center">
          <Zap className="w-3.5 h-3.5 text-pink-400 animate-bounce" />
          💡 限界突破：あえて被弾（弾を受ける）すると爆速でレベルアップ＆攻撃が狂暴化します！
        </span>
      </div>
    </div>
  );
}
