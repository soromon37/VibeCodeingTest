/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { RotateCcw, Home, Award, Calendar, Zap, AlertTriangle, MessageSquareCode } from 'lucide-react';
import { HighScore } from '../types';
import sfx from '../audio';

interface GameOverScreenProps {
  score: number;
  wave: number;
  scraps: number;
  nearMisses: number;
  bossesKilled: number;
  difficulty: 'EASY' | 'NORMAL' | 'HARD';
  onRestart: () => void;
  onHome: () => void;
  isVictory?: boolean;
}

export default function GameOverScreen({
  score,
  wave,
  scraps,
  nearMisses,
  bossesKilled,
  difficulty,
  onRestart,
  onHome,
  isVictory = false,
}: GameOverScreenProps) {
  const [leaderboard, setLeaderboard] = useState<HighScore[]>([]);
  const [isNewHighScore, setIsNewHighScore] = useState(false);

  useEffect(() => {
    // Play dramatic low impact boom sound
    try {
      sfx.playExplosion('large');
    } catch (e) {}

    // Load existing high scores
    const storageKey = `bullet_dodge_scores_${difficulty.toLowerCase()}`;
    const rawScores = localStorage.getItem(storageKey);
    let scores: HighScore[] = [];
    if (rawScores) {
      try {
        scores = JSON.parse(rawScores);
      } catch (e) {}
    }

    // Determine if this is a new high score
    const currentIsHigh = scores.length === 0 || score > scores[0].score;
    setIsNewHighScore(currentIsHigh);

    // Save current score
    const newEntry: HighScore = {
      score,
      wave,
      date: new Date().toLocaleDateString('ja-JP', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
    };

    const updated = [...scores, newEntry]
      .sort((a, b) => b.score - a.score)
      .slice(0, 5); // top 5

    localStorage.setItem(storageKey, JSON.stringify(updated));
    setLeaderboard(updated);
  }, [score, wave, difficulty]);

  // Generate responsive ranks depending on score
  const getRankAssessment = () => {
    if (isVictory) {
      return { title: '究極愛の救世主 SPEC_OVERLAND', color: 'text-pink-400 font-extrabold animate-pulse', desc: '闇の２０秒を耐え抜き、愛のライフ弾で世界の闇を打ち砕いた真の救世主。愛は何よりも強い！' };
    }
    if (score >= 100000) return { title: '超越空間の支配者 SPEC_S', color: 'text-amber-400', desc: 'この弾幕量を完全に支配する神撃のパイロット。' };
    if (score >= 60000) return { title: '超ベテランエース SPEC_A', color: 'text-purple-400', desc: 'ボスのあらゆる弾幕を見切り、華麗に舞う一閃。' };
    if (score >= 30000) return { title: '熟練操縦士 SPEC_B', color: 'text-cyan-400', desc: '的確なアップグレード選択と回避スキルを持つ中堅。' };
    if (score >= 10000) return { title: '有望な一般兵 SPEC_C', color: 'text-emerald-400', desc: '弾幕への適応力を見せ始めた新進気鋭の戦士。' };
    return { title: '見習い訓練兵 SPEC_D', color: 'text-slate-400', desc: '回避訓練をもっと積んで、弾速に目を慣らそう！' };
  };

  const rank = getRankAssessment();

  const handleRestartClick = () => {
    sfx.playUpgrade();
    onRestart();
  };

  const handleHomeClick = () => {
    sfx.playLaser(0.8);
    onHome();
  };

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-between p-6 bg-black/95 overflow-y-auto selection:bg-rose-500 selection:text-black">
      {/* Glitch overlay line effect */}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.45)_50%)] bg-[size:100%_8px] z-50"></div>

      {/* Epic Header */}
      <div className="w-full max-w-md text-center mt-4 z-10 space-y-1">
        {isVictory ? (
          <>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-pink-950/60 border border-pink-500/60 text-pink-400 rounded-sm text-[10px] font-mono tracking-widest uppercase animate-bounce">
              💖 MISSION CLEARED 💖
            </div>
            <h1 className="text-3xl md:text-4xl font-black font-sans text-transparent bg-clip-text bg-gradient-to-r from-pink-400 via-rose-500 to-amber-300 tracking-tighter uppercase">
              VICTORY CLEAR!!
            </h1>
            <h2 className="text-xs font-mono tracking-widest text-pink-300 uppercase">
              世界の闇を完全消滅 — 宇宙に愛の光が戻った！
            </h2>
          </>
        ) : (
          <>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-rose-950/50 border border-rose-500/40 text-rose-400 rounded-sm text-[10px] font-mono tracking-widest uppercase animate-pulse">
              <AlertTriangle className="w-3.5 h-3.5" /> SYSTEM FORCE SHUTDOWN
            </div>
            <h1 className="text-3xl md:text-4xl font-extrabold font-sans text-transparent bg-clip-text bg-gradient-to-r from-red-500 via-rose-500 to-pink-500 tracking-tighter uppercase">
              MISSION FAILED
            </h1>
            <h2 className="text-xs font-mono tracking-widest text-slate-500 uppercase">
              機体大破 — ミッション強制終了
            </h2>
          </>
        )}
      </div>

      {/* Main Scoring Card */}
      <div className="w-full max-w-md my-auto py-4 z-10 space-y-4">
        <div className="relative group p-5 bg-slate-950/80 border border-slate-900 rounded-xl backdrop-blur-md shadow-2xl">
          {/* Highlight high score card */}
          {isNewHighScore && (
            <div className="absolute -top-3 right-4 bg-gradient-to-r from-amber-500 to-orange-500 text-black font-mono font-black text-[9px] tracking-widest px-2.5 py-1 rounded shadow-md border border-amber-400 uppercase animate-bounce">
              ★ NEW HIGH SCORE ★
            </div>
          )}

          {/* Assessment row */}
          <div className="border-b border-slate-900 pb-3 mb-4 text-center">
            <span className="text-[10px] font-mono text-slate-500 block">総合ランク成績 (RATING)</span>
            <span className={`text-sm font-black font-sans leading-tight ${rank.color}`}>{rank.title}</span>
            <p className="text-[10px] font-sans text-slate-400 mt-1">「 {rank.desc} 」</p>
          </div>

          {/* Core metrics Grid */}
          <div className="grid grid-cols-2 gap-3 pb-3 border-b border-slate-900">
            <div className="bg-slate-900/60 p-2.5 rounded border border-slate-950 flex flex-col justify-center text-center">
              <span className="text-[9px] font-mono text-slate-500 uppercase">総合スコア</span>
              <span className="text-xl font-mono font-extrabold text-white">{score.toLocaleString()}</span>
            </div>

            <div className="bg-slate-900/60 p-2.5 rounded border border-slate-950 flex flex-col justify-center text-center">
              <span className="text-[9px] font-mono text-slate-500 uppercase">到達ウェーブ</span>
              <span className="text-xl font-mono font-extrabold text-cyan-400">WAVE {wave}</span>
            </div>

            <div className="bg-slate-900/60 p-2 rounded border border-slate-950 flex justify-between px-3">
              <span className="text-[10px] font-mono text-slate-500">ニアミス (近接回避):</span>
              <span className="text-xs font-mono text-amber-400 font-bold">{nearMisses}回</span>
            </div>

            <div className="bg-slate-900/60 p-2 rounded border border-slate-950 flex justify-between px-3">
              <span className="text-[10px] font-mono text-slate-500">大ボス撃破数:</span>
              <span className="text-xs font-mono text-purple-400 font-bold">{bossesKilled}体</span>
            </div>
          </div>

          <div className="pt-2 text-center text-[10px] font-mono text-slate-500">
            難易度: <span className="text-slate-300 font-bold">{difficulty} MODE</span>
          </div>
        </div>
      </div>

      {/* Footer Controls Group */}
      <div className="w-full max-w-sm flex gap-3 z-10 mb-4 shadow-lg">
        <button
          onClick={handleHomeClick}
          className="flex-1 h-12 bg-slate-950 hover:bg-slate-900 text-slate-300 hover:text-white border border-slate-800 font-mono text-xs uppercase tracking-wider rounded-xl cursor-pointer flex items-center justify-center gap-2 transition"
          id="btn-home"
        >
          <Home className="w-4 h-4" />
          <span>タイトルへ</span>
        </button>

        <button
          onClick={handleRestartClick}
          className="flex-2 h-12 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-extrabold text-sm uppercase tracking-widest rounded-xl hover:shadow-[0_0_20px_rgba(244,63,94,0.3)] active:scale-95 transition cursor-pointer flex items-center justify-center gap-2"
          id="btn-restart"
        >
          <RotateCcw className="w-4 h-4" />
          <span>もう一度挑戦</span>
        </button>
      </div>
    </div>
  );
}
