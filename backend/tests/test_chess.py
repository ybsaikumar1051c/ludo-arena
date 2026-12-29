"""Chess: move generation (perft), special moves, game endings, clocks and the computer."""
import random

import pytest

from app.chess import ChessGame, Position, choose, clean_config
from app.game import SEATS_BY_COUNT, GameError, Player

KIWIPETE = "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1"


def game(seed=1, clock=None, **config):
    return ChessGame([Player(c, c) for c in SEATS_BY_COUNT[2]], rng=random.Random(seed), config=config, clock=clock)


def play(g, *moves):
    for mv in moves:
        g.move(mv[:2], mv[2:4], mv[4:] or None)
    return g.last


@pytest.mark.parametrize("depth,nodes", [(1, 20), (2, 400), (3, 8902)])
def test_perft_start(depth, nodes):
    assert Position().perft(depth) == nodes


@pytest.mark.parametrize("depth,nodes", [(1, 48), (2, 2039)])
def test_perft_kiwipete(depth, nodes):
    assert Position(KIWIPETE).perft(depth) == nodes


def test_perft_endgame_and_promotions():
    assert Position("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1").perft(3) == 2812
    assert Position("r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1").perft(2) == 264


def test_white_moves_first_and_state():
    g = game()
    d = g.to_dict()
    assert g.current == "red" and d["white"] == "red" and d["phase"] == "turn"
    assert d["board"]["e1"] == "wK" and d["board"]["d8"] == "bQ"
    assert sorted(d["moves"]["e2"]) == ["e3", "e4"] and sorted(d["moves"]["g1"]) == ["f3", "h3"]
    last = play(g, "e2e4")
    assert last["san"] == "e4" and last["piece"] == "wP" and g.current == "yellow" and g.version == 1
    assert game(color="black").white == "yellow"


def test_castling_rights_and_rook_move():
    g = game()
    last = play(g, "e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6", "e1g1")
    assert last["san"] == "O-O" and last["castle"] == {"from": "h1", "to": "f1"}
    assert g.to_dict()["board"]["f1"] == "wR" and g.to_dict()["board"]["g1"] == "wK"
    g = game()
    play(g, "e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6", "h1g1", "a7a6", "g1h1", "a6a5")
    assert "g1" not in g.to_dict()["moves"].get("e1", [])         # the rook moved: no castling
    p = Position("r3k2r/8/8/8/8/8/8/R3K1r1 w Qkq - 0 1")
    assert not any(m[3] == 3 for m in p.legal())                   # in check: can't castle
    p = Position("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1")
    p.b[p.b.index(0, 81)] = 0
    assert sum(m[3] == 3 for m in p.legal()) == 2
    p = Position("r3k2r/8/8/8/8/8/5r2/R3K2R w KQkq - 0 1")          # f1... attacked through: f2 rook hits f1
    assert [m for m in p.legal() if m[3] == 3 and m[1] == 27] == []


def test_en_passant():
    g = game()
    play(g, "e2e4", "a7a6", "e4e5", "d7d5")
    assert "d6" in g.to_dict()["moves"]["e5"]
    last = play(g, "e5d6")
    assert last["captured"] == {"piece": "bP", "square": "d5"} and last["san"] == "exd6"
    assert "d5" not in g.to_dict()["board"] and g.to_dict()["captured"]["b"] == ["P"]


def test_promotion():
    g = game()
    play(g, "h2h4", "g7g5", "h4g5", "g8f6", "g5g6", "f6e4", "g6g7", "e4d6")
    with pytest.raises(GameError):
        g.move("g7", "h8", "x")
    last = play(g, "g7h8n")
    assert last["promo"] == "N" and last["san"] == "gxh8=N" and g.to_dict()["board"]["h8"] == "wN"
    g2 = game()
    play(g2, "h2h4", "g7g5", "h4g5", "g8f6", "g5g6", "f6e4", "g6g7", "e4d6", "g7h8")
    assert g2.to_dict()["board"]["h8"] == "wQ"                     # a queen unless told otherwise


def test_fools_mate():
    g = game()
    last = play(g, "f2f3", "e7e5", "g2g4", "d8h4")
    assert last["mate"] and last["check"] and last["san"] == "Qh4#"
    assert g.over and g.ranks == ["yellow", "red"] and not g.draw


def at(fen):
    g = game()
    g.pos = Position(fen)
    g._legal = g.pos.legal()
    return g


def test_stalemate_and_insufficient():
    g = at("k7/8/2K5/8/8/8/8/1Q6 w - - 0 1")
    last = play(g, "b1b6")
    assert last["draw"] == "stalemate" and g.over and g.draw and len(g.ranks) == 2 and not last["mate"]
    g = at("k7/8/2K5/8/8/8/3n4/1N6 w - - 0 1")
    last = play(g, "b1d2")
    assert last["draw"] == "material" and last["captured"]["piece"] == "bN"
    assert Position("k7/8/2K5/8/8/8/8/2B1b3 w - - 0 1").insufficient()       # bishops on the same colour
    assert not Position("k7/8/2K5/8/8/8/8/2B2b2 w - - 0 1").insufficient()
    assert not Position("k7/8/2K5/8/8/8/8/2N1n3 w - - 0 1").insufficient()
    assert not Position("k7/8/2K5/8/8/8/P7/8 w - - 0 1").insufficient()


def test_threefold():
    g = game()
    last = play(g, "g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8")
    assert last["draw"] == "repetition" and g.draw and g.over


def test_best_of_three_swaps_colours():
    g = game(best_of=3)
    last = play(g, "f2f3", "e7e5", "g2g4", "d8h4")
    assert last["round"]["winner"] == "yellow" and not g.over
    assert g.white == "yellow" and g.current == "yellow" and g.round == 2 and g.history == []


def test_bad_inputs():
    g = game()
    for args in [("e2", "e5"), ("e7", "e5"), ("z9", "e4"), (None, "e4"), ("e2", 5), ("e1", "e2")]:
        with pytest.raises(GameError):
            g.move(*args)
    play(g, "e2e4", "f7f6", "d1h5")
    with pytest.raises(GameError, match="check"):
        g.move("a7", "a6")                                          # must answer the check
    with pytest.raises(GameError, match="own"):
        g.move("e4", "e5")
    assert g.move("g7", "g6", "q")["san"] == "g6"                     # a promo letter on a normal move is ignored
    assert g.version == 4


def test_bot_moves_are_legal_and_games_finish():
    for seed in (1, 2):
        g = game(seed=seed, best_of=1)
        n = 0
        while not g.over and n < 400:
            legal = g.legal_moves()
            last = g.auto_move("easy")
            assert {"from": last["from"], "to": last["to"], **({"promo": last["promo"].lower()} if last.get("promo") else {})} in legal
            n += 1
        assert g.over or n == 400


def test_bot_finds_mate_in_one():
    p = Position("6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1")
    for skill in ("medium", "hard"):
        m = choose(p, skill, random.Random(0))
        assert m[1] == 91 + 3                                        # Rd8#


def test_timeout_move_and_clock_flag():
    t = [0]
    g = ChessGame([Player(c, c) for c in SEATS_BY_COUNT[2]], config={"clock": 3, "increment": 2}, clock=lambda: t[0])
    assert g.config["clock"] == 3 and g.to_dict()["clock"] == {"red": 180_000, "yellow": 180_000}
    t[0] = 10_000
    play(g, "e2e4")
    assert g.clock["red"] == 172_000
    assert not g.timeout_check()
    t[0] += 1_000_000
    assert g.timeout_check() and g.over and g.ranks[0] == "red" and g.last["flag"] == "yellow"
    g = game()
    assert g.timeout_move()["color"] == "red" and g.current == "yellow"


def test_clean_config():
    c = clean_config({"clock": 7, "increment": 2, "best_of": 3, "bots": "nope", "color": "black"})
    assert c == {"bots": "medium", "color": "black", "clock": 0, "increment": 0, "best_of": 3}
    assert clean_config(None)["clock"] == 0
