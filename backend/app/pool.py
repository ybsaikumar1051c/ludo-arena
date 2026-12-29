"""8-Ball Pool for two players: table physics with spin, the rules of 8-ball, and a computer player.

The table's playing surface is 1000 x 500 (a 2:1 table; 1 unit is about 2.5 mm). Balls 0 (cue), 1-7 solids,
8 the black, 9-15 stripes. The server runs every shot and sends the result as sampled frames, so clients
only replay it and can never disagree with the score.
"""
from __future__ import annotations

import math
import random

from .game import GameError, Player, Rules
from .turngame import TurnGame

W, H = 1000.0, 500.0
R = 11.25                       # ball radius
KITCHEN = 250.0                 # the head string: breaking from behind it
FOOT = (750.0, 250.0)
HEAD = (250.0, 250.0)
DT = 1 / 240
SAMPLE = 8                      # one frame for the client every 8 steps (30 per second)
MAX_STEPS = 240 * 12
V_MAX = 3800.0
ROLL = 230.0                    # rolling resistance, units/s^2
DRAG = 0.12                     # a little extra speed lost per second
E_BALL = 0.95
E_RAIL = 0.78
RAIL_GRIP = 0.96                # tangential speed kept on a cushion
SPIN_GRIP = 2600.0              # how fast follow/draw turns into motion, units/s^2
C, S, J = 30.0, 25.0, 20.0      # corner mouth along each rail, half a side mouth, jaw depth
OUT = 4.0                       # a centre this far beyond the cushion line has dropped

SEGMENTS = (
    # cushions
    (C, 0, 500 - S, 0), (500 + S, 0, W - C, 0), (C, H, 500 - S, H), (500 + S, H, W - C, H),
    (0, C, 0, H - C), (W, C, W, H - C),
    # corner jaws
    (C, 0, C - 12, -J), (0, C, -J, C - 12), (W - C, 0, W - C + 12, -J), (W, C, W + J, C - 12),
    (C, H, C - 12, H + J), (0, H - C, -J, H - C + 12), (W - C, H, W - C + 12, H + J), (W, H - C, W + J, H - C + 12),
    # side jaws
    (500 - S, 0, 500 - S + 4, -16), (500 + S, 0, 500 + S - 4, -16),
    (500 - S, H, 500 - S + 4, H + 16), (500 + S, H, 500 + S - 4, H + 16),
)
POCKETS = ((-12, -12), (500, -20), (W + 12, -12), (-12, H + 12), (500, H + 20), (W + 12, H + 12))
AIM = ((4, 4), (500, -6), (W - 4, 4), (4, H - 4), (500, H + 6), (W - 4, H - 4))   # where the computer sends balls

SOLIDS = set(range(1, 8))
STRIPES = set(range(9, 16))
GROUP = {"solids": SOLIDS, "stripes": STRIPES}

CHOICES = {"rules": ("casual", "pro"), "bots": ("medium", "easy", "hard")}
NUMBERS = {"best_of": (1, 1, 5)}
WOBBLE = {"easy": 0.035, "medium": 0.012, "hard": 0.004}


def clean_config(data: dict | None) -> dict:
    data = data if isinstance(data, dict) else {}
    cfg = {k: data[k] if data.get(k) in allowed else allowed[0] for k, allowed in CHOICES.items()}
    for k, (default, low, high) in NUMBERS.items():
        try:
            cfg[k] = max(low, min(high, int(data.get(k, default))))
        except (TypeError, ValueError, OverflowError):
            cfg[k] = default
    cfg["best_of"] |= 1
    return cfg


def rack(rng: random.Random) -> dict[int, tuple[float, float]]:
    """Triangle with its apex on the foot spot: 8 in the middle, a solid and a stripe in the back corners."""
    gap = 2 * R + 0.15
    spots = [(FOOT[0] + row * gap * math.sqrt(3) / 2, FOOT[1] + (k - row / 2) * gap)
             for row in range(5) for k in range(row + 1)]
    rest = [n for n in range(1, 16) if n != 8]
    rng.shuffle(rest)
    corner_a = next(n for n in rest if n in SOLIDS)
    corner_b = next(n for n in rest if n in STRIPES)
    if rng.random() < 0.5:
        corner_a, corner_b = corner_b, corner_a
    rest = [n for n in rest if n not in (corner_a, corner_b)]
    order = rest[:4] + [8] + rest[4:]           # spot 4 is the middle of row 3
    order = order[:10] + [corner_a] + order[10:13] + [corner_b]
    balls = {n: (round(x, 2), round(y, 2)) for n, (x, y) in zip(order, spots)}
    balls[0] = HEAD
    return balls


def simulate(balls: dict[int, tuple[float, float]], vx0: float, vy0: float, spin_x: float, spin_y: float) -> dict:
    """Runs a shot from `balls` with the cue ball moving at (vx0, vy0). Pure: returns everything that happened."""
    ids = sorted(balls)
    n = len(ids)
    xs = [float(balls[i][0]) for i in ids]
    ys = [float(balls[i][1]) for i in ids]
    vx = [0.0] * n
    vy = [0.0] * n
    cue = ids.index(0)
    vx[cue], vy[cue] = vx0, vy0
    alive = [True] * n
    side = spin_x                               # english, used up on the cushions
    follow = None                               # (x, y) velocity still stored as top/back spin after first contact
    first_hit = None
    rail_after = False
    rails_before = 0
    potted: list[tuple[int, int]] = []
    events: list[list] = []
    frames: list[list] = [[v for i in range(n) for v in (ids[i], round(xs[i]), round(ys[i]))]]
    shown = [(round(xs[i]), round(ys[i])) for i in range(n)]
    steps = 0
    two_r2 = (2 * R) ** 2
    lo, hix, hiy = R + 1, W - R - 1, H - R - 1
    while steps < MAX_STEPS:
        steps += 1
        fast = max((abs(vx[i]) + abs(vy[i]) for i in range(n) if alive[i]), default=0)
        if fast == 0 and not follow:
            break
        sub = 1 + int(fast * DT / 5)
        dt = DT / sub
        frame = (steps - 1) // SAMPLE + 1
        for _ in range(sub):
            if follow:
                fx, fy = follow
                size = math.hypot(fx, fy)
                take = min(size, SPIN_GRIP * dt)
                vx[cue] += fx / size * take
                vy[cue] += fy / size * take
                follow = None if size - take < 1 else (fx * (size - take) / size, fy * (size - take) / size)
            for i in range(n):
                if not alive[i]:
                    continue
                if vx[i] == 0 and vy[i] == 0:
                    continue
                xs[i] += vx[i] * dt
                ys[i] += vy[i] * dt
                sp = math.hypot(vx[i], vy[i])
                lose = ROLL * dt + sp * DRAG * dt
                if sp <= lose:
                    vx[i] = vy[i] = 0.0
                else:
                    k = (sp - lose) / sp
                    vx[i] *= k
                    vy[i] *= k
                x, y = xs[i], ys[i]
                if x < -OUT or x > W + OUT or y < -OUT or y > H + OUT:
                    alive[i] = False
                    vx[i] = vy[i] = 0.0
                    p = min(range(6), key=lambda q: (POCKETS[q][0] - x) ** 2 + (POCKETS[q][1] - y) ** 2)
                    potted.append((ids[i], p))
                    events.append([frame, "pot", ids[i], p])
                    if i == cue:
                        follow = None
                    continue
                if lo < x < hix and lo < y < hiy:
                    continue
                for ax, ay, bx, by in SEGMENTS:
                    dx, dy = bx - ax, by - ay
                    t = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)
                    t = 0.0 if t < 0 else 1.0 if t > 1 else t
                    cx, cy = ax + t * dx - x, ay + t * dy - y
                    d2 = cx * cx + cy * cy
                    if d2 >= R * R:
                        continue
                    d = math.sqrt(d2) or 1e-6
                    nx, ny = -cx / d, -cy / d       # from the cushion towards the ball
                    vn = vx[i] * nx + vy[i] * ny
                    xs[i] += nx * (R - d)
                    ys[i] += ny * (R - d)
                    x, y = xs[i], ys[i]
                    if vn >= 0:
                        continue
                    tx, ty = -ny, nx
                    vt = (vx[i] * tx + vy[i] * ty) * RAIL_GRIP
                    if i == cue and side:
                        # english: the ball comes off the cushion pushed to the side the cue struck it
                        ix, iy = vx[i], vy[i]
                        sp = math.hypot(ix, iy) or 1.0
                        rx, ry = -iy / sp, ix / sp
                        vt += side * 0.32 * -vn * (rx * tx + ry * ty)
                        side *= 0.5
                    vx[i] = vt * tx - vn * E_RAIL * nx
                    vy[i] = vt * ty - vn * E_RAIL * ny
                    if -vn > 30:
                        events.append([frame, "rail", ids[i], round(-vn)])
                    if first_hit is not None:
                        rail_after = True
                    elif i == cue:
                        rails_before += 1
            for i in range(n):
                if not alive[i]:
                    continue
                for j in range(i + 1, n):
                    if not alive[j]:
                        continue
                    dx = xs[j] - xs[i]
                    if dx > 2 * R or dx < -2 * R:
                        continue
                    dy = ys[j] - ys[i]
                    d2 = dx * dx + dy * dy
                    if d2 >= two_r2:
                        continue
                    if vx[i] == 0 and vy[i] == 0 and vx[j] == 0 and vy[j] == 0:
                        continue
                    d = math.sqrt(d2) or 1e-6
                    nx, ny = dx / d, dy / d
                    push = (2 * R - d) / 2
                    xs[i] -= nx * push
                    ys[i] -= ny * push
                    xs[j] += nx * push
                    ys[j] += ny * push
                    rel = (vx[i] - vx[j]) * nx + (vy[i] - vy[j]) * ny
                    if rel <= 0:
                        continue
                    if (i == cue or j == cue) and first_hit is None:
                        first_hit = ids[j if i == cue else i]
                        # top or back spin: stun at the start, it turns into natural roll as the ball travels
                        sp = math.hypot(vx[cue], vy[cue]) or 1.0
                        roll = 1 - math.exp(-steps * DT / 1.2)
                        f = spin_y * (1 - roll) + 0.28 * roll
                        follow = (vx[cue] * f * 0.8, vy[cue] * f * 0.8) if abs(f) > 0.01 else None
                    imp = (1 + E_BALL) / 2 * rel
                    vx[i] -= imp * nx
                    vy[i] -= imp * ny
                    vx[j] += imp * nx
                    vy[j] += imp * ny
                    if rel > 20:
                        events.append([frame, "hit", ids[i], ids[j], round(rel)])
        if steps % SAMPLE == 0:
            out = []
            for i in range(n):
                if alive[i]:
                    p = (round(xs[i]), round(ys[i]))
                    if p != shown[i]:
                        shown[i] = p
                        out += [ids[i], p[0], p[1]]
            frames.append(out)
    out = []
    for i in range(n):
        if alive[i]:
            p = (round(xs[i]), round(ys[i]))
            if p != shown[i]:
                out += [ids[i], p[0], p[1]]
    frames.append(out)
    end = {ids[i]: (round(xs[i], 1), round(ys[i], 1)) for i in range(n) if alive[i]}
    return {"balls": end, "frames": frames, "events": events, "potted": potted, "first": first_hit,
            "rail": rail_after, "steps": steps}


def is_free(balls: dict, x: float, y: float, skip: int = 0) -> bool:
    return R <= x <= W - R and R <= y <= H - R and all(
        (bx - x) ** 2 + (by - y) ** 2 >= (2 * R + 0.5) ** 2 for k, (bx, by) in balls.items() if k != skip)


def free_spot(balls: dict, x: float, y: float, skip: int = 0) -> tuple[float, float]:
    """The free place nearest to (x, y), searched along the length of the table."""
    for k in range(400):
        for sx in (1, -1):
            px = x + sx * k * 2.5
            if is_free(balls, px, y, skip):
                return (px, y)
    return (x, y)


def clear_path(balls: dict, ax, ay, bx, by, skip: set) -> bool:
    dx, dy = bx - ax, by - ay
    len2 = dx * dx + dy * dy or 1.0
    for k, (x, y) in balls.items():
        if k in skip:
            continue
        t = min(1.0, max(0.0, ((x - ax) * dx + (y - ay) * dy) / len2))
        if (ax + t * dx - x) ** 2 + (ay + t * dy - y) ** 2 < (2 * R - 0.5) ** 2:
            return False
    return True


class PoolGame(TurnGame):
    first_phase = "aim"

    def __init__(self, players: list[Player], rules: Rules | None = None, teams: bool = False,
                 rng: random.Random | None = None, config: dict | None = None):
        if len(players) != 2:
            raise GameError("8-Ball Pool is for two players")
        super().__init__(players, rules, False, rng)
        self.config = clean_config(config)
        self.wins = {c: 0 for c in self.order}
        self.round = 1
        self.breaker = 0
        self.shots = 0
        self._new_rack()

    def _new_rack(self) -> None:
        self.balls = rack(self.rng)
        self.groups: dict[str, str | None] = {c: None for c in self.order}
        self.in_hand = True
        self.breaking = True
        self.turn_idx = self.breaker
        self.phase = "aim"

    def other(self, c: str) -> str:
        return self.order[1 - self.order.index(c)]

    def targets(self, c: str | None = None) -> set[int]:
        """Balls the player may hit first (and wants to pocket)."""
        c = c or self.current
        g = self.groups[c]
        on = set(self.balls) - {0}
        if g is None:
            return on - {8} or {8}
        own = GROUP[g] & on
        return own or {8}

    # ------------------------------------------------------------------ shooting
    def shoot(self, angle, power, spin_x=0, spin_y=0, place=None) -> dict:
        if self.over or self.phase != "aim":
            raise GameError("You can't shoot now")
        try:
            angle, power, spin_x, spin_y = (float(v) for v in (angle, power, spin_x or 0, spin_y or 0))
        except (TypeError, ValueError, OverflowError):
            raise GameError("Bad shot") from None
        if not all(map(math.isfinite, (angle, power, spin_x, spin_y))) or not -0.001 <= power <= 1.001:
            raise GameError("Bad shot")
        size = math.hypot(spin_x, spin_y)
        if size > 1:
            spin_x, spin_y = spin_x / size, spin_y / size
        power = min(1.0, max(0.03, power))
        if place is not None:
            if not self.in_hand:
                raise GameError("You can only move the cue ball after a foul")
            try:
                px, py = (float(v) for v in place)
            except (TypeError, ValueError, OverflowError):
                raise GameError("Bad cue ball place") from None
            if not (math.isfinite(px) and math.isfinite(py)) or not is_free(self.balls, px, py):
                raise GameError("The cue ball can't go there")
            if self.breaking and px > KITCHEN:
                raise GameError("Break from behind the line")
            self.balls[0] = (round(px, 1), round(py, 1))
        c = self.current
        start = dict(self.balls)
        speed = power * V_MAX
        res = simulate(self.balls, math.cos(angle) * speed, math.sin(angle) * speed, spin_x, spin_y)
        self.version += 1
        self.shots += 1
        self.last = {"type": "pool", "color": c, "angle": round(angle, 4), "power": round(power, 3),
                     "spin": [round(spin_x, 2), round(spin_y, 2)], "frames": res["frames"], "events": res["events"],
                     "steps": res["steps"], "potted": [n for n, _ in res["potted"]], "first": res["first"],
                     "foul": None, "result": "", "again": False, "won": None, "round": None,
                     "break": self.breaking, "start": [[k, x, y] for k, (x, y) in sorted(start.items())]}
        self._judge(c, res)
        return self.last

    def _judge(self, c: str, res: dict) -> None:
        last, cfg = self.last, self.config
        targets = self.targets(c)
        cleared = targets == {8}
        group_before = self.groups[c]
        potted = [n for n, _ in res["potted"]]
        balls = res["balls"]
        scratch = 0 in potted
        first = res["first"]
        foul = None
        if scratch:
            foul = "Scratch: the cue ball went in"
        elif first is None:
            foul = "The cue ball hit nothing"
        elif first not in targets:
            foul = "Hit the 8 first" if first == 8 else "Hit the wrong ball first"
        elif cfg["rules"] == "pro" and not res["rail"] and not [n for n in potted if n != 0]:
            foul = "No ball hit a cushion"
        breaking = self.breaking
        self.breaking = False

        if 8 in potted:
            if breaking:                       # an 8 on the break comes back to the foot spot
                balls[8] = free_spot(balls, *FOOT)
                potted.remove(8)
                last["respot"] = [8, *balls[8]]
            else:
                self.balls = balls
                win = cleared and not foul and group_before is not None
                last["result"] = "Pocketed the 8!" if win else "Pocketed the 8 too early" if not foul else f"{foul} on the 8"
                last["foul"] = foul
                self._won_rack(c if win else self.other(c))
                return
        if scratch:
            balls[0] = free_spot(balls, *HEAD)
        self.balls = balls
        own_potted = [n for n in potted if n not in (0, 8)]
        if not foul and self.groups[c] is None and not breaking and own_potted:
            mine = "solids" if own_potted[0] in SOLIDS else "stripes"
            self.groups[c] = mine
            self.groups[self.other(c)] = "stripes" if mine == "solids" else "solids"
            last["group"] = mine
        g = self.groups[c]
        good = [n for n in own_potted if g is None or n in GROUP[g]]
        last["foul"] = foul
        if foul:
            last["result"] = foul
            self.in_hand = True
            self._next_turn()
        elif good:
            last["again"] = True
            last["result"] = f"Pocketed {len(good)} ball{'s' if len(good) > 1 else ''}"
            self.in_hand = False
            self.phase = "aim"
        else:
            last["result"] = "Pocketed the wrong ball" if own_potted else "Nothing pocketed"
            self.in_hand = False
            self._next_turn()
        last["groups"] = dict(self.groups)
        last["in_hand"] = self.in_hand

    def _won_rack(self, w: str) -> None:
        self.wins[w] += 1
        self.last["won"] = w
        self.last["groups"] = dict(self.groups)
        if self.wins[w] > self.config["best_of"] // 2:
            for c in [w, self.other(w)]:
                self._rank(c)
            self.phase = "done"
            return
        self.last["round"] = {"n": self.round, "winner": w, "wins": dict(self.wins)}
        self.round += 1
        self.breaker = 1 - self.breaker
        self._new_rack()
        self.last["in_hand"] = True

    def pass_turn(self) -> None:
        """Time ran out: the turn passes and the opponent gets the cue ball in hand."""
        if self.over:
            return
        self.version += 1
        c = self.current
        self.last = {"type": "timeout", "color": c}
        self.breaking = False
        self.in_hand = True
        self._next_turn()

    # ------------------------------------------------------------------ computer
    def auto_shot(self, skill: str | None = None) -> dict:
        skill = skill if skill in WOBBLE else self.config["bots"]
        angle, power, sx, sy, place = self.plan(skill)
        angle += self.rng.gauss(0, WOBBLE[skill])
        power = min(1.0, max(0.05, power * (1 + self.rng.gauss(0, WOBBLE[skill] * 3))))
        return self.shoot(angle, power, sx, sy, place)

    def plan(self, skill: str = "medium"):
        balls = self.balls
        rng = self.rng
        if self.breaking:
            place = (KITCHEN - 10, 250 + rng.uniform(-60, 60)) if self.in_hand else None
            if place and not is_free(balls, *place):
                place = None
            cx, cy = place or balls[0]
            return math.atan2(FOOT[1] + rng.uniform(-2, 2) - cy, FOOT[0] - cx), 1.0, 0.0, 0.1, place
        targets = self.targets()
        best = None
        spots = [balls[0]]
        if self.in_hand:
            spots = []
        for n in targets:
            bx, by = balls[n]
            for p, (px, py) in enumerate(AIM):
                ux, uy = px - bx, py - by
                far = math.hypot(ux, uy) or 1.0
                ux, uy = ux / far, uy / far
                gx, gy = bx - ux * 2 * R, by - uy * 2 * R
                if not (R < gx < W - R and R < gy < H - R):
                    continue
                if p in (1, 4) and abs(uy) < 0.55:     # too thin an angle into a side pocket
                    continue
                if not clear_path(balls, bx, by, px, py, {n, 0}):
                    continue
                cand = list(spots)
                if self.in_hand:
                    for back in (120, 180, 70):
                        cx, cy = gx - ux * back, gy - uy * back
                        if is_free(balls, cx, cy) and (not self.breaking or cx <= KITCHEN):
                            cand.append((cx, cy))
                            break
                for cx, cy in cand:
                    dx, dy = gx - cx, gy - cy
                    run = math.hypot(dx, dy) or 1.0
                    cut = (dx * ux + dy * uy) / run
                    if cut < 0.3 or not clear_path(balls, cx, cy, gx, gy, {n, 0}):
                        continue
                    score = cut * 100 - far * 0.05 - run * 0.03 + rng.random() * 3
                    if best is None or score > best[0]:
                        need = math.sqrt(2 * (ROLL + 60) * (far + 60)) / max(cut, 0.3) / 0.97
                        need = math.sqrt(need * need + 2 * (ROLL + 60) * run)
                        power = min(1.0, max(0.12, need * 1.3 / V_MAX))
                        spin = -0.3 if cut > 0.95 and run < 200 else 0.0
                        place = (round(cx, 1), round(cy, 1)) if self.in_hand else None
                        best = (score, math.atan2(dy, dx), power, 0.0, spin, place)
        if best:
            return best[1:]
        # no pot on: hit one of ours as safely as possible
        place = None
        cx, cy = balls[0]
        if self.in_hand:
            n = min(targets, key=lambda k: balls[k][0])
            bx, by = balls[n]
            spot = free_spot(balls, max(R, bx - 150), by)
            place, (cx, cy) = (round(spot[0], 1), round(spot[1], 1)), spot
        options = sorted(targets, key=lambda k: math.hypot(balls[k][0] - cx, balls[k][1] - cy))
        for n in options:
            bx, by = balls[n]
            if clear_path(balls, cx, cy, bx, by, {n, 0}):
                return math.atan2(by - cy, bx - cx), 0.45, 0.0, 0.0, place
        bx, by = balls[options[0]]
        return math.atan2(by - cy, bx - cx) + rng.uniform(-0.3, 0.3), 0.55, 0.0, 0.0, place

    def anim_seconds(self) -> float:
        last = self.last or {}
        if last.get("type") != "pool":
            return 0.5
        return len(last["frames"]) * SAMPLE * DT + 0.9 + (2.5 if last.get("round") or self.over else 0)

    def to_dict(self) -> dict:
        return {**super().to_dict(),
                "balls": [{"n": k, "x": x, "y": y} for k, (x, y) in sorted(self.balls.items())],
                "groups": self.groups, "in_hand": self.in_hand, "breaking": self.breaking, "config": self.config,
                "wins": self.wins, "round": self.round, "targets": sorted(self.targets()) if not self.over else [],
                "table": {"w": W, "h": H, "r": R, "kitchen": KITCHEN, "pockets": POCKETS, "segments": SEGMENTS,
                          "sample": SAMPLE, "dt": DT}}
