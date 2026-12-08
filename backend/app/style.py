"""Cosmetics the server accepts: dice skins, board themes and room reactions.

The frontend owns the artwork (lib/styles.js, lib/reactions.js); the server only checks
that a value is one it knows, so nobody can push arbitrary content to other players.
"""
from __future__ import annotations

DICE_SKINS = ("classic", "gold", "ruby", "ocean", "emerald", "neon", "wood", "galaxy", "candy", "marble")
THEMES = ("royal", "wood", "ocean", "forest", "sunset", "galaxy", "candy", "festive", "felt")
DEFAULT_PREFS = {"dice": "classic", "theme": "royal"}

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
        if raw.get("dice") in DICE_SKINS:
            out["dice"] = raw["dice"]
        if raw.get("theme") in THEMES:
            out["theme"] = raw["theme"]
    return {k: out[k] for k in DEFAULT_PREFS}
