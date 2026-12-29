// 8-Ball Pool icon and small art for the menu buttons.

export function PoolIcon() {
  return (
    <svg className="game-ico" viewBox="0 0 48 48" aria-hidden>
      <defs>
        <radialGradient id="pool-ico-b" cx="35%" cy="30%" r="70%"><stop offset="0" stopColor="#555" /><stop offset="1" stopColor="#0a0a0a" /></radialGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="10" fill="#6b3416" />
      <rect x="6" y="6" width="36" height="36" rx="5" fill="#15824a" />
      {[[7, 7], [41, 7], [7, 41], [41, 41]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="3.5" fill="#0a0a0a" />)}
      <circle cx="27" cy="22" r="10" fill="url(#pool-ico-b)" />
      <circle cx="27" cy="22" r="4.6" fill="#fff" />
      <text x="27" y="25.2" textAnchor="middle" fontSize="8" fontWeight="900" fill="#111" fontFamily="system-ui, sans-serif">8</text>
      <circle cx="23.500" cy="17.500" r="2.200" fill="#fff" opacity="0.35" />
      <circle cx="14" cy="34" r="4.500" fill="#f6f3ea" />
      <path d="M3 45 11.500 37" stroke="#e7c58c" strokeWidth="2.600" strokeLinecap="round" />
    </svg>
  );
}

const MENU = [["#f4c20d", "#d7262b"], ["#1d4fd8", "#f2731b"], ["#168246", "#6d28a8"], ["#d7262b", "#121212"]];

export function PoolMenuArt({ n = 0 }) {
  const [a, b] = MENU[n % MENU.length];
  return (
    <svg className="game-ico" viewBox="0 0 48 48" aria-hidden>
      <rect x="2" y="8" width="44" height="32" rx="6" fill="#15824a" stroke="#6b3416" strokeWidth="3" />
      <circle cx="30" cy="20" r="6" fill={a} />
      <circle cx="35" cy="30" r="6" fill="#f6f3ea" />
      <rect x="29" y="28" width="12" height="4" fill={b} />
      <circle cx="13" cy="28" r="5" fill="#f6f3ea" />
      <circle cx="28" cy="18" r="1.800" fill="#fff" opacity="0.5" />
    </svg>
  );
}
