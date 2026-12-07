import React from 'react';
import { Link } from 'react-router-dom';
import {
  BrainCircuit,
  Zap,
  Users,
  Trophy,
  ShieldCheck,
  ArrowRight,
  Timer,
  Flame,
  Smartphone,
} from 'lucide-react';

export function LandingPage() {
  return (
    <div className="max-w-7xl mx-auto px-4 pt-10 pb-20">
      {/* Hero */}
      <section className="relative arena-card rounded-3xl p-8 md:p-14 overflow-hidden mb-10">
        <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-cyan-500/15 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-purple-600/15 blur-3xl pointer-events-none" />

        <div className="relative z-10 max-w-3xl">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-cyan-500/10 border border-cyan-400/30 text-cyan-300 text-xs font-semibold uppercase tracking-widest mb-6">
            <Flame className="w-3.5 h-3.5" /> Real-Time Multiplayer Survival Quiz
          </div>

          <h1 className="font-display text-4xl sm:text-6xl font-bold tracking-tight text-white leading-tight mb-4">
            MIND ARENA
          </h1>
          <p className="text-xl sm:text-2xl font-display font-semibold bg-gradient-to-r from-cyan-300 via-sky-300 to-purple-300 bg-clip-text text-transparent mb-5">
            Think Fast. Solve Smart. Survive Longer.
          </p>
          <p className="text-slate-300 text-base sm:text-lg leading-relaxed mb-8">
            Battle up to 10 players simultaneously in high-stakes mathematical, arithmetic, and logical reasoning
            arenas. Every second drains your Energy Points. Answer accurately to recharge, monitor opponents live,
            and outlast everyone else to claim victory.
          </p>

          <div className="flex flex-wrap items-center gap-4">
            <Link
              to="/create-room"
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl font-semibold bg-gradient-to-r from-cyan-500 to-purple-600 text-white hover:brightness-110 transition shadow-xl shadow-cyan-500/25"
            >
              Create a Room
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/rooms"
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl font-semibold bg-white/5 border border-white/15 text-slate-200 hover:bg-white/10 transition"
            >
              Browse Public Rooms
            </Link>
          </div>
        </div>
      </section>

      {/* Core Mechanics Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 mb-12">
        {[
          {
            icon: Zap,
            color: 'text-cyan-400',
            title: '100 EP Survival Core',
            desc: 'Start with 100 Energy Points. Gain +5 EP for correct answers, lose -5 EP for mistakes, and -1 EP every 5s.',
          },
          {
            icon: Users,
            color: 'text-purple-400',
            title: 'Live Opponent Telemetry',
            desc: 'Track every rival’s live energy bar, rank, solved count, and survival status in real time without leaks.',
          },
          {
            icon: ShieldCheck,
            color: 'text-emerald-400',
            title: 'Server-Authoritative Fair Play',
            desc: 'Questions, timers, answer checks, and energy decay run strictly on the backend to block cheating.',
          },
          {
            icon: Smartphone,
            color: 'text-sky-400',
            title: 'Web + Android Sync',
            desc: 'Responsive dark gaming dashboard built for desktop browsers and Android mobile clients on one shared server.',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.title} className="arena-card rounded-2xl p-6">
              <div className="w-11 h-11 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center mb-4">
                <Icon className={`w-6 h-6 ${card.color}`} />
              </div>
              <h3 className="font-display font-bold text-lg text-white mb-2">{card.title}</h3>
              <p className="text-sm text-slate-400 leading-relaxed">{card.desc}</p>
            </div>
          );
        })}
      </section>

      {/* Categories Strip */}
      <section className="arena-card rounded-2xl p-6 md:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-2xl font-bold text-white">23 Competitive Reasoning Domains</h2>
            <p className="text-sm text-slate-400">
              Identical question sequences and difficulty tiers ensure pure skill decides the survivor.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <Timer className="w-4 h-4 text-cyan-400" /> Real-time Sync
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-amber-400" /> Global ELO Ranking
            </span>
            <span className="inline-flex items-center gap-1.5">
              <BrainCircuit className="w-4 h-4 text-purple-400" /> 3 Core Disciplines
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            {
              title: 'Mathematics',
              accent: 'border-cyan-500/30 text-cyan-300',
              topics: [
                'Percentage',
                'Profit & Loss',
                'Ratio & Proportion',
                'Average',
                'Simple & Compound Interest',
                'Algebra',
                'Number System',
              ],
            },
            {
              title: 'Arithmetic Reasoning',
              accent: 'border-purple-500/30 text-purple-300',
              topics: [
                'Speed, Distance & Time',
                'Time & Work',
                'Pipes & Cisterns',
                'Simplification',
                'Fractions',
                'HCF & LCM',
              ],
            },
            {
              title: 'Logical Reasoning',
              accent: 'border-sky-500/30 text-sky-300',
              topics: [
                'Number Series',
                'Alphabet Series',
                'Coding & Decoding',
                'Blood Relations',
                'Direction & Distance',
                'Analogy & Classification',
                'Missing Numbers & Puzzles',
              ],
            },
          ].map((group) => (
            <div key={group.title} className={`rounded-xl bg-slate-900/60 border p-5 ${group.accent}`}>
              <h3 className="font-display font-bold text-base mb-3">{group.title}</h3>
              <div className="flex flex-wrap gap-1.5">
                {group.topics.map((t) => (
                  <span key={t} className="text-xs px-2.5 py-1 rounded-lg bg-white/5 text-slate-300 border border-white/5">
                    {t}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
