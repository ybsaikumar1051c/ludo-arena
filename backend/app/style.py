"""Cosmetics the server accepts: dice skins, board themes and room reactions.

The frontend owns the artwork (lib/styles.js, lib/reactions.js); the server only checks
that a value is one it knows, so nobody can push arbitrary content to other players.
"""
from __future__ import annotations

DICE_SKINS = ("classic", "gold", "ruby", "ocean", "emerald", "neon", "wood", "galaxy", "candy", "marble")
THEMES = ("royal", "wood", "ocean", "forest", "sunset", "galaxy", "candy", "festive", "felt")
CARROM_BOARDS = ("classic", "maple", "walnut", "rosewood", "ocean", "emerald", "royal", "marble", "neon")
CARROM_COINS = ("classic", "wood", "marble", "gold", "ice", "candy")
STRIKERS = ("classic", "star", "ruby", "heart", "bolt", "lotus", "emerald", "gold")
MORRIS_BOARDS = ("wood", "slate", "marble", "jade", "parchment", "neon")
MORRIS_PIECES = ("classic", "stones", "gems", "metal", "candy", "glow")
CHOICES = {"dice": DICE_SKINS, "theme": THEMES, "cboard": CARROM_BOARDS, "coins": CARROM_COINS, "striker": STRIKERS, "mboard": MORRIS_BOARDS, "mpieces": MORRIS_PIECES}
DEFAULT_PREFS = {"dice": "classic", "theme": "royal", "cboard": "classic", "coins": "classic", "striker": "classic", "mboard": "wood", "mpieces": "classic"}

REACTIONS = frozenset({
    # funny
    "lol", "rofl", "wink", "crazy",
    # competitive
    "fire", "cool", "skull", "king",
    # angry
    "angry", "unlucky", "rage", "eyeroll",
    # celebration
    "tada", "party", "trophy", "clap",
    # friendly
    "thumbs", "heart", "hi", "gg", "pray", "shock", "think", "sleepy", "slow", "dice", "lucky", "strong",
})

REACT_COOLDOWN = 2.0          # seconds between reactions / quick messages from one player


def clean_prefs(raw: object, base: dict | None = None) -> dict:
    """Known keys with known values only; anything else keeps the current (or default) value."""
    out = {**DEFAULT_PREFS, **(base or {})}
    if isinstance(raw, dict):
        out.update({k: raw[k] for k, known in CHOICES.items() if raw.get(k) in known})
    return {k: out[k] for k in DEFAULT_PREFS}


def visible_prefs(prefs: dict | None) -> dict:
    """The part of someone's look that the other players see."""
    return {k: (prefs or {}).get(k, DEFAULT_PREFS[k]) for k in ("dice", "striker")}
