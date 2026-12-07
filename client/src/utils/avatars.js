export const AVATAR_LIST = [
  { id: 'cyber-fox', label: 'Cyber Fox', glyph: '🦊', gradient: 'from-cyan-500 to-blue-600' },
  { id: 'neon-owl', label: 'Neon Owl', glyph: '🦉', gradient: 'from-purple-500 to-indigo-600' },
  { id: 'quantum-wolf', label: 'Quantum Wolf', glyph: '🐺', gradient: 'from-sky-400 to-cyan-600' },
  { id: 'pulse-dragon', label: 'Pulse Dragon', glyph: '🐉', gradient: 'from-fuchsia-500 to-purple-700' },
  { id: 'void-panther', label: 'Void Panther', glyph: '🐆', gradient: 'from-violet-500 to-slate-800' },
  { id: 'matrix-falcon', label: 'Matrix Falcon', glyph: '🦅', gradient: 'from-emerald-400 to-cyan-600' },
  { id: 'nova-tiger', label: 'Nova Tiger', glyph: '🐯', gradient: 'from-amber-400 to-orange-600' },
  { id: 'apex-sentinel', label: 'Apex Sentinel', glyph: '🤖', gradient: 'from-blue-500 to-violet-600' },
];

export function getAvatar(avatarId) {
  return AVATAR_LIST.find((a) => a.id === avatarId) || AVATAR_LIST[0];
}
