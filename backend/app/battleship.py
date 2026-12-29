"""Battleship for two players.

Each player hides a fleet on their own N x N grid, then they take turns firing at the other's grid.
Cells are (x, y) with x the column and y the row, 0-based, (0, 0) top left. With weapons on, each player
also gets a few special shots per round: a bomb (3x3), a torpedo (runs along a row or column from the edge
until it strikes a ship) and a sonar sweep (counts ship cells in a 3x3, harms nothing).

Hidden information: `to_dict_for(colors)` shows a viewer their own ships only. Everything about the other
fleet that is sent anywhere (state or `last`) is what the shots revealed: hits, misses, sunk ships, sonar counts.
"""
from __future__ import annotations

import random

from .game import GameError, Player, Rules
from .turngame import TurnGame

SIZES = (10, 8, 12)
FLEETS = {
    "classic": {8: [4, 3, 3, 2], 10: [5, 4, 3, 3, 2], 12: [5, 4, 4, 3, 3, 2, 2]},
    "small": {8: [3, 2, 2], 10: [4, 3, 2], 12: [5, 3, 2]},
    "big": {8: [4, 3, 3, 2, 2], 10: [5, 4, 3, 3, 2, 2], 12: [6, 5, 4, 4, 3, 3, 2, 2]},
}
USES = {8: {"bomb": 1, "torpedo": 1, "radar": 1},
        10: {"bomb": 1, "torpedo": 2, "radar": 1},
        12: {"bomb": 2, "torpedo": 2, "radar": 2}}
WEAPONS = ("shot", "bomb", "torpedo", "radar")
DIRS = {"right": (1, 0), "left": (-1, 0), "down": (0, 1), "up": (0, -1)}
DIR_ALIASES = {"h": "right", "v": "down", "e": "right", "w": "left", "s": "down", "n": "up"}

CHOICES = {
    "fleet": ("classic", "small", "big"),
    "weapons": ("on", "off"),
    "bots": ("medium", "easy", "hard"),
}


def clean_config(data: dict | None) -> dict:
    data = data if isinstance(data, dict) else {}
    cfg = {k: data[k] if data.get(k) in allowed else allowed[0] for k, allowed in CHOICES.items()}
    try:
        size = int(data.get("size", 10))
    except (TypeError, ValueError, OverflowError):
        size = 10
    cfg["size"] = size if size in SIZES else 10
    eoh = data.get("extra_on_hit", True)
    cfg["extra_on_hit"] = eoh if isinstance(eoh, bool) else str(eoh).lower() not in ("0", "false", "off", "no")
    try:
        best = int(data.get("best_of", 1))
    except (TypeError, ValueError, OverflowError):
        best = 1
    cfg["best_of"] = best if best in (1, 3, 5) else 1
    return cfg


def fleet_of(cfg: dict) -> list[int]:
    return list(FLEETS[cfg["fleet"]][cfg["size"]])


def ship_cells(x: int, y: int, length: int, d: str) -> list[tuple[int, int]]:
    return [(x + i, y) if d == "h" else (x, y + i) for i in range(length)]


def random_fleet(rng: random.Random, size: int, lengths: list[int]) -> list[dict]:
    """Ships at random spots, no overlaps (touching is allowed, but a gap is kept when it's easy)."""
    for attempt in range(400):
        taken: set = set()
        near: set = set()
        ships = []
        for length in sorted(lengths, reverse=True):
            for _ in range(200):
                d = rng.choice("hv")
                x = rng.randrange(size - (length - 1 if d == "h" else 0))
                y = rng.randrange(size - (length - 1 if d == "v" else 0))
                cells = ship_cells(x, y, length, d)
                if any(c in taken for c in cells) or (attempt < 200 and any(c in near for c in cells)):
                    continue
                taken.update(cells)
                near.update((a + i, b + j) for a, b in cells for i in (-1, 0, 1) for j in (-1, 0, 1))
                ships.append({"x": x, "y": y, "len": length, "dir": d})
                break
            else:
                break
        if len(ships) == len(lengths):
            return ships
    raise GameError("Couldn't fit the fleet")         # pragma: no cover - the fleets always fit


class Ship:
    __slots__ = ("x", "y", "len", "dir", "cells", "hits")

    def __init__(self, x: int, y: int, length: int, d: str):
        self.x, self.y, self.len, self.dir = x, y, length, d
        self.cells = ship_cells(x, y, length, d)
        self.hits: set = set()

    @property
    def sunk(self) -> bool:
        return len(self.hits) == self.len

    def to_dict(self) -> dict:
        return {"x": self.x, "y": self.y, "len": self.len, "dir": self.dir, "sunk": self.sunk,
                "hits": sorted([list(h) for h in self.hits])}


class BattleshipGame(TurnGame):
    first_phase = "fire"

    def __init__(self, players: list[Player], rules: Rules | None = None, teams: bool = False,
                 rng: random.Random | None = None, config: dict | None = None):
        if len(players) != 2:
            raise GameError("Battleship is for two players")
        super().__init__(players, rules, False, rng)
        self.config = clean_config(config)
        self.size = self.config["size"]
        self.wins = {c: 0 for c in self.order}
        self.round = 1
        self.starter = 0
        self._new_round()

    # ------------------------------------------------------------------ rounds
    def _new_round(self) -> None:
        self.fleets: dict[str, list[Ship] | None] = {c: None for c in self.order}
        self.shots: dict[str, dict] = {c: {} for c in self.order}      # shots that landed on c's grid
        self.radars: dict[str, list] = {c: [] for c in self.order}     # sonar sweeps over c's grid
        on = self.config["weapons"] == "on"
        self.uses = {c: dict(USES[self.size]) if on else {"bomb": 0, "torpedo": 0, "radar": 0} for c in self.order}
        self.turn_idx = self.starter
        self.phase = "place"

    def enemy(self, color: str) -> str:
        return self.order[1 - self.order.index(color)]

    def placed(self, color: str) -> bool:
        return self.fleets.get(color) is not None

    # ------------------------------------------------------------------ placing
    def _check_fleet(self, ships) -> list[Ship]:
        if not isinstance(ships, list):
            raise GameError("Send your ships as a list")
        out, taken = [], set()
        for s in ships:
            if not isinstance(s, dict):
                raise GameError("Bad ship")
            try:
                x, y, length = int(s.get("x")), int(s.get("y")), int(s.get("len"))
            except (TypeError, ValueError, OverflowError):
                raise GameError("Bad ship") from None
            d = s.get("dir", "h")
            if d not in ("h", "v"):
                raise GameError("A ship lies across (h) or down (v)")
            ship = Ship(x, y, length, d)
            if not all(0 <= a < self.size and 0 <= b < self.size for a, b in ship.cells):
                raise GameError("Every ship must be inside the grid")
            if any(c in taken for c in ship.cells):
                raise GameError("Ships can't overlap")
            taken.update(ship.cells)
            out.append(ship)
        if sorted(s.len for s in out) != sorted(fleet_of(self.config)):
            raise GameError("Place exactly the ships of your fleet")
        return out

    def place_fleet(self, color: str, ships) -> dict:
        if color not in self.players:
            raise GameError("You're not playing")
        if self.phase != "place":
            raise GameError("The fleets are already placed")
        if self.placed(color):
            raise GameError("Your fleet is already placed")
        self.fleets[color] = self._check_fleet(ships)
        self.version += 1
        self.last = {"type": "placed", "color": color}
        if all(self.placed(c) for c in self.order):
            self.phase = "fire"
            self.turn_idx = self.starter
            self.last["start"] = True
        return self.last

    def random_fleet(self, rng: random.Random | None = None) -> list[dict]:
        return random_fleet(rng or self.rng, self.size, fleet_of(self.config))

    def place_random(self, color: str) -> dict:
        return self.place_fleet(color, self.random_fleet())

    def auto_place(self, color: str) -> dict:
        return self.place_random(color)

    # ------------------------------------------------------------------ firing
    def _inside(self, x: int, y: int) -> bool:
        return 0 <= x < self.size and 0 <= y < self.size

    def _ship_at(self, color: str, cell) -> Ship | None:
        return next((s for s in self.fleets[color] if cell in s.cells), None)

    def fire(self, x, y, weapon: str = "shot", dir: str | None = None) -> dict:   # noqa: A002
        if self.over or self.phase != "fire":
            raise GameError("You can't fire now")
        weapon = weapon or "shot"
        if weapon not in WEAPONS:
            raise GameError("Unknown weapon")
        try:
            x, y = int(x), int(y)
        except (TypeError, ValueError, OverflowError):
            raise GameError("Pick a cell") from None
        if not self._inside(x, y):
            raise GameError("That's off the grid")
        me = self.current
        foe = self.enemy(me)
        if weapon != "shot" and self.uses[me][weapon] <= 0:
            raise GameError("That weapon is used up")
        shots = self.shots[foe]
        last: dict = {"type": "fire", "color": me, "target": foe, "weapon": weapon, "x": x, "y": y}
        targets: list[tuple[int, int]] = []
        if weapon == "shot":
            if (x, y) in shots:
                raise GameError("You already fired there")
            targets = [(x, y)]
        elif weapon == "bomb":
            targets = [(x + i, y + j) for j in (-1, 0, 1) for i in (-1, 0, 1)
                       if self._inside(x + i, y + j) and (x + i, y + j) not in shots]
            if not targets:
                raise GameError("Every cell there is already hit")
        elif weapon == "torpedo":
            d = DIR_ALIASES.get(dir, dir)
            if d not in DIRS:
                raise GameError("Pick which way the torpedo runs")
            dx, dy = DIRS[d]
            # it runs along the row (or column) through the picked cell, launched from the edge
            cx = x if dx == 0 else (0 if dx > 0 else self.size - 1)
            cy = y if dy == 0 else (0 if dy > 0 else self.size - 1)
            last.update(dir=d, **{"from": [cx - dx, cy - dy]})
            end = None
            while self._inside(cx, cy):
                end = (cx, cy)
                ship = self._ship_at(foe, (cx, cy))
                if ship and (cx, cy) not in ship.hits:
                    targets.append((cx, cy))
                    break
                if (cx, cy) not in shots:
                    targets.append((cx, cy))
                cx, cy = cx + dx, cy + dy
            last["to"] = list(end)
            if not targets:
                raise GameError("Nothing left to hit along that line")
        else:
            cells = [(x + i, y + j) for j in (-1, 0, 1) for i in (-1, 0, 1) if self._inside(x + i, y + j)]
            count = sum(1 for c in cells if (s := self._ship_at(foe, c)) and c not in s.hits)
            self.uses[me]["radar"] -= 1
            self.radars[foe].append({"x": x, "y": y, "count": count})
            last.update(radar=count, cells=[], sunk=[], again=False)
            self.version += 1
            self.last = last
            self._next_turn()
            return last

        if weapon != "shot":
            self.uses[me][weapon] -= 1
        out, sunk = [], []
        for c in targets:
            ship = self._ship_at(foe, c)
            hit = ship is not None
            shots[c] = hit
            cell = {"x": c[0], "y": c[1], "hit": hit}
            if hit:
                ship.hits.add(c)
                if ship.sunk:
                    cell["sunk"] = True
                    sunk.append({"x": ship.x, "y": ship.y, "len": ship.len, "dir": ship.dir,
                                 "cells": [list(p) for p in ship.cells]})
            out.append(cell)
        hit_any = any(c["hit"] for c in out)
        last.update(cells=out, sunk=sunk, again=False)
        self.version += 1
        self.last = last
        if all(s.sunk for s in self.fleets[foe]):
            self._won_round(me)
        elif hit_any and self.config["extra_on_hit"]:
            last["again"] = True
        else:
            self._next_turn()
        return last

    def pass_turn(self) -> dict:
        """The player whose turn it is ran out of time: the turn is lost."""
        if self.over or self.phase != "fire":
            raise GameError("Nothing to pass")
        self.version += 1
        self.last = {"type": "pass", "color": self.current}
        self._next_turn()
        return self.last

    def _won_round(self, c: str) -> None:
        self.wins[c] += 1
        self.last["win"] = c
        self.last["reveal"] = {k: [s.to_dict() for s in v] for k, v in self.fleets.items()}
        if self.wins[c] > self.config["best_of"] // 2:
            self._finish()
            return
        self.last["round"] = {"n": self.round, "winner": c, "wins": dict(self.wins)}
        self.round += 1
        self.starter = 1 - self.starter
        self._new_round()

    def _finish(self) -> None:
        live = [c for c in self.order if not self.players[c].left]
        live.sort(key=lambda c: -self.wins[c])
        for c in live + self.forfeited[::-1]:
            self._rank(c)
        self.phase = "done"

    # ------------------------------------------------------------------ computer
    def _density(self, foe: str, me: str) -> dict:
        """How many ways the ships still afloat could cover each untried cell, given what's known."""
        shots = self.shots[foe]
        n = self.size
        sunk_cells = {c for s in self.fleets[foe] if s.sunk for c in s.cells}
        open_hits = {c for c, h in shots.items() if h and c not in sunk_cells}
        blocked = {c for c, h in shots.items() if not h} | sunk_cells
        empty_sonar, warm = set(), set()
        for r in self.radars[foe]:
            cells = {(r["x"] + i, r["y"] + j) for i in (-1, 0, 1) for j in (-1, 0, 1)}
            (warm if r["count"] else empty_sonar).update(cells)
        blocked |= empty_sonar
        left = [s.len for s in self.fleets[foe] if not s.sunk]
        dens: dict = {}
        for length in left:
            for d in "hv":
                for y in range(n - (length - 1 if d == "v" else 0)):
                    for x in range(n - (length - 1 if d == "h" else 0)):
                        cells = ship_cells(x, y, length, d)
                        if any(c in blocked for c in cells):
                            continue
                        k = sum(1 for c in cells if c in open_hits)
                        w = (1 + 30 * k * k) if open_hits else 1
                        for c in cells:
                            if c not in shots:
                                dens[c] = dens.get(c, 0) + w * (1.6 if c in warm else 1)
        return dens

    def auto_fire(self, skill: str | None = None) -> dict:
        """Played by the computer: easy guesses, medium hunts and finishes ships, hard plays the odds."""
        skill = skill or self.config["bots"]
        me = self.current
        foe = self.enemy(me)
        shots = self.shots[foe]
        n = self.size
        untried = [(x, y) for y in range(n) for x in range(n) if (x, y) not in shots]
        sunk_cells = {c for s in self.fleets[foe] if s.sunk for c in s.cells}
        open_hits = [c for c, h in shots.items() if h and c not in sunk_cells]
        rng = self.rng
        uses = self.uses[me]

        if skill == "easy":
            if open_hits and rng.random() < 0.7:
                near = [(a + i, b + j) for a, b in open_hits for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1))]
                near = [c for c in near if self._inside(*c) and c not in shots]
                if near:
                    return self.fire(*rng.choice(near))
            return self.fire(*rng.choice(untried))

        if skill == "medium":
            if open_hits:
                return self.fire(*self._target(open_hits, shots))
            if uses["bomb"] and rng.random() < 0.25:
                return self.fire(rng.randrange(1, n - 1), rng.randrange(1, n - 1), "bomb")
            shortest = min(s.len for s in self.fleets[foe] if not s.sunk)
            parity = [c for c in untried if (c[0] + c[1]) % shortest == 0] or untried
            return self.fire(*rng.choice(parity))

        dens = self._density(foe, me)
        if not dens:
            return self.fire(*rng.choice(untried))
        if not open_hits:
            area = lambda x, y: sum(dens.get((x + i, y + j), 0) for i in (-1, 0, 1) for j in (-1, 0, 1))  # noqa: E731
            centres = [(x, y) for y in range(1, n - 1) for x in range(1, n - 1)]
            if uses["radar"] and len(shots) >= n // 2:
                return self.fire(*max(centres, key=lambda c: (area(*c), rng.random())), "radar")
            if uses["bomb"] and len(shots) >= n:
                return self.fire(*max(centres, key=lambda c: (area(*c), rng.random())), "bomb")
            if uses["torpedo"] and len(shots) >= n * 2:
                best = max(range(n), key=lambda r: (sum(dens.get((x, r), 0) for x in range(n)), rng.random()))
                return self.fire(0, best, "torpedo", rng.choice(["right", "left"]))
        top = max(dens.values())
        return self.fire(*rng.choice([c for c, v in dens.items() if v == top]))

    def _target(self, open_hits: list, shots: dict) -> tuple[int, int]:
        """Finish a found ship: carry on along the line of hits, else try next to a hit."""
        hs = set(open_hits)
        options = []
        for a, b in open_hits:
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                if (a - dx, b - dy) in hs:                   # a line of hits: extend it
                    c = (a + dx, b + dy)
                    while c in hs:
                        c = (c[0] + dx, c[1] + dy)
                    if self._inside(*c) and c not in shots:
                        options.append(c)
        if not options:
            options = [(a + dx, b + dy) for a, b in open_hits for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))
                       if self._inside(a + dx, b + dy) and (a + dx, b + dy) not in shots]
        if not options:
            options = [(x, y) for y in range(self.size) for x in range(self.size) if (x, y) not in shots]
        return self.rng.choice(options)

    # ------------------------------------------------------------------ state
    def anim_seconds(self) -> float:
        last = self.last or {}
        if last.get("type") != "fire":
            return 0.3
        t = {"shot": 1.5, "bomb": 2.3, "torpedo": 1.4 + 0.07 * len(last.get("cells", [])), "radar": 2.0}[last["weapon"]]
        if last.get("sunk"):
            t += 1.0
        if last.get("win"):
            t += 2.0
        return t

    def _board(self, color: str, show: bool) -> dict:
        fleet = self.fleets[color] or []
        return {
            "ships": [s.to_dict() for s in fleet if show or s.sunk],
            "shots": [[x, y, hit] for (x, y), hit in self.shots[color].items()],
            "radars": list(self.radars[color]),
            "left": sorted((s.len for s in fleet if not s.sunk), reverse=True) if fleet else fleet_of(self.config),
        }

    def to_dict_for(self, colors=None) -> dict:
        mine = set(colors or [])
        reveal = self.over
        return {**super().to_dict(), "config": self.config, "size": self.size, "fleet": fleet_of(self.config),
                "wins": self.wins, "round": self.round,
                "placed": {c: self.placed(c) for c in self.order},
                "uses": self.uses,
                "boards": {c: self._board(c, reveal or c in mine) for c in self.order}}

    def to_dict(self) -> dict:
        return self.to_dict_for([])
