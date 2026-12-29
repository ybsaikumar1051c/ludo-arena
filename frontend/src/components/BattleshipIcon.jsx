/** Battleship's game icon: a grey warship on blue water with a red hit peg. */
export function BattleshipIcon() {
  return (
    <svg className="game-ico" viewBox="0 0 48 48" aria-hidden>
      <defs>
        <linearGradient id="bs-ico-sea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2f8fd8" />
          <stop offset="1" stopColor="#123f7a" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="10" fill="url(#bs-ico-sea)" />
      <path d="M8 14h32M8 22h32M14 6v36M24 6v36M34 6v36" stroke="#ffffff" strokeOpacity="0.14" strokeWidth="1" />
      <path d="M6 30h36l-5 7H11z" fill="#6b7c8f" />
      <path d="M6 30h36l-1 1.500H7z" fill="#a8b6c4" />
      <rect x="16" y="24" width="12" height="6" rx="1" fill="#8596a8" />
      <rect x="20" y="19" width="5" height="5" rx="1" fill="#a8b6c4" />
      <path d="M28 26h8" stroke="#4c5a69" strokeWidth="2.200" strokeLinecap="round" />
      <path d="M22.500 19v-5" stroke="#4c5a69" strokeWidth="1.400" />
      <path d="M4 40c4-2 6 2 10 0s6 2 10 0 6 2 10 0 6 2 10 0" stroke="#bfe6ff" strokeWidth="1.600" fill="none" strokeLinecap="round" />
      <circle cx="36" cy="12" r="4.500" fill="#e0263f" stroke="#fff" strokeWidth="1.500" />
    </svg>
  );
}

/** A bigger picture for menus: a fleet on a grid with splashes and a hit. */
export function BattleshipMenuArt({ n = 2 }) {
  return (
    <svg viewBox="0 0 120 80" className="bs-menu-art" aria-hidden>
      <rect width="120" height="80" rx="12" fill="#0f3d6e" />
      {Array.from({ length: 11 }, (_, i) => <path key={`v${i}`} d={`M${10 + i * 10} 6v68`} stroke="#fff" strokeOpacity="0.08" />)}
      {Array.from({ length: 7 }, (_, i) => <path key={`h${i}`} d={`M6 ${10 + i * 10}h108`} stroke="#fff" strokeOpacity="0.08" />)}
      <path d="M18 46h44l-6 9H24z" fill="#71839a" /><rect x="32" y="39" width="14" height="7" rx="1.500" fill="#93a4b6" />
      <path d="M70 26h30l-4 6H74z" fill="#71839a" /><rect x="80" y="21" width="9" height="5" rx="1" fill="#93a4b6" />
      <circle cx="48" cy="50" r="4" fill="#e0263f" stroke="#fff" strokeWidth="1.200" />
      <circle cx="88" cy="58" r="3" fill="none" stroke="#bfe6ff" strokeWidth="1.200" />
      <circle cx="88" cy="58" r="6" fill="none" stroke="#bfe6ff" strokeOpacity="0.4" />
      <text x="110" y="74" textAnchor="end" fontSize="9" fill="#bfe6ff" fontWeight="700">{n}P</text>
    </svg>
  );
}

export default BattleshipIcon;
