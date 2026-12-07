import random

import pytest

from app import bot
from app.game import BASE, HOME, Game, GameError, Player, Rules


def make(n=2, teams=False, **rules):
    colors = {2: ["red", "yellow"], 3: ["red", "green", "yellow"],
              4: ["red", "green", "yellow", "blue"]}[n]
    players = [Player(c, c) for c in colors]
    return Game(players, Rules(**rules), teams=teams, rng=random.Random(1))


def test_need_six_to_leave_base():
    g = make()
    g.roll(4)
    assert g.last["no_move"] and g.current == "yellow"
    g.roll(6)
    assert g.legal_moves() == [0, 1, 2, 3]
    g.move(0)
    assert g.players["yellow"].tokens[0] == 0
    assert g.current == "yellow" and g.phase == "roll"   # six = extra roll


def test_normal_move_passes_turn():
    g = make()
    g.players["red"].tokens[0] = 5
    g.roll(3)
    g.move(0)
    assert g.players["red"].tokens[0] == 8 and g.current == "yellow"


def test_exact_roll_to_finish():
    g = make()
    g.players["red"].tokens = [53, BASE, BASE, BASE]
    g.roll(4)
    assert g.last.get("no_move")
    g._next_turn()  # back to red
    g.roll(3)
    g.move(0)
    assert g.players["red"].tokens[0] == HOME
    assert g.last["home"] and g.current == "red"      # home bonus


def test_capture_sends_token_home_and_gives_bonus():
    g = make()
    # red rel 10 = square 10; yellow starts at 26 -> rel 36 is square 10
    g.players["red"].tokens[0] = 7
    g.players["yellow"].tokens[0] = 36
    g.roll(3)
    g.move(0)
    assert g.players["yellow"].tokens[0] == BASE
    assert g.last["captured"] == [{"color": "yellow", "token": 0, "from": 36}]
    assert g.current == "red" and g.phase == "roll"


def test_safe_square_prevents_capture():
    g = make()
    g.players["red"].tokens[0] = 5
    g.players["yellow"].tokens[0] = 34      # square 8 = red's star
    g.roll(3)
    g.move(0)
    assert g.players["yellow"].tokens[0] == 34
    assert g.current == "yellow"


def test_safe_squares_can_be_disabled():
    g = make(safe_squares=False)
    g.players["red"].tokens[0] = 5
    g.players["yellow"].tokens[0] = 34
    g.roll(3)
    g.move(0)
    assert g.players["yellow"].tokens[0] == BASE


def test_three_sixes_cancel_turn():
    g = make()
    g.players["red"].tokens[0] = 1
    for _ in range(2):
        g.roll(6)
        g.move(0)
    assert g.current == "red"
    g.roll(6)
    assert g.last["cancelled"] and g.current == "yellow"


def test_blocks_stop_opponents():
    g = make(blocks=True)
    g.players["yellow"].tokens[:2] = [36, 36]   # block on square 10
    g.players["red"].tokens[0] = 8
    g.roll(4)
    assert g.last.get("no_move")


def test_teams_no_friendly_capture_and_finished_player_moves_teammate():
    g = make(4, teams=True)
    g.players["yellow"].tokens[0] = 36          # square 10
    g.players["red"].tokens[0] = 7
    g.roll(3)
    g.move(0)
    assert g.players["yellow"].tokens[0] == 36  # ally not captured
    g.players["red"].tokens = [HOME] * 4
    assert g.mover_color("red") == "yellow"


def test_team_win():
    g = make(4, teams=True)
    g.players["red"].tokens = [HOME] * 4
    g.players["yellow"].tokens = [HOME] * 3 + [55]
    g.turn_idx = 2
    g.roll(1)
    g.move(3)
    assert g.over and g.winner_team == 0


def test_solo_ranking_ends_with_one_left():
    g = make(2)
    g.players["red"].tokens = [HOME] * 3 + [54]
    g.roll(2)
    g.move(3)
    assert g.over and g.ranks == ["red", "yellow"]


def test_illegal_actions_raise():
    g = make()
    with pytest.raises(GameError):
        g.move(0)
    g.roll(6)
    with pytest.raises(GameError):
        g.roll()


def test_full_bot_games_terminate():
    for seed in range(30):
        n = 2 + seed % 3
        teams = seed % 5 == 0
        g = make(4 if teams else n, teams=teams, blocks=seed % 2 == 0)
        g.rng = random.Random(seed)
        for _ in range(20000):
            if g.over:
                break
            if g.phase == "roll":
                g.roll()
            else:
                g.move(bot.choose_move(g, random.Random(seed)))
        assert g.over, f"seed {seed} did not finish"


def test_forfeit_two_players_other_wins():
    g = make(2)
    g.forfeit("red")
    assert g.over and g.ranks == ["yellow", "red"]
    assert g.last == {"type": "forfeit", "color": "red"}


def test_forfeit_three_players_game_continues_and_skips_quitter():
    g = make(3)
    g.players["green"].tokens[0] = 10
    g.forfeit("red")                       # current player quits
    assert not g.over and g.current == "green"
    assert g.players["green"].tokens[0] == 10
    g.roll(2); g.move(0)
    assert g.current == "yellow"
    g.roll(1)                              # no move -> skips red, back to green
    assert g.current == "green"
    g.forfeit("yellow")
    assert g.over and g.ranks == ["green", "yellow", "red"]


def test_forfeit_in_teams_loses_for_the_team():
    g = make(4, teams=True)
    g.forfeit("green")
    assert g.over and g.winner_team == 0
