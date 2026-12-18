"""Fight Club: a real-time one-on-one 3D fighting game, decided on the server.

The game runs in ticks (30 a second). Each tick every fighter's input (stick, run, crouch, block and
button presses) moves them, starts attacks, and attacks that are in their active frames are checked
against the other fighter: reach, angle, height (high attacks miss a crouching fighter, low ones a
jumping one), dodges, blocks, parries. Hits damage one body part; hurt parts make a fighter weaker
(head: slower, arms: weaker punches, legs: slower feet and kicks, body: less stamina back).
The same code runs a match against the computer, between friends and in training, so they all play
by the same rules.
"""
from __future__ import annotations

import math
import random

from .game import GameError, Player, Rules
from .turngame import TurnGame

TICK = 30                       # ticks a second
DT = 1 / TICK
HALF = 3.4                      # the floor is a square from -HALF to HALF
BODY = 0.32                     # body radius: how close two fighters can stand
GRAVITY = -13.0
JUMP_V = 4.4

PARTS = ("head", "chest", "stomach", "larm", "rarm", "lleg", "rleg")
PART_HP = {"head": 100, "chest": 120, "stomach": 110, "larm": 90, "rarm": 90, "lleg": 100, "rleg": 100}
PART_WEIGHT = {"head": 1.25, "chest": 1.0, "stomach": 1.05, "larm": 0.6, "rarm": 0.6, "lleg": 0.7, "rleg": 0.7}

# start-up, active and recovery frames; damage, stamina, reach (m, from the body's edge), height,
# where it lands, push-back (m/s), and whether it knocks down. "next" is the following punch of a combo.
MOVES = {
    "jab":      dict(s=4, a=2, r=7, dmg=4, sta=4, reach=0.62, h="high", parts=("head", "head", "chest"), push=0.8, next="cross", hand=1),
    "cross":    dict(s=5, a=2, r=9, dmg=7, sta=6, reach=0.68, h="high", parts=("head", "chest"), push=1.2, next="hook", hand=1),
    "hook":     dict(s=6, a=2, r=11, dmg=9, sta=8, reach=0.55, h="high", parts=("head",), push=1.4, next="upper", hand=1),
    "upper":    dict(s=7, a=2, r=15, dmg=12, sta=11, reach=0.48, h="high", parts=("head",), push=2.4, down=True, hand=1),
    "body":     dict(s=5, a=2, r=10, dmg=7, sta=6, reach=0.55, h="mid", parts=("stomach", "stomach", "chest"), push=1.0, hand=1),
    "heavy":    dict(s=12, a=3, r=16, dmg=16, sta=16, reach=0.7, h="mid", parts=("chest", "stomach"), push=3.2, heavy=True, hand=1),
    "front":    dict(s=7, a=3, r=12, dmg=8, sta=8, reach=0.92, h="mid", parts=("stomach", "chest"), push=2.8, foot=1),
    "round":    dict(s=10, a=3, r=15, dmg=13, sta=13, reach=0.95, h="high", parts=("head", "chest", "larm"), push=2.0, foot=1),
    "low":      dict(s=6, a=2, r=11, dmg=6, sta=6, reach=0.88, h="low", parts=("lleg", "rleg"), push=0.6, foot=1),
    "sweep":    dict(s=9, a=3, r=18, dmg=7, sta=12, reach=0.95, h="low", parts=("lleg", "rleg"), push=0.8, down=True, foot=1),
    "jumpkick": dict(s=4, a=6, r=8, dmg=12, sta=12, reach=0.9, h="high", parts=("head", "chest"), push=2.6, foot=1, air=True),
    # specials, one per fighter
    "spin":     dict(s=11, a=4, r=16, dmg=18, sta=38, reach=1.0, h="high", parts=("head",), push=3.0, down=True, foot=1, special=True),
    "haymaker": dict(s=14, a=3, r=18, dmg=21, sta=38, reach=0.72, h="high", parts=("head",), push=3.4, down=True, hand=1, special=True),
    "rush":     dict(s=8, a=6, r=14, dmg=15, sta=38, reach=0.6, h="mid", parts=("chest", "stomach"), push=3.4, hand=1, special=True, dash=4.2),
    "palm":     dict(s=9, a=3, r=14, dmg=16, sta=38, reach=0.75, h="mid", parts=("chest",), push=4.4, down=True, hand=1, special=True),
}

# The weapons. Longer reach means a slower swing, and the shield trades hitting power for defence,
# so none of them is simply the best. "block" divides chip damage and stamina lost when guarding.
WEAPONS = {
    "none":   dict(name="Bare hands", reach=0.0, s=6, a=2, r=11, dmg=9, sta=8, h="high", parts=("head",), block=1.0, punch=1.0, speed=1.0, parry=5),
    "gloves": dict(name="Boxing gloves", reach=0.05, s=5, a=2, r=10, dmg=9, sta=7, h="high", parts=("head", "chest"), block=1.35, punch=1.12, speed=1.0, parry=6),
    "stick":  dict(name="Wooden stick", reach=0.45, s=7, a=3, r=13, dmg=8, sta=9, h="high", parts=("head", "larm", "rarm", "chest"), block=1.1, punch=0.95, speed=0.98, parry=5),
    "staff":  dict(name="Training staff", reach=0.8, s=8, a=3, r=14, dmg=12, sta=11, h="mid", parts=("chest", "stomach", "lleg", "rleg"), block=1.3, punch=0.9, speed=0.94, parry=6),
    "sword":  dict(name="Wooden sword", reach=0.7, s=8, a=3, r=14, dmg=12, sta=11, h="high", parts=("head", "chest", "larm", "rarm"), block=1.15, punch=0.9, speed=0.96, parry=6),
    "shield": dict(name="Shield", reach=0.2, s=6, a=2, r=12, dmg=10, sta=8, h="mid", parts=("chest", "head"), block=2.1, punch=0.85, speed=0.93, parry=9),
}

# Fighters: strength, speed, stamina and defence, a special move, and a build for the 3D body.
FIGHTERS = {
    "kai":   dict(name="Kai", style="Kickboxer", str=0.95, spd=1.1, sta=1.05, dfn=0.95, special="spin"),
    "brock": dict(name="Brock", style="Boxer", str=1.15, spd=0.92, sta=0.95, dfn=1.05, special="haymaker"),
    "mira":  dict(name="Mira", style="Karate", str=1.0, spd=1.06, sta=1.0, dfn=0.98, special="palm"),
    "diego": dict(name="Diego", style="Street fighter", str=1.06, spd=1.0, sta=1.02, dfn=0.97, special="rush"),
}

ARENAS = ("ring", "rooftop", "dojo", "forest", "warehouse", "beach")
LEVELS = {   # reaction (ticks), chance to guard, to dodge, to parry, combo length, aggression, reads whiffs
    "easy":   dict(react=15, guard=0.18, dodge=0.05, parry=0.0, combo=1, aggro=0.35, punish=0.1, think=0.25),
    "medium": dict(react=10, guard=0.42, dodge=0.14, parry=0.05, combo=2, aggro=0.5, punish=0.35, think=0.45),
    "hard":   dict(react=6, guard=0.68, dodge=0.28, parry=0.15, combo=3, aggro=0.6, punish=0.7, think=0.7),
    "expert": dict(react=3, guard=0.84, dodge=0.38, parry=0.3, combo=4, aggro=0.66, punish=0.92, think=0.9),
}
CHOICES = {
    "arena": ARENAS,
    "level": tuple(LEVELS),
    "weapons": ("on", "off"),
    "dummy": ("stand", "guard", "dodge", "fight"),     # what the training dummy does
}
NUMBERS = {"rounds": (3, 1, 5), "seconds": (60, 30, 99)}


def clean_pick(data) -> dict:
    data = data if isinstance(data, dict) else {}
    look = data.get("look") if isinstance(data.get("look"), dict) else {}
    ok = lambda v: isinstance(v, str) and len(v) == 7 and v[0] == "#" and all(ch in "0123456789abcdefABCDEF" for ch in v[1:])
    return {
        "fighter": data.get("fighter") if data.get("fighter") in FIGHTERS else "kai",
        "weapon": data.get("weapon") if data.get("weapon") in WEAPONS else "none",
        "look": {k: look[k] for k in ("top", "bottom", "gloves", "shoes") if ok(look.get(k))},
    }


def clean_config(data) -> dict:
    data = data if isinstance(data, dict) else {}
    cfg = {k: data[k] if data.get(k) in allowed else allowed[0] for k, allowed in CHOICES.items()}
    for k, (default, low, high) in NUMBERS.items():
        try:
            cfg[k] = max(low, min(high, int(data.get(k, default))))
        except (TypeError, ValueError, OverflowError):
            cfg[k] = default
    cfg["rounds"] |= 1
    picks = data.get("picks") if isinstance(data.get("picks"), dict) else {}
    cfg["picks"] = {c: clean_pick(picks.get(c)) for c in ("red", "yellow")}
    if cfg["weapons"] == "off":
        for p in cfg["picks"].values():
            p["weapon"] = "none"
    return cfg


class Fighter:
    def __init__(self, color: str, pick: dict, x: float):
        self.color = color
        self.pick = pick
        self.kind = FIGHTERS[pick["fighter"]]
        self.weapon = WEAPONS[pick["weapon"]]
        self.start_x = x
        self.stats = {"damage": 0, "taken": 0, "hits": 0, "attacks": 0, "blocks": 0, "dodges": 0, "parries": 0, "combo": 0, "knockdowns": 0}
        self.moves: dict[str, list[int]] = {}           # training: hits and damage per move
        self.reset()

    def reset(self) -> None:
        self.x, self.z, self.y = self.start_x, 0.0, 0.0
        self.vx = self.vz = self.vy = 0.0
        self.yaw = 0.0 if self.start_x < 0 else math.pi
        self.hp = 100.0
        self.parts = dict(PART_HP)
        self.stamina = 100.0
        self.act: str | None = None          # attack being thrown
        self.at = 0                          # ticks into it
        self.hit_done = False
        self.state = "stand"                 # stand, crouch, air, stun, down, getup, ko
        self.timer = 0                       # ticks left in stun / down / getup / dodge
        self.dodge = 0                       # ticks left of a dodge
        self.dodge_dir = (0.0, 0.0)
        self.guard = False
        self.guard_age = 99                  # ticks since block was pressed: a fresh block parries
        self.queue: str | None = None        # next punch of a combo
        self.counter = 0                     # ticks left in which a hit counts as a counter
        self.combo = 0
        self.speed = 0.0
        self.inp = {"f": 0.0, "s": 0.0, "run": False, "cr": False, "bl": False}
        self.press: list[tuple[str, int]] = []   # buttons waiting to be used, with ticks to live

    # ------------------------------------------------------------ condition
    def ratio(self, part: str) -> float:
        return self.parts[part] / PART_HP[part]

    def foot_speed(self) -> float:
        legs = (self.ratio("lleg") + self.ratio("rleg")) / 2
        return self.kind["spd"] * self.weapon["speed"] * (0.62 + 0.38 * legs)

    def punch_power(self) -> float:
        arms = (self.ratio("larm") + self.ratio("rarm")) / 2
        return self.kind["str"] * self.weapon["punch"] * (0.6 + 0.4 * arms)

    def kick_power(self) -> float:
        legs = (self.ratio("lleg") + self.ratio("rleg")) / 2
        return self.kind["str"] * (0.65 + 0.35 * legs)

    def slow(self) -> int:
        """A hurt head reacts slower: extra frames on every attack."""
        h = self.ratio("head")
        return 0 if h > 0.5 else 2 if h > 0.25 else 4

    def regen(self) -> float:
        body = (self.ratio("chest") + self.ratio("stomach")) / 2
        return 15 * self.kind["sta"] * (0.45 + 0.55 * body)

    def condition(self) -> str:
        if self.state == "ko":
            return "Knocked out"
        if self.ratio("head") < 0.35:
            return "Dazed"
        if min(self.ratio("lleg"), self.ratio("rleg")) < 0.4:
            return "Limping"
        if min(self.ratio("larm"), self.ratio("rarm")) < 0.4:
            return "Arms hurt"
        if self.stamina < 20:
            return "Exhausted"
        if (self.ratio("chest") + self.ratio("stomach")) / 2 < 0.45:
            return "Winded"
        return "Fresh" if self.hp > 70 else "Hurt" if self.hp > 35 else "In trouble"

    def busy(self) -> bool:
        return self.state in ("stun", "down", "getup", "ko") or self.dodge > 0

    def snap(self) -> list:
        return [round(self.x, 3), round(self.z, 3), round(self.y, 3), round(self.yaw, 3), self.act, self.at, self.state,
                round(self.hp, 1), round(self.stamina, 1), 2 if self.guard and self.state == "crouch" else 1 if self.guard else 0,
                self.dodge, round(self.speed, 2), self.combo, [round(self.parts[p]) for p in PARTS], self.timer]


class FightGame(TurnGame):
    """Two fighters, rounds, a clock. `step()` moves the world on by one tick."""
    first_phase = "intro"
    min_players = 1

    def __init__(self, players: list[Player], rules: Rules | None = None, teams: bool = False,
                 rng: random.Random | None = None, config: dict | None = None, training: bool = False):
        if len(players) not in (1, 2):
            raise GameError("A fight is one on one")
        # TurnGame.__init__ wants 2+ players and training has a dummy that is not a player: set the header here
        self.rules = rules or Rules()
        self.teams = False
        self.order = [p.color for p in players]
        self.players = {p.color: p for p in players}
        self.rng = rng or random.Random()
        self.turn_idx = 0
        self.phase = "intro"
        self.ranks: list[str] = []
        self.winner_team = None
        self.last = None
        self.version = 0
        self.captures = {c: 0 for c in self.order}
        self.forfeited: list[str] = []
        self.training = training
        self.config = clean_config(config)
        picks = self.config["picks"]
        sides = ["red", "yellow"]
        self.f = {c: Fighter(c, picks[c], -1.3 if c == "red" else 1.3) for c in sides}
        self.bots: dict[str, FightBot] = {}
        if training:
            self.bots["yellow"] = FightBot(self, "yellow", "medium", dummy=self.config["dummy"])
        for c, p in self.players.items():
            if p.is_bot:
                self.bots[c] = FightBot(self, c, self.config["level"])
        self.round = 1
        self.wins = {c: 0 for c in sides}
        self.clock = self.config["seconds"] * TICK
        self.wait = int(2.4 * TICK)                    # intro countdown
        self.tick = 0
        self.events: list[dict] = []
        self.round_winner: str | None = None
        self.draw = False

    # ---------------------------------------------------------- input
    def set_input(self, color: str, msg: dict) -> None:
        f = self.f.get(color)
        if not f:
            return
        num = lambda v: max(-1.0, min(1.0, float(v))) if isinstance(v, (int, float)) and math.isfinite(v) else 0.0
        if "f" in msg:
            f.inp["f"] = num(msg.get("f"))
            f.inp["s"] = num(msg.get("s"))
        for k in ("run", "cr", "bl"):
            if k in msg:
                was = f.inp[k]
                f.inp[k] = bool(msg.get(k))
                if k == "bl" and f.inp[k] and not was:
                    f.guard_age = 0
        a = msg.get("a")
        if a in ("punch", "kick", "heavy", "weapon", "special", "jump", "dodge") and len(f.press) < 4:
            f.press.append((a, 7))

    # ---------------------------------------------------------- the world
    def other(self, c: str) -> str:
        return "yellow" if c == "red" else "red"

    def step(self) -> list[dict]:
        """One tick. Returns what happened (hits, blocks...) for sounds and effects."""
        self.events = []
        self.tick += 1
        if self.over:
            return self.events
        for bot in self.bots.values():
            bot.think()
        if self.phase in ("intro", "roundend"):
            for f in self.f.values():
                self._physics(f, allow=False)
            self.wait -= 1
            if self.wait <= 0:
                if self.phase == "roundend":
                    self._next_round()
                else:
                    self.phase = "fight"
                    self.events.append({"k": "fight", "round": self.round})
            return self.events
        for c, f in self.f.items():
            self._control(f, self.f[self.other(c)])
        for c, f in self.f.items():
            self._physics(f)
        self._separate()
        for c, f in self.f.items():
            self._strike(f, self.f[self.other(c)])
        if not self.training:
            self.clock -= 1
            ko = [c for c, f in self.f.items() if f.hp <= 0]
            if ko or self.clock <= 0:
                self._end_round(ko)
        else:
            dummy = self.f["yellow"]
            if dummy.hp <= 0 and dummy.state == "ko" and dummy.timer <= 0:
                dummy.reset()
                dummy.x, dummy.z = self.f["red"].x + 1.6, self.f["red"].z
                self.events.append({"k": "dummy"})
        return self.events

    def _control(self, f: Fighter, o: Fighter) -> None:
        f.press = [(a, t - 1) for a, t in f.press if t > 1]
        f.guard_age += 1
        if f.counter:
            f.counter -= 1
        if f.state == "ko":
            return
        if f.state in ("stun", "down", "getup"):
            f.timer -= 1
            if f.timer <= 0:
                if f.state == "down":
                    f.state, f.timer = "getup", 16
                    self.events.append({"k": "getup", "c": f.color})
                else:
                    f.state = "stand"
            f.guard = False
            return
        if f.dodge:
            f.dodge -= 1
            return
        # face the other fighter unless an attack has committed to a direction
        if not f.act:
            f.yaw = math.atan2(o.z - f.z, o.x - f.x)
        inp = f.inp
        air = f.y > 0.01
        if not air:
            f.state = "crouch" if inp["cr"] else "stand"
        f.guard = inp["bl"] and not f.act and not air
        if f.guard:
            f.stamina = max(0.0, f.stamina - 3 * DT)
        # attacks in progress
        if f.act:
            mv = self.move(f, f.act)
            f.at += 1
            done = mv["s"] + mv["a"] + mv["r"] + f.slow()
            if f.queue and f.at >= mv["s"] + mv["a"]:
                nxt, f.queue = f.queue, None
                self._begin(f, nxt)
                return
            if f.at >= done:
                f.act = None
            elif mv.get("next") and f.at >= mv["s"] and self._take(f, "punch"):
                f.queue = mv["next"]
            return
        # buttons
        for a, _ in list(f.press):
            if self._button(f, a, o):
                self._take(f, a)
                break

    def _take(self, f: Fighter, a: str) -> bool:
        for i, (b, _) in enumerate(f.press):
            if b == a:
                del f.press[i]
                return True
        return False

    def _button(self, f: Fighter, a: str, o: Fighter) -> bool:
        air = f.y > 0.01
        inp = f.inp
        if a == "jump":
            if air or f.stamina < 6:
                return False
            f.vy = JUMP_V
            f.stamina -= 6
            f.state = "air"
            self.events.append({"k": "jump", "c": f.color})
            return True
        if a == "dodge":
            if air or f.stamina < 10:
                return False
            ang = f.yaw
            fx, fz = math.cos(ang), math.sin(ang)
            px, pz = -fz, fx
            if abs(inp["s"]) > 0.3:
                d = (px * math.copysign(1, inp["s"]), pz * math.copysign(1, inp["s"]))
            else:
                d = (-fx, -fz)
            f.dodge, f.dodge_dir = 10, d
            f.stamina -= 10
            f.act = None
            self.events.append({"k": "dodge", "c": f.color, "side": 0 if abs(inp["s"]) <= 0.3 else (1 if inp["s"] > 0 else -1)})
            return True
        name = None
        if air:
            name = "jumpkick" if a in ("kick", "special", "heavy") else None
        elif a == "punch":
            name = "body" if inp["cr"] else "jab"
        elif a == "kick":
            name = "low" if inp["cr"] else "round" if inp["f"] > 0.5 else "front"
        elif a == "heavy":
            name = "sweep" if inp["cr"] else "heavy"
        elif a == "weapon":
            name = "weapon"
        elif a == "special":
            name = f.kind["special"]
        if not name:
            return False
        mv = self.move(f, name)
        if f.stamina < mv["sta"] * (1 if mv.get("special") else 0.5):
            if a == "special" or f.stamina < 2:
                self.events.append({"k": "tired", "c": f.color})
                return True
        self._begin(f, name)
        return True

    def move(self, f: Fighter, name: str) -> dict:
        if name == "weapon":
            w = f.weapon
            return dict(s=w["s"], a=w["a"], r=w["r"], dmg=w["dmg"], sta=w["sta"], reach=0.55 + w["reach"], h=w["h"],
                        parts=w["parts"], push=2.0, weapon=True)
        return MOVES[name]

    def _begin(self, f: Fighter, name: str) -> None:
        mv = self.move(f, name)
        f.act, f.at, f.hit_done = name, 0, False
        f.stamina = max(0.0, f.stamina - mv["sta"])
        f.guard = False
        f.stats["attacks"] += 1
        self.events.append({"k": "swing", "c": f.color, "mv": name})

    def _physics(self, f: Fighter, allow: bool = True) -> None:
        inp = f.inp
        air = f.y > 0.01 or f.vy > 0
        tx = tz = 0.0
        moving = False
        if f.dodge:
            p = 5.2 if f.dodge > 4 else 2.0
            tx, tz = f.dodge_dir[0] * p, f.dodge_dir[1] * p
        elif allow and f.state in ("stand", "crouch", "air") and not (f.act and not air) and not f.guard:
            mag = math.hypot(inp["f"], inp["s"])
            if mag > 0.15:
                moving = True
                fx, fz = math.cos(f.yaw), math.sin(f.yaw)
                px, pz = -fz, fx
                run = inp["run"] and inp["f"] > 0.3 and f.stamina > 5 and f.state != "crouch"
                base = 3.3 if run else 1.75 if inp["f"] >= 0 else 1.35
                if f.state == "crouch":
                    base *= 0.45
                sp = base * f.foot_speed() * min(1.0, mag)
                vf, vs = inp["f"] / max(mag, 1), inp["s"] / max(mag, 1)
                tx, tz = (fx * vf + px * vs * 0.85) * sp, (fz * vf + pz * vs * 0.85) * sp
                if run:
                    f.stamina = max(0.0, f.stamina - 9 * DT)
        elif f.act and not air:
            mv = self.move(f, f.act)
            if mv.get("dash") and mv["s"] - 2 <= f.at < mv["s"] + mv["a"]:
                tx, tz = math.cos(f.yaw) * mv["dash"], math.sin(f.yaw) * mv["dash"]
        # knock-back and slide out
        if f.state in ("stun", "down", "ko") or (f.vx or f.vz) and not moving and not f.dodge and not tx:
            f.vx *= 0.82
            f.vz *= 0.82
        else:
            k = 0.35 if not air else 0.06
            f.vx += (tx - f.vx) * k
            f.vz += (tz - f.vz) * k
        f.x += f.vx * DT
        f.z += f.vz * DT
        if air or f.vy:
            f.vy += GRAVITY * DT
            f.y += f.vy * DT
            if f.y <= 0:
                f.y, f.vy = 0.0, 0.0
                if f.state == "air":
                    f.state = "stand"
                if f.act and self.move(f, f.act).get("air"):
                    f.act = None
                self.events.append({"k": "land", "c": f.color})
        f.x = max(-HALF, min(HALF, f.x))
        f.z = max(-HALF, min(HALF, f.z))
        f.speed = math.hypot(f.vx, f.vz)
        if not f.act and not f.guard and f.state not in ("stun", "down", "ko") and not inp["run"]:
            f.stamina = min(100.0, f.stamina + f.regen() * DT * (0.6 if moving else 1.0))

    def _separate(self) -> None:
        a, b = self.f["red"], self.f["yellow"]
        dx, dz = b.x - a.x, b.z - a.z
        d = math.hypot(dx, dz) or 1e-6
        if d < BODY * 2 and abs(a.y - b.y) < 1.0:
            push = (BODY * 2 - d) / 2
            nx, nz = dx / d, dz / d
            a.x -= nx * push; a.z -= nz * push
            b.x += nx * push; b.z += nz * push
            for f in (a, b):
                f.x = max(-HALF, min(HALF, f.x)); f.z = max(-HALF, min(HALF, f.z))

    # ---------------------------------------------------------- hits
    def _strike(self, f: Fighter, o: Fighter) -> None:
        if not f.act or f.hit_done:
            return
        mv = self.move(f, f.act)
        if not (mv["s"] <= f.at < mv["s"] + mv["a"]):
            return
        dx, dz = o.x - f.x, o.z - f.z
        dist = math.hypot(dx, dz)
        if dist > mv["reach"] + BODY * 2:
            return
        facing = (math.cos(f.yaw) * dx + math.sin(f.yaw) * dz) / (dist or 1)
        if facing < math.cos(math.radians(40)):
            return
        if o.state in ("down", "getup", "ko"):
            return
        if o.dodge and o.dodge > 2:
            f.hit_done = True
            o.stats["dodges"] += 1
            self.events.append({"k": "miss", "c": f.color, "by": o.color, "why": "dodge"})
            return
        if mv["h"] == "high" and o.state == "crouch":
            f.hit_done = True
            o.stats["dodges"] += 1
            self.events.append({"k": "miss", "c": f.color, "by": o.color, "why": "duck"})
            return
        if mv["h"] == "low" and o.y > 0.2:
            f.hit_done = True
            o.stats["dodges"] += 1
            self.events.append({"k": "miss", "c": f.color, "by": o.color, "why": "jump"})
            return
        f.hit_done = True
        power = (f.kick_power() if mv.get("foot") else f.punch_power() if mv.get("hand") else f.kind["str"])
        dmg = mv["dmg"] * power
        nx, nz = dx / (dist or 1), dz / (dist or 1)
        low_guard = o.state == "crouch"
        guarded = o.guard and (mv["h"] == "mid" or (mv["h"] == "high" and not low_guard) or (mv["h"] == "low" and low_guard))
        if guarded and o.guard_age <= o.weapon["parry"] and not mv.get("heavy") and not mv.get("special"):
            # parry: the attacker is left open, and the next hit counts double-ish
            f.state, f.timer, f.act = "stun", 20, None
            o.counter = 24
            o.stats["parries"] += 1
            self.events.append({"k": "parry", "c": o.color, "by": f.color})
            return
        if guarded:
            block = o.weapon["block"] * o.kind["dfn"]
            chip = dmg * 0.12 / block
            o.stamina -= dmg * (1.6 if mv.get("heavy") else 0.8) / block
            o.stats["blocks"] += 1
            part = "larm" if self.rng.random() < 0.5 else "rarm"
            o.parts[part] = max(0.0, o.parts[part] - chip * 2)
            o.hp = max(0.0, o.hp - chip)
            o.vx, o.vz = nx * mv["push"] * 0.45, nz * mv["push"] * 0.45
            broke = o.stamina <= 0
            if broke:
                o.stamina = 0
                o.state, o.timer, o.guard = "stun", 26, False
            self.events.append({"k": "block", "c": o.color, "by": f.color, "mv": f.act, "broke": broke})
            return
        counter = f.counter > 0
        if counter:
            dmg *= 1.3
            f.counter = 0
        part = self.rng.choice(mv["parts"])
        if mv["h"] == "low" or part in ("lleg", "rleg"):
            part = "lleg" if self.rng.random() < 0.5 else "rleg"
        dmg /= o.kind["dfn"]
        lost = dmg * PART_WEIGHT[part]
        o.parts[part] = max(0.0, o.parts[part] - dmg * 1.6)
        o.hp = max(0.0, o.hp - lost)
        o.stamina = max(0.0, o.stamina - dmg * (0.9 if part in ("chest", "stomach") else 0.3))
        was_stunned = o.state == "stun"
        f.combo = f.combo + 1 if was_stunned else 1
        f.stats["combo"] = max(f.stats["combo"], f.combo)
        f.stats["hits"] += 1
        f.stats["damage"] += round(lost, 1)
        o.stats["taken"] += round(lost, 1)
        m = f.moves.setdefault(f.act, [0, 0.0])
        m[0] += 1
        m[1] = round(m[1] + lost, 1)
        o.act, o.queue, o.guard, o.dodge = None, None, False, 0
        o.vx, o.vz = nx * mv["push"], nz * mv["push"]
        if o.hp <= 0:
            o.state, o.timer = "ko", (int(1.4 * TICK) if self.training else 999)
            o.vy = 2.0 if o.y < 0.05 else o.vy
            f.stats["knockdowns"] += 1
        elif mv.get("down") or (mv.get("air") and dmg > 10):
            o.state, o.timer = "down", 34
            f.stats["knockdowns"] += 1
        else:
            o.state, o.timer = "stun", int(9 + dmg * 0.7)
        self.events.append({"k": "hit", "c": o.color, "by": f.color, "mv": f.act, "part": part, "dmg": round(lost, 1),
                            "combo": f.combo, "counter": counter, "down": o.state in ("down", "ko")})

    # ---------------------------------------------------------- rounds
    def _end_round(self, ko: list[str]) -> None:
        a, b = self.f["red"], self.f["yellow"]
        if len(ko) == 1:
            win = self.other(ko[0])
        elif abs(a.hp - b.hp) < 0.05:
            win = None
        else:
            win = "red" if a.hp > b.hp else "yellow"
        self.round_winner = win
        if win:
            self.wins[win] += 1
        need = self.config["rounds"] // 2 + 1
        self.events.append({"k": "round", "winner": win, "ko": bool(ko), "round": self.round, "wins": dict(self.wins)})
        self.version += 1
        self.last = {"type": "round", "winner": win, "ko": bool(ko), "round": self.round}
        if win and self.wins[win] >= need:
            self._finish(win)
            return
        if self.round >= self.config["rounds"] + 2:           # too many draws: closest wins
            best = max(self.wins, key=lambda c: (self.wins[c], self.f[c].hp))
            self._finish(best if self.wins["red"] != self.wins["yellow"] else None)
            return
        self.phase = "roundend"
        self.wait = int(3.2 * TICK)

    def _next_round(self) -> None:
        self.round += 1
        for f in self.f.values():
            f.reset()
        self.clock = self.config["seconds"] * TICK
        self.phase = "intro"
        self.wait = int(2.0 * TICK)
        self.round_winner = None

    def _finish(self, win: str | None) -> None:
        self.phase = "done"
        if win is None:
            self.draw = True
            order = list(self.order)
        else:
            order = [win] + [c for c in self.order if c != win]
        for c in order:
            if c in self.players and self.players[c].rank is None:
                self._rank(c)
        self.version += 1
        self.last = {"type": "over", "winner": win}

    def forfeit(self, color: str) -> dict | None:
        if self.over:
            raise GameError("The game is already over")
        self.players[color].left = True
        self.forfeited.append(color)
        if self.training:
            self.phase = "done"
            self._rank(color)
        else:
            self._finish(self.other(color))
        self.last = {"type": "forfeit", "color": color}
        return self.last

    def snapshot(self) -> dict:
        return {"type": "fs", "t": self.tick, "ph": self.phase, "clock": max(0, self.clock), "round": self.round,
                "wins": self.wins, "f": {c: f.snap() for c, f in self.f.items()}, "ev": self.events}

    def to_dict(self) -> dict:
        return {**super().to_dict(), "turn": "red", "config": self.config, "training": self.training,
                "round": self.round, "wins": self.wins, "draw": self.draw,
                "stats": {c: f.stats for c, f in self.f.items()},
                "moves": {c: f.moves for c, f in self.f.items()} if self.training else None,
                "final": {c: {"hp": round(f.hp, 1), "parts": {p: round(f.parts[p]) for p in PARTS}, "condition": f.condition()} for c, f in self.f.items()},
                "snap": self.snapshot()}


class FightBot:
    """A computer fighter. It only sees what a person could: it notices an attack a few frames after it
    starts (fewer on harder levels), then guards, ducks, jumps or steps away, and attacks when in range."""

    def __init__(self, game: FightGame, color: str, level: str, dummy: str | None = None):
        self.g = game
        self.c = color
        self.lv = LEVELS.get(level, LEVELS["medium"])
        self.dummy = dummy
        self.rng = game.rng
        self.style = self.rng.choice(("aggressive", "balanced", "defensive"))
        self.seen: tuple | None = None          # (attack, tick it was noticed, decision)
        self.plan_until = 0
        self.want = (0.0, 0.0)
        self.chain = 0

    def think(self) -> None:
        g = self.g
        me, o = g.f[self.c], g.f[g.other(self.c)]
        inp = {"f": 0.0, "s": 0.0, "run": False, "cr": False, "bl": False}
        if g.phase != "fight" or me.busy() and me.state != "stun":
            g.set_input(self.c, inp)
            return
        lv = self.lv
        dist = math.hypot(o.x - me.x, o.z - me.z) - BODY * 2
        if self.dummy == "stand":
            g.set_input(self.c, inp)
            return
        # --- defence: see the attack after the reaction time, then decide once
        if o.act:
            mv = g.move(o, o.act)
            key = (o.act, g.tick - o.at)
            if self.seen is None or self.seen[0] != key:
                self.seen = (key, g.tick + lv["react"] + self.rng.randint(0, 3), self._defend_choice(mv, dist))
            seen_at, choice = self.seen[1], self.seen[2]
            if g.tick >= seen_at and o.at < mv["s"] + mv["a"] and dist < mv["reach"] + 0.5:
                if self.dummy in ("guard", None) or self.dummy == "fight":
                    if choice == "guard":
                        inp["bl"] = True
                        inp["cr"] = mv["h"] == "low"
                        if not me.inp["bl"] and self.rng.random() > lv["parry"] and o.at < mv["s"] - 3:
                            return                          # not yet: a guard raised at the last moment parries
                        g.set_input(self.c, inp)
                        return
                if self.dummy in ("dodge", None, "fight"):
                    if choice == "duck" and mv["h"] == "high":
                        inp["cr"] = True
                        g.set_input(self.c, inp)
                        return
                    if choice == "jump" and mv["h"] == "low":
                        g.set_input(self.c, {**inp, "a": "jump"})
                        return
                    if choice == "dodge" and me.stamina > 15:
                        g.set_input(self.c, {**inp, "s": self.rng.choice((-1, 1)), "a": "dodge"})
                        return
                if self.dummy == "guard":
                    inp["bl"] = True
                    inp["cr"] = mv["h"] == "low"
                    g.set_input(self.c, inp)
                    return
        if self.dummy in ("guard", "dodge"):
            g.set_input(self.c, inp)
            return
        # --- offence and footwork
        if me.state == "stun":
            g.set_input(self.c, inp)
            return
        tired = me.stamina < 22
        aggro = lv["aggro"] + (0.15 if self.style == "aggressive" else -0.15 if self.style == "defensive" else 0)
        punish = bool(o.act) and o.at > g.move(o, o.act)["s"] + g.move(o, o.act)["a"]      # a whiffed attack is recovering
        best = self._range_move(me)
        if g.tick < self.plan_until:
            inp["f"], inp["s"] = self.want
        else:
            if tired:
                self.want = (-0.8, self.rng.choice((-0.6, 0.6)))
            elif dist > best + 0.15:
                self.want = (1.0, self.rng.uniform(-0.3, 0.3))
            elif dist < best - 0.35:
                self.want = (-0.7, self.rng.uniform(-0.5, 0.5))
            else:
                self.want = (self.rng.uniform(-0.3, 0.4), self.rng.choice((-0.7, 0, 0, 0.7)))
            self.plan_until = g.tick + self.rng.randint(5, 14)
            inp["f"], inp["s"] = self.want
        inp["run"] = dist > 2.2 and not tired and self.style != "defensive"
        attack = None
        if not tired and not me.act and dist < best + 0.1:
            chance = aggro * 0.22 * (2.4 if punish and self.rng.random() < lv["punish"] else 1)
            if o.state in ("stun",) and self.chain < lv["combo"]:
                chance = 0.9
            if self.rng.random() < chance:
                attack = self._pick_attack(me, o, dist)
        if me.act and me.act in ("jab", "cross", "hook") and self.chain < lv["combo"] and me.at >= g.move(me, me.act)["s"]:
            if o.state == "stun" or self.rng.random() < 0.15 * lv["combo"]:
                attack = ("punch", False)
        if attack:
            name, crouch = attack
            inp["cr"] = crouch
            if name == "round":
                inp["f"], name = 1.0, "kick"
            self.chain = self.chain + 1 if me.act else 1
            g.set_input(self.c, {**inp, "a": name})
            return
        if not me.act:
            self.chain = 0
        g.set_input(self.c, inp)

    def _defend_choice(self, mv: dict, dist: float) -> str:
        lv = self.lv
        r = self.rng.random()
        if r < lv["dodge"]:
            return "jump" if mv["h"] == "low" else "duck" if mv["h"] == "high" and self.rng.random() < 0.5 else "dodge"
        shield = 0.2 if self.g.f[self.c].weapon is WEAPONS["shield"] else 0
        if r < lv["dodge"] + lv["guard"] + shield:
            return "guard"
        return "none"

    def _range_move(self, me: Fighter) -> float:
        w = me.weapon
        if w["reach"] > 0.3:
            return 0.45 + w["reach"]
        return 0.55 if me.kind["special"] in ("haymaker", "rush") else 0.75

    def _pick_attack(self, me: Fighter, o: Fighter, dist: float) -> tuple[str, bool]:
        r = self.rng.random()
        if me.stamina > 60 and r < 0.08 * self.lv["think"] + 0.02:
            return ("special", False)
        if me.weapon["reach"] > 0.3 and dist > 0.6:
            return ("weapon", False)
        if o.guard and self.rng.random() < self.lv["think"]:
            # a guarding opponent: go low, or a heavy blow to drain the guard
            return ("kick", True) if o.state != "crouch" else ("punch", False)
        if dist > 0.7:
            return self.rng.choice((("kick", False), ("round", False), ("kick", True)))
        choices = [("punch", False), ("punch", False), ("punch", True), ("heavy", False), ("kick", False), ("heavy", True)]
        if me.weapon["reach"] > 0:
            choices.append(("weapon", False))
        return self.rng.choice(choices)
