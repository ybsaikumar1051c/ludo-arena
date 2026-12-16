import { COLORS } from "../lib/board.js";
import { Logo, Pawn } from "./Art.jsx";

/** Four pawns hopping one after another. */
export function PawnLoader() {
  return (
    <div className="pawn-loader" aria-hidden>
      {COLORS.map((c, i) => <span key={c} style={{ "--i": i }}><Pawn color={c} /></span>)}
    </div>
  );
}

export function LoadingScreen({ title, text, note }) {
  return (
    <div className="screen loading">
      <Logo />
      <PawnLoader />
      <div className="loading-text" role="status">
        <h2>{title}</h2>
        {text && <p>{text}</p>}
      </div>
      {note && <p className="loading-note">{note}</p>}
    </div>
  );
}

/** Shown until the game server answers (free hosting sleeps when nobody is playing). */
export function ServerStarting({ seconds, offline }) {
  if (offline) {
    return <LoadingScreen title="You're offline" text="Connect to the internet to play. The game opens by itself once you're back online." />;
  }
  const text = seconds < 20
    ? "The server goes to sleep when nobody is playing. It's waking up now, usually in under a minute."
    : seconds < 75
      ? "Still starting. The game opens by itself as soon as the server is ready."
      : "This is taking longer than usual. Keep this page open and we'll keep trying.";
  return <LoadingScreen title="Starting the game server" text={text} note={`${seconds}s so far`} />;
}
