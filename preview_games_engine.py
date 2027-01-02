"""本地预览用联机游戏状态机（与 services/hub-api/games-engine.js 协议 1:1 一致，支持本地无 Docker 完整试玩）。"""
import random
import secrets
import time
import preview_extra_games as extra_games

UNDERCOVER_PAIRS = [
    ("拿铁", "摩卡"), ("火锅", "麻辣烫"), ("西瓜", "哈密瓜"), ("可乐", "雪碧"),
    ("微信", "QQ"), ("牛肉面", "拉面"), ("羽毛球", "乒乓球"), ("电影院", "KTV"),
    ("饺子", "馄饨"), ("奶茶", "果茶"), ("猫", "老虎"), ("飞机", "高铁"),
]
TABOO_WORDS = [
    "真的", "没有", "不是", "好的", "可以", "哈哈", "卧槽", "等等", "我觉得", "其实",
    "对呀", "怎么", "什么", "不知道", "手机", "喝酒", "吃饭", "刚才", "那个", "肯定",
]
JUSTONE_WORDS = ["火锅", "长城", "熊猫", "春节", "高铁", "奶茶", "月亮", "恐龙", "海盗", "吉他", "富士山", "烟花"]
FAKEARTIST_TOPICS = [
    {"category": "动物", "word": "大象"}, {"category": "动物", "word": "长颈鹿"},
    {"category": "美食", "word": "汉堡"}, {"category": "物品", "word": "雨伞"},
    {"category": "建筑", "word": "灯塔"}, {"category": "自然", "word": "火山"},
]
AVALON_QUEST_SIZES = {5: [2, 3, 2, 3, 3], 6: [2, 3, 4, 3, 4], 7: [2, 3, 3, 4, 4], 8: [3, 4, 4, 5, 5], 9: [3, 4, 4, 5, 5], 10: [3, 4, 4, 5, 5]}
AVALON_EVIL = {"morgana", "assassin", "mordred", "oberon", "minion"}
AVALON_ROLE_NAMES = {
    "merlin": "梅林（蓝方·先知）", "percival": "派西维尔（蓝方·护卫）", "loyal": "亚瑟忠臣（蓝方）",
    "morgana": "莫甘娜（红方·伪装梅林）", "assassin": "刺客（红方·终局刺杀）",
    "mordred": "莫德雷德（红方·梅林不可见）", "oberon": "奥伯伦（红方·孤狼）", "minion": "红方爪牙",
}
WW_ROLE_NAMES = {"wolf": "狼人", "seer": "预言家", "witch": "女巫", "guard": "守卫", "hunter": "猎人", "villager": "村民"}
WW_GODS = {"seer", "witch", "guard", "hunter"}
ONUW_ROLE_NAMES = {"wolf": "狼人", "seer": "预言家", "robber": "强盗", "troublemaker": "捣蛋鬼", "insomniac": "失眠者", "villager": "村民"}


HOLDEM_SUITS = ["♠", "♥", "♣", "♦"]
HOLDEM_RANKS = list(range(2, 15))
RANK_LABELS = {11: "J", 12: "Q", 13: "K", 14: "A"}
HAND_NAMES = ["高牌", "一对", "两对", "三条", "顺子", "同花", "葫芦", "四条", "同花顺", "皇家同花顺"]


def _make_deck():
    d = [{"r": r, "s": s, "label": RANK_LABELS.get(r, str(r)) + s} for s in HOLDEM_SUITS for r in HOLDEM_RANKS]
    random.shuffle(d)
    return d


def _eval5(cards):
    ranks = sorted([c["r"] for c in cards], reverse=True)
    flush = all(c["s"] == cards[0]["s"] for c in cards)
    counts = {}
    for r in ranks:
        counts[r] = counts.get(r, 0) + 1
    groups = sorted(counts.items(), key=lambda kv: (-kv[1], -kv[0]))
    uniq = sorted(set(ranks), reverse=True)
    sh = 0
    if len(uniq) == 5:
        if uniq[0] - uniq[4] == 4:
            sh = uniq[0]
        elif uniq[0] == 14 and uniq[1] == 5 and uniq[4] == 2:
            sh = 5
    tie = [g[0] for g in groups]
    if flush and sh:
        cat, tie = (9 if sh == 14 else 8), [sh]
    elif groups[0][1] == 4:
        cat = 7
    elif groups[0][1] == 3 and groups[1][1] == 2:
        cat = 6
    elif flush:
        cat, tie = 5, ranks
    elif sh:
        cat, tie = 4, [sh]
    elif groups[0][1] == 3:
        cat = 3
    elif groups[0][1] == 2 and groups[1][1] == 2:
        cat = 2
    elif groups[0][1] == 2:
        cat = 1
    else:
        cat, tie = 0, ranks
    padded = (tie + [0, 0, 0, 0, 0])[:5]
    score = 0
    for v in [cat] + padded:
        score = score * 16 + v
    return {"cat": cat, "name": HAND_NAMES[cat], "score": score}


def _eval7(cards):
    from itertools import combinations
    best = None
    for comb in combinations(cards, 5):
        res = _eval5(comb)
        if best is None or res["score"] > best["score"]:
            best = res
    return best or {"cat": 0, "name": "高牌", "score": 0}


def _deal_holdem(g, room):
    alive_s = [pid for pid in g["order"] if g["stacks"].get(pid, 0) > 0]
    if len(alive_s) < 2:
        for pid in g["order"]:
            g["stacks"][pid] = g["buyIn"]
    deck = _make_deck()
    g["deck"], g["community"], g["hands"], g["bets"] = deck, [], {}, {}
    g["folded"], g["acted"], g["pot"], g["currentBet"] = [], [], 0, 0
    g["phase"], g["winners"], g["lastLog"] = "preflop", [], "新一手发牌开始"
    n = len(g["order"])
    for pid in g["order"]:
        g["hands"][pid] = [deck.pop(), deck.pop()]
        g["bets"][pid] = 0
    sb_i, bb_i = (g["dealerIdx"] + 1) % n, (g["dealerIdx"] + 2) % n
    for idx, amt in ((sb_i, g["sb"]), (bb_i, g["bb"])):
        pid = g["order"][idx]
        pay = min(g["stacks"][pid], amt)
        g["stacks"][pid] -= pay
        g["bets"][pid] += pay
        g["pot"] += pay
        g["currentBet"] = max(g["currentBet"], g["bets"][pid])
    g["turnIdx"] = sb_i if n == 2 else (bb_i + 1) % n


def _showdown_holdem(g, room):
    alive = [pid for pid in g["order"] if pid not in g["folded"]]
    evals = [{"id": pid, "name": room["players"][pid]["name"], "res": _eval7(g["hands"][pid] + g["community"])} for pid in alive]
    evals.sort(key=lambda e: -e["res"]["score"])
    top = evals[0]["res"]["score"]
    ws = [e for e in evals if e["res"]["score"] == top]
    share = g["pot"] // len(ws)
    for w in ws:
        g["stacks"][w["id"]] += share
    g["winners"] = [{"id": w["id"], "name": w["name"], "handName": w["res"]["name"], "won": share} for w in ws]
    g["phase"] = "showdown"


def _advance_holdem(g, room):
    alive = [pid for pid in g["order"] if pid not in g["folded"]]
    if len(alive) <= 1:
        wid = alive[0]
        g["stacks"][wid] += g["pot"]
        g["winners"] = [{"id": wid, "name": room["players"][wid]["name"], "handName": "其余玩家弃牌", "won": g["pot"]}]
        g["phase"] = "showdown"
        return
    can_act = [pid for pid in alive if g["stacks"][pid] > 0]
    all_matched = all((pid in g["acted"] and g["bets"][pid] == g["currentBet"]) for pid in can_act)
    if all_matched or not can_act:
        for pid in g["order"]:
            g["bets"][pid] = 0
        g["currentBet"], g["acted"] = 0, []
        if g["phase"] == "preflop":
            g["community"].extend([g["deck"].pop(), g["deck"].pop(), g["deck"].pop()])
            g["phase"] = "flop"
        elif g["phase"] == "flop":
            g["community"].append(g["deck"].pop())
            g["phase"] = "turn"
        elif g["phase"] == "turn":
            g["community"].append(g["deck"].pop())
            g["phase"] = "river"
        elif g["phase"] == "river":
            _showdown_holdem(g, room)
            return
        if len(can_act) <= 1:
            while len(g["community"]) < 5:
                g["community"].append(g["deck"].pop())
            _showdown_holdem(g, room)
            return
        n = len(g["order"])
        for k in range(1, n + 1):
            idx = (g["dealerIdx"] + k) % n
            pid = g["order"][idx]
            if pid not in g["folded"] and g["stacks"][pid] > 0:
                g["turnIdx"] = idx
                return
        return
    n = len(g["order"])
    for k in range(1, n + 1):
        idx = (g["turnIdx"] + k) % n
        pid = g["order"][idx]
        if pid not in g["folded"] and g["stacks"][pid] > 0:
            g["turnIdx"] = idx
            return


def _seated(room):
    ps = [p for p in room["players"].values() if not p.get("isVirtual")]
    ps.sort(key=lambda p: (p.get("seat") or 999, p["joinedAt"]))
    return ps


def _ww_next_night(g, after):
    alive_roles = {g["roles"][pid] for pid in g["aliveIds"]}
    order = ["night_wolf", "night_guard", "night_seer", "night_witch"]
    idx = (order.index(after) + 1) if after in order else 0
    for ph in order[idx:]:
        role = ph.split("_")[1]
        if role in alive_roles:
            return ph
    return "day_resolve"


def _ww_check_win(g):
    alive_w = sum(1 for pid in g["aliveIds"] if g["roles"][pid] == "wolf")
    alive_g = sum(1 for pid in g["aliveIds"] if g["roles"][pid] in WW_GODS)
    alive_v = sum(1 for pid in g["aliveIds"] if g["roles"][pid] == "villager")
    has_g = any(r in WW_GODS for r in g["roles"].values())
    has_v = any(r == "villager" for r in g["roles"].values())
    if alive_w == 0:
        return "good", "所有狼人已被放逐，好人阵营获胜！"
    if has_g and alive_g == 0:
        return "wolf", "神职已全部出局（屠神），狼人阵营获胜！"
    if has_v and alive_v == 0:
        return "wolf", "村民已全部出局（屠民），狼人阵营获胜！"
    if alive_w >= len(g["aliveIds"]) - alive_w:
        return "wolf", "狼人人数已占优，狼人阵营获胜！"
    return None, ""


def _ww_resolve_night(room, g):
    deaths, poisoned = [], set()
    na = g["nightActions"]
    wt, gt, wh, wp = na["wolfTarget"], na["guardTarget"], na["witchHeal"], na["witchPoison"]
    if wt and wt in g["aliveIds"]:
        guarded = gt == wt
        healed = bool(wh)
        if (guarded and healed) or (not guarded and not healed):
            deaths.append(wt)
    if wp and wp in g["aliveIds"] and wp not in deaths:
        deaths.append(wp)
        poisoned.add(wp)
    g["lastGuardTarget"] = gt
    g["aliveIds"] = [pid for pid in g["aliveIds"] if pid not in deaths]
    g["lastNightDeaths"] = [{"id": pid, "name": room["players"][pid]["name"], "seat": room["players"][pid].get("seat")} for pid in deaths]
    w, reason = _ww_check_win(g)
    if w:
        g["phase"], g["winner"], g["winReason"] = "ended", w, reason
        return
    dead_hunter = next((pid for pid in deaths if g["roles"][pid] == "hunter" and pid not in poisoned), None)
    if dead_hunter:
        g["pendingHunterId"], g["hunterNextPhase"], g["phase"] = dead_hunter, "day_speak", "hunter_shoot"
        return
    g["speakStartId"] = random.choice(g["aliveIds"]) if g["aliveIds"] else None
    g["phase"] = "day_speak"


def _ww_resolve_vote(room, g):
    counts = {}
    for tid in g["dayVotes"].values():
        if tid and tid != "skip":
            counts[tid] = counts.get(tid, 0) + 1
    ranked = sorted(counts.items(), key=lambda kv: -kv[1])
    is_tie = len(ranked) >= 2 and ranked[0][1] == ranked[1][1]
    elim = None if (is_tie or not ranked) else ranked[0][0]
    if elim:
        g["aliveIds"] = [pid for pid in g["aliveIds"] if pid != elim]
    g["lastVoteReveal"] = {
        "counts": counts, "isTie": is_tie, "eliminatedId": elim,
        "eliminatedName": room["players"][elim]["name"] if elim else None,
    }
    w, reason = _ww_check_win(g)
    if w:
        g["phase"], g["winner"], g["winReason"] = "ended", w, reason
        return
    if elim and g["roles"][elim] == "hunter":
        g["pendingHunterId"], g["hunterNextPhase"], g["phase"] = elim, "next_night", "hunter_shoot"
        return
    g["phase"] = "day_reveal"


def start_game(room, game_type, options=None):
    options = options or {}
    players = _seated(room)
    n = len(players)

    if game_type in ("wits", "crown"):
        return extra_games.start_extra_game(room, players, game_type, options)

    if game_type == "werewolf":
        if n < 4 or n > 10:
            raise ValueError("狼人杀需要 4~10 名真人玩家加入房间（推荐 6~8 人）")
        wolf_n = 3 if n >= 8 else (2 if n >= 5 else 1)
        pool = ["wolf"] * wolf_n + ["seer"]
        if n >= 5:
            pool.append("witch")
        if options.get("withGuard") and len(pool) < n:
            pool.append("guard")
        if (options.get("withHunter") or n >= 7) and len(pool) < n:
            pool.append("hunter")
        while len(pool) < n:
            pool.append("villager")
        random.shuffle(pool)
        roles = {p["id"]: pool[i] for i, p in enumerate(players)}
        room["activeGame"] = {
            "id": secrets.token_hex(4), "type": "werewolf", "version": 1, "day": 1, "phase": "deal",
            "roles": roles, "aliveIds": [p["id"] for p in players], "readyIds": [],
            "witchHealUsed": False, "witchPoisonUsed": False, "lastGuardTarget": None, "seerChecks": {},
            "nightActions": {"wolfVotes": {}, "wolfTarget": None, "guardTarget": None, "seerTarget": None, "witchHeal": False, "witchPoison": None},
            "lastNightDeaths": [], "speakStartId": None, "dayVotes": {}, "lastVoteReveal": None,
            "pendingHunterId": None, "hunterNextPhase": None, "winner": None, "winReason": "",
        }
        return room["activeGame"]

    if game_type == "undercover":
        if n < 3:
            raise ValueError("谁是卧底至少需要 3 名真人玩家")
        prev = room.get("lastUndercover") or {}

        # 每局开局自动打乱座位顺序，确保发言顺序每局都不同
        if options.get("shuffleSeats", True) and n >= 2:
            seat_nums = list(range(1, n + 1))
            random.shuffle(seat_nums)
            for i, p in enumerate(players):
                room["players"][p["id"]]["seat"] = seat_nums[i]
                p["seat"] = seat_nums[i]
            players.sort(key=lambda p: p.get("seat") or 99)

        pair_pool = [pr for pr in UNDERCOVER_PAIRS if f"{pr[0]}|{pr[1]}" != prev.get("pairKey")]
        p1, p2 = random.choice(pair_pool or UNDERCOVER_PAIRS)
        civ_w, spy_w = (p1, p2) if random.random() < 0.5 else (p2, p1)
        spy_n = 2 if n >= 7 else 1
        blk_n = 1 if (options.get("includeBlank") and n >= 5) else 0
        pool = ["spy"] * spy_n + ["blank"] * blk_n + ["civ"] * (n - spy_n - blk_n)

        prev_spies = sorted(prev.get("spyIds") or [])
        for _ in range(16):
            random.shuffle(pool)
            cur_spies = sorted(players[i]["id"] for i in range(n) if pool[i] == "spy")
            if not prev_spies or cur_spies != prev_spies:
                break

        roles = {p["id"]: pool[i] for i, p in enumerate(players)}
        words = {p["id"]: (civ_w if roles[p["id"]] == "civ" else (spy_w if roles[p["id"]] == "spy" else "（你是白板）")) for p in players}
        start_cands = [p for p in players if p["id"] != prev.get("startPlayerId")]
        start_pl = random.choice(start_cands or players)
        room["lastUndercover"] = {
            "spyIds": [p["id"] for p in players if roles[p["id"]] == "spy"],
            "startPlayerId": start_pl["id"],
            "pairKey": f"{p1}|{p2}",
        }
        if room.get("activeGame") and room["activeGame"].get("type") == "undercover" and room["activeGame"].get("phase") == "ended" and not options.get("force"):
            can_at = room["activeGame"].get("canRestartAt") or 0
            now_ms = int(time.time() * 1000)
            if now_ms < can_at:
                raise ValueError(f"结算展示中，请等待 {(can_at - now_ms + 999) // 1000} 秒后再开下一局")
        now_ms = int(time.time() * 1000)
        room["activeGame"] = {
            "id": secrets.token_hex(4), "type": "undercover", "version": 1, "round": 1, "phase": "deal",
            "phaseEndsAt": now_ms + 30000,
            "civWord": civ_w, "spyWord": spy_w, "roles": roles, "words": words,
            "aliveIds": [p["id"] for p in players], "readyIds": [],
            "startPlayerId": start_pl["id"], "votes": {}, "lastEliminated": None,
            "pendingSpyId": None, "winner": None, "winReason": "", "endedAt": None, "canRestartAt": None,
        }
        return room["activeGame"]

    if game_type == "avalon":
        if n < 5 or n > 10:
            raise ValueError("阿瓦隆需要 5~10 名真人玩家")
        cfg = {
            5: ["merlin", "percival", "loyal", "morgana", "assassin"],
            6: ["merlin", "percival", "loyal", "loyal", "morgana", "assassin"],
            7: ["merlin", "percival", "loyal", "loyal", "morgana", "assassin", "oberon"],
            8: ["merlin", "percival", "loyal", "loyal", "loyal", "morgana", "assassin", "minion"],
            9: ["merlin", "percival", "loyal", "loyal", "loyal", "loyal", "morgana", "assassin", "mordred"],
            10: ["merlin", "percival", "loyal", "loyal", "loyal", "loyal", "morgana", "assassin", "mordred", "oberon"],
        }
        pool = list(cfg[n])
        random.shuffle(pool)
        roles = {p["id"]: pool[i] for i, p in enumerate(players)}
        room["activeGame"] = {
            "id": secrets.token_hex(4), "type": "avalon", "version": 1, "phase": "deal",
            "roles": roles, "playerOrder": [p["id"] for p in players], "leaderIdx": random.randrange(n),
            "questIdx": 0, "questSizes": AVALON_QUEST_SIZES[n], "questResults": [], "rejectCount": 0,
            "readyIds": [], "proposedTeam": [], "teamVotes": {}, "lastVoteReveal": None,
            "questCards": {}, "lastQuestReveal": None, "assassinatedId": None, "winner": None, "winReason": "",
        }
        return room["activeGame"]

    if game_type == "taboo":
        if n < 2:
            raise ValueError("害你在心口难开至少需要 2 名真人玩家")
        pool = list(TABOO_WORDS)
        random.shuffle(pool)
        room["activeGame"] = {
            "id": secrets.token_hex(4), "type": "taboo", "version": 1, "phase": "playing",
            "words": {p["id"]: pool[i % len(pool)] for i, p in enumerate(players)},
            "strikes": {p["id"]: 0 for p in players}, "usedIndex": n, "logs": [],
        }
        return room["activeGame"]

    if game_type == "justone":
        if n < 3:
            raise ValueError("只言片语至少需要 3 名真人玩家")
        room["activeGame"] = {
            "id": secrets.token_hex(4), "type": "justone", "version": 1, "round": 1, "score": 0, "phase": "clue",
            "order": [p["id"] for p in players], "guesserIdx": 0,
            "secretWord": random.choice(JUSTONE_WORDS), "clues": {}, "cancelledIds": [], "lastResult": None,
        }
        return room["activeGame"]

    if game_type == "fakeartist":
        if n < 3:
            raise ValueError("假面艺术家至少需要 3 名真人玩家")
        topic = random.choice(FAKEARTIST_TOPICS)
        order = [p["id"] for p in players]
        palette = ["#e63946", "#3b82f6", "#22c55e", "#f59e0b", "#a855f7", "#ec4899", "#14b8a6", "#f97316"]
        room["activeGame"] = {
            "id": secrets.token_hex(4), "type": "fakeartist", "version": 1, "phase": "draw",
            "category": topic["category"], "word": topic["word"], "fakerId": random.choice(order),
            "order": order, "colors": {pid: palette[i % len(palette)] for i, pid in enumerate(order)},
            "turnIdx": 0, "totalTurns": n * 2, "strokes": [], "votes": {}, "winner": None,
        }
        return room["activeGame"]

    if game_type == "onuw":
        if n < 3 or n > 8:
            raise ValueError("一夜终极狼人（极速版）需要 3~8 名真人玩家")
        base = ["wolf", "wolf", "seer", "robber", "troublemaker", "insomniac"]
        while len(base) < n + 3:
            base.append("villager")
        deck = list(base[: n + 3])
        random.shuffle(deck)
        init_r = {p["id"]: deck[i] for i, p in enumerate(players)}
        room["activeGame"] = {
            "id": secrets.token_hex(4), "type": "onuw", "version": 1, "phase": "night",
            "order": [p["id"] for p in players], "initialRoles": dict(init_r), "finalRoles": dict(init_r),
            "centerCards": deck[n : n + 3], "actedIds": [], "privateLogs": {}, "votes": {},
            "eliminatedIds": [], "winner": None, "winReason": "",
        }
        return room["activeGame"]

    if game_type == "holdem":
        if n < 2 or n > 8:
            raise ValueError("德州扑克需要 2~8 名真人玩家")
        buy_in = max(100, int(options.get("buyIn") or 1000))
        g = {
            "id": secrets.token_hex(4), "type": "holdem", "version": 1, "handNo": 1,
            "buyIn": buy_in, "sb": 10, "bb": 20, "order": [p["id"] for p in players],
            "dealerIdx": 0, "stacks": {p["id"]: buy_in for p in players},
        }
        _deal_holdem(g, room)
        room["activeGame"] = g
        return g

    raise ValueError("不支持的游戏类型")


def handle_action(room, actor, payload):
    g = room.get("activeGame")
    if not g:
        raise ValueError("当前没有进行中的游戏")
    act = payload.get("action")
    if act == "close":
        room["activeGame"] = None
        return None

    gt = g["type"]
    if gt in ("wits", "crown"):
        return extra_games.handle_extra_action(room, g, actor, payload)
    if gt == "werewolf":
        if act == "ready" and g["phase"] == "deal":
            if actor["id"] not in g["readyIds"]:
                g["readyIds"].append(actor["id"])
            if len(g["readyIds"]) >= len(g["aliveIds"]):
                g["phase"] = _ww_next_night(g, None)
        elif act == "force_night" and g["phase"] == "deal":
            g["phase"] = _ww_next_night(g, None)
        elif act == "wolf_kill" and g["phase"] == "night_wolf":
            if g["roles"].get(actor["id"]) != "wolf":
                raise ValueError("只有存活狼人可以刀人")
            tid = payload.get("targetId")
            g["nightActions"]["wolfVotes"][actor["id"]] = tid
            if payload.get("confirm"):
                g["nightActions"]["wolfTarget"] = tid
                nxt = _ww_next_night(g, "night_wolf")
                if nxt == "day_resolve":
                    _ww_resolve_night(room, g)
                else:
                    g["phase"] = nxt
        elif act == "guard_protect" and g["phase"] == "night_guard":
            tid = payload.get("targetId")
            if tid and tid == g["lastGuardTarget"]:
                raise ValueError("不能连续两晚守护同一名玩家")
            g["nightActions"]["guardTarget"] = tid
            nxt = _ww_next_night(g, "night_guard")
            if nxt == "day_resolve":
                _ww_resolve_night(room, g)
            else:
                g["phase"] = nxt
        elif act == "seer_check" and g["phase"] == "night_seer":
            tid = payload.get("targetId")
            g["nightActions"]["seerTarget"] = tid
            g["seerChecks"][tid] = "wolf" if g["roles"].get(tid) == "wolf" else "good"
        elif act == "seer_done" and g["phase"] == "night_seer":
            nxt = _ww_next_night(g, "night_seer")
            if nxt == "day_resolve":
                _ww_resolve_night(room, g)
            else:
                g["phase"] = nxt
        elif act == "witch_act" and g["phase"] == "night_witch":
            mode = payload.get("mode")
            if mode == "heal":
                if g["witchHealUsed"]:
                    raise ValueError("解药已用完")
                if g["nightActions"]["wolfTarget"] == actor["id"] and g["day"] > 1:
                    raise ValueError("女巫仅首夜可自救")
                g["witchHealUsed"] = True
                g["nightActions"]["witchHeal"] = True
            elif mode == "poison":
                if g["witchPoisonUsed"]:
                    raise ValueError("毒药已用完")
                g["witchPoisonUsed"] = True
                g["nightActions"]["witchPoison"] = payload.get("targetId")
            _ww_resolve_night(room, g)
        elif act == "to_vote" and g["phase"] == "day_speak":
            g["phase"], g["dayVotes"] = "day_vote", {}
        elif act == "vote" and g["phase"] == "day_vote":
            g["dayVotes"][actor["id"]] = payload.get("targetId")
            if len(g["dayVotes"]) >= len(g["aliveIds"]):
                _ww_resolve_vote(room, g)
        elif act == "force_reveal" and g["phase"] == "day_vote":
            _ww_resolve_vote(room, g)
        elif act == "next_night" and g["phase"] == "day_reveal":
            g["day"] += 1
            g["nightActions"] = {"wolfVotes": {}, "wolfTarget": None, "guardTarget": None, "seerTarget": None, "witchHeal": False, "witchPoison": None}
            g["phase"] = _ww_next_night(g, None)
        elif act == "hunter_shoot" and g["phase"] == "hunter_shoot":
            tid = payload.get("targetId")
            if tid and tid != "skip" and tid in g["aliveIds"]:
                g["aliveIds"] = [pid for pid in g["aliveIds"] if pid != tid]
            g["pendingHunterId"] = None
            w, reason = _ww_check_win(g)
            if w:
                g["phase"], g["winner"], g["winReason"] = "ended", w, reason
            elif g["hunterNextPhase"] == "next_night":
                g["day"] += 1
                g["nightActions"] = {"wolfVotes": {}, "wolfTarget": None, "guardTarget": None, "seerTarget": None, "witchHeal": False, "witchPoison": None}
                g["phase"] = _ww_next_night(g, None)
            else:
                g["phase"] = "day_speak"

    elif gt == "undercover":
        _uc_tick(room, g)
        if act == "ready" and g["phase"] == "deal":
            if actor["id"] not in g["readyIds"]:
                g["readyIds"].append(actor["id"])
            if len(g["readyIds"]) >= len(g["aliveIds"]):
                g["phase"], g["phaseEndsAt"] = "speak", None
        elif act == "force_speak" and g["phase"] == "deal":
            g["phase"], g["phaseEndsAt"] = "speak", None
        elif act == "to_vote" and g["phase"] == "speak":
            g["phase"], g["votes"], g["phaseEndsAt"] = "vote", {}, int(time.time() * 1000) + 20000
        elif act == "vote" and g["phase"] == "vote":
            tid = payload.get("targetId")
            if tid != "skip" and (tid not in g["aliveIds"] or tid == actor["id"]):
                raise ValueError("请选择有效的其他存活玩家")
            g["votes"][actor["id"]] = tid
            if len(g["votes"]) >= len(g["aliveIds"]):
                _uc_resolve(room, g)
        elif act == "force_reveal" and g["phase"] == "vote":
            _uc_resolve(room, g)
        elif act == "blank_guess" and g["phase"] == "speak":
            if actor["id"] not in g["aliveIds"] or g["roles"].get(actor["id"]) != "blank":
                raise ValueError("只有存活的白板可以在发言阶段自爆猜词")
            guess = str(payload.get("guess") or "").strip().lower()
            if not guess:
                raise ValueError("请输入你猜测的平民词")
            if guess == str(g["civWord"]).strip().lower():
                now_ms = int(time.time() * 1000)
                g["phase"], g["winner"], g["phaseEndsAt"] = "ended", "blank", None
                g["winReason"] = f'💥 白板 {actor["name"]} 自爆精准猜中平民词「{g["civWord"]}」，逆天翻盘获胜！'
                g["endedAt"], g["canRestartAt"] = now_ms, now_ms + 10000
            else:
                g["aliveIds"] = [pid for pid in g["aliveIds"] if pid != actor["id"]]
                g["lastEliminated"] = {"id": actor["id"], "name": actor["name"], "role": "blank", "reason": f'自爆猜「{payload.get("guess")}」失败出局'}
                _uc_finalize(g)
        elif act == "spy_guess" and g["phase"] == "spy_guess":
            if actor["id"] != g.get("pendingSpyId") and actor["id"] != room["hostPlayerId"]:
                raise ValueError("只有被投出的卧底可以进行临终自爆")
            if payload.get("giveUp"):
                g["pendingSpyId"] = None
                _uc_finalize(g)
            else:
                guess = str(payload.get("guess") or "").strip().lower()
                if not guess:
                    raise ValueError("请输入你猜测的平民词")
                g["pendingSpyId"] = None
                if guess == str(g["civWord"]).strip().lower():
                    now_ms = int(time.time() * 1000)
                    g["phase"], g["winner"], g["phaseEndsAt"] = "ended", "spy", None
                    g["winReason"] = f'💥 卧底 {actor["name"]} 临终自爆猜中平民词「{g["civWord"]}」，绝地翻盘获胜！'
                    g["endedAt"], g["canRestartAt"] = now_ms, now_ms + 10000
                else:
                    if g.get("lastEliminated"):
                        g["lastEliminated"]["reason"] = f'临终自爆猜「{payload.get("guess")}」失败'
                    _uc_finalize(g)
        elif act == "next_round" and g["phase"] == "reveal":
            g["round"] += 1
            cands = [pid for pid in g["aliveIds"] if pid != g.get("startPlayerId")]
            pool = cands or g["aliveIds"]
            if pool:
                g["startPlayerId"] = random.choice(pool)
            g["phase"], g["phaseEndsAt"], g["votes"], g["lastEliminated"] = "speak", None, {}, None

    elif gt == "avalon":
        leader = g["playerOrder"][g["leaderIdx"]]
        need = g["questSizes"][g["questIdx"]]
        if act == "ready" and g["phase"] == "deal":
            if actor["id"] not in g["readyIds"]:
                g["readyIds"].append(actor["id"])
            if len(g["readyIds"]) >= len(g["playerOrder"]):
                g["phase"] = "propose"
        elif act == "force_propose" and g["phase"] == "deal":
            g["phase"] = "propose"
        elif act == "propose" and g["phase"] == "propose":
            team = [pid for pid in dict.fromkeys(payload.get("teamIds") or []) if pid in g["playerOrder"]]
            if len(team) != need:
                raise ValueError(f"本轮需要选择 {need} 名队员")
            g["proposedTeam"], g["teamVotes"], g["lastVoteReveal"], g["phase"] = team, {}, None, "vote_team"
        elif act == "vote_team" and g["phase"] == "vote_team":
            g["teamVotes"][actor["id"]] = "approve" if payload.get("choice") == "approve" else "reject"
            if len(g["teamVotes"]) >= len(g["playerOrder"]):
                approves = sum(1 for v in g["teamVotes"].values() if v == "approve")
                passed = approves > len(g["playerOrder"]) / 2
                g["lastVoteReveal"] = {"votes": dict(g["teamVotes"]), "passed": passed, "approves": approves, "total": len(g["playerOrder"])}
                if passed:
                    g["rejectCount"], g["questCards"], g["phase"] = 0, {}, "quest"
                else:
                    g["rejectCount"] += 1
                    if g["rejectCount"] >= 5:
                        g["phase"], g["winner"], g["winReason"] = "ended", "evil", "连续 5 次否决，红方获胜！"
                    else:
                        g["leaderIdx"] = (g["leaderIdx"] + 1) % len(g["playerOrder"])
                        g["proposedTeam"], g["phase"] = [], "propose"
        elif act == "quest_card" and g["phase"] == "quest":
            is_evil = g["roles"].get(actor["id"]) in AVALON_EVIL
            g["questCards"][actor["id"]] = "fail" if (is_evil and payload.get("card") == "fail") else "success"
            if len(g["questCards"]) >= len(g["proposedTeam"]):
                fails = sum(1 for c in g["questCards"].values() if c == "fail")
                need2 = len(g["playerOrder"]) >= 7 and g["questIdx"] == 3
                passed = (fails < 2) if need2 else (fails == 0)
                g["questResults"].append({"passed": passed, "fails": fails, "teamIds": list(g["proposedTeam"])})
                g["lastQuestReveal"] = {"passed": passed, "fails": fails, "total": len(g["proposedTeam"])}
                gw = sum(1 for r in g["questResults"] if r["passed"])
                ew = sum(1 for r in g["questResults"] if not r["passed"])
                if ew >= 3:
                    g["phase"], g["winner"], g["winReason"] = "ended", "evil", "红方破坏 3 轮任务获胜！"
                elif gw >= 3:
                    g["phase"] = "assassinate"
                else:
                    g["questIdx"] += 1
                    g["leaderIdx"] = (g["leaderIdx"] + 1) % len(g["playerOrder"])
                    g["proposedTeam"], g["phase"] = [], "propose"
        elif act == "assassinate" and g["phase"] == "assassinate":
            tid = payload.get("targetId")
            g["assassinatedId"] = tid
            if g["roles"].get(tid) == "merlin":
                g["winner"], g["winReason"] = "evil", "刺客精准刺杀梅林，红方翻盘！"
            else:
                g["winner"], g["winReason"] = "good", "刺客刺偏，蓝方大获全胜！"
            g["phase"] = "ended"

    elif gt == "taboo":
        if act == "catch":
            tid = payload.get("targetId")
            old = g["words"][tid]
            g["strikes"][tid] = g["strikes"].get(tid, 0) + 1
            nxt_w = TABOO_WORDS[g["usedIndex"] % len(TABOO_WORDS)]
            g["usedIndex"] += 1
            if nxt_w == old:
                nxt_w = TABOO_WORDS[g["usedIndex"] % len(TABOO_WORDS)]
                g["usedIndex"] += 1
            g["words"][tid] = nxt_w
            g["logs"].insert(0, {"targetName": room["players"][tid]["name"], "catcherName": actor["name"], "oldWord": old, "at": int(time.time() * 1000)})
        elif act == "reroll_all":
            pool = list(TABOO_WORDS)
            random.shuffle(pool)
            for i, pid in enumerate(g["words"]):
                g["words"][pid] = pool[i % len(pool)]

    elif gt == "justone":
        if act == "submit_clue" and g["phase"] == "clue":
            g["clues"][actor["id"]] = str(payload.get("clue") or "").strip()[:12]
            if len(g["clues"]) >= len(g["order"]) - 1:
                _jo_dedupe(g)
                g["phase"] = "dedupe"
        elif act == "force_dedupe" and g["phase"] == "clue":
            _jo_dedupe(g)
            g["phase"] = "dedupe"
        elif act == "toggle_cancel" and g["phase"] == "dedupe":
            tid = payload.get("targetId")
            if tid in g["cancelledIds"]:
                g["cancelledIds"].remove(tid)
            else:
                g["cancelledIds"].append(tid)
        elif act == "to_guess" and g["phase"] == "dedupe":
            g["phase"] = "guess"
        elif act == "judge" and g["phase"] == "guess":
            ok = bool(payload.get("correct"))
            if ok:
                g["score"] += 1
            g["lastResult"], g["phase"] = {"correct": ok, "word": g["secretWord"]}, "result"
        elif act == "next_round" and g["phase"] == "result":
            g["round"] += 1
            g["guesserIdx"] = (g["guesserIdx"] + 1) % len(g["order"])
            g["secretWord"] = random.choice(JUSTONE_WORDS)
            g["clues"], g["cancelledIds"], g["lastResult"], g["phase"] = {}, [], None, "clue"

    elif gt == "fakeartist":
        if act == "stroke" and g["phase"] == "draw":
            current_drawer = g["order"][g["turnIdx"] % len(g["order"])]
            if actor["id"] != current_drawer:
                raise ValueError("还没轮到你画这一笔")
            g["strokes"].append({"playerId": actor["id"], "playerName": actor["name"], "color": g["colors"].get(actor["id"], "#111"), "points": payload.get("points") or []})
            g["turnIdx"] += 1
            if g["turnIdx"] >= g["totalTurns"]:
                g["phase"], g["votes"] = "vote", {}
        elif act == "vote" and g["phase"] == "vote":
            g["votes"][actor["id"]] = payload.get("targetId")
            if len(g["votes"]) >= len(g["order"]):
                _fa_resolve(g)
        elif act == "force_reveal" and g["phase"] == "vote":
            _fa_resolve(g)

    elif gt == "onuw":
        if act == "night_act" and g["phase"] == "night":
            if actor["id"] not in g["actedIds"]:
                my_init = g["initialRoles"][actor["id"]]
                logs = []
                if my_init == "wolf":
                    mates = [pid for pid in g["order"] if pid != actor["id"] and g["initialRoles"][pid] == "wolf"]
                    if mates:
                        logs.append("狼队友：" + "、".join(f'{room["players"][pid].get("seat")}号{room["players"][pid]["name"]}' for pid in mates))
                    elif payload.get("centerIdx") is not None:
                        ci = max(0, min(2, int(payload.get("centerIdx") or 0)))
                        logs.append(f'你是独狼！偷看中央第 {ci + 1} 张底牌：{ONUW_ROLE_NAMES[g["centerCards"][ci]]}')
                    else:
                        logs.append("你是场上唯一狼人！")
                elif my_init == "seer":
                    if payload.get("mode") == "center":
                        i1, i2 = max(0, min(2, int(payload.get("c1", 0)))), max(0, min(2, int(payload.get("c2", 1))))
                        logs.append(f'查验中央牌：第{i1+1}张【{ONUW_ROLE_NAMES[g["centerCards"][i1]]}】、第{i2+1}张【{ONUW_ROLE_NAMES[g["centerCards"][i2]]}】')
                    else:
                        tid = payload.get("targetId")
                        if tid in g["finalRoles"]:
                            tp = room["players"][tid]
                            logs.append(f'查验 {tp.get("seat")}号{tp["name"]}：当前身份【{ONUW_ROLE_NAMES[g["finalRoles"][tid]]}】')
                elif my_init == "robber":
                    tid = payload.get("targetId")
                    if tid and tid != actor["id"] and tid in g["finalRoles"]:
                        g["finalRoles"][actor["id"]], g["finalRoles"][tid] = g["finalRoles"][tid], g["finalRoles"][actor["id"]]
                        tp = room["players"][tid]
                        logs.append(f'你与 {tp.get("seat")}号{tp["name"]} 互换底牌，你的新身份是【{ONUW_ROLE_NAMES[g["finalRoles"][actor["id"]]]}】')
                    else:
                        logs.append("你选择不交换底牌。")
                elif my_init == "troublemaker":
                    t1, t2 = payload.get("target1"), payload.get("target2")
                    if t1 and t2 and t1 != t2 and actor["id"] not in (t1, t2) and t1 in g["finalRoles"] and t2 in g["finalRoles"]:
                        g["finalRoles"][t1], g["finalRoles"][t2] = g["finalRoles"][t2], g["finalRoles"][t1]
                        logs.append(f'你秘密互换了 {room["players"][t1].get("seat")}号 与 {room["players"][t2].get("seat")}号 的底牌！')
                    else:
                        logs.append("你选择不捣乱。")
                elif my_init == "insomniac":
                    logs.append(f'天亮前查看底牌：你的最终身份是【{ONUW_ROLE_NAMES[g["finalRoles"][actor["id"]]]}】')
                else:
                    logs.append("你是村民，安心等待天亮讨论！")
                g["privateLogs"][actor["id"]] = logs
                g["actedIds"].append(actor["id"])
                if len(g["actedIds"]) >= len(g["order"]):
                    g["phase"] = "discuss"
        elif act == "to_discuss" and g["phase"] == "night":
            g["phase"] = "discuss"
        elif act == "to_vote" and g["phase"] == "discuss":
            g["phase"], g["votes"] = "vote", {}
        elif act == "vote" and g["phase"] == "vote":
            tid = payload.get("targetId")
            if tid not in g["order"] or tid == actor["id"]:
                raise ValueError("请投票给其他玩家")
            g["votes"][actor["id"]] = tid
            if len(g["votes"]) >= len(g["order"]):
                _onuw_resolve(g)
        elif act == "force_reveal" and g["phase"] == "vote":
            _onuw_resolve(g)

    elif gt == "holdem":
        if act == "next_hand" and g["phase"] == "showdown":
            g["handNo"] += 1
            g["dealerIdx"] = (g["dealerIdx"] + 1) % len(g["order"])
            _deal_holdem(g, room)
        elif g["phase"] != "showdown":
            cur_id = g["order"][g["turnIdx"]]
            if actor["id"] != cur_id:
                raise ValueError("还没轮到你行动")
            to_call = max(0, g["currentBet"] - g["bets"].get(actor["id"], 0))
            if act == "fold":
                g["folded"].append(actor["id"])
                g["lastLog"] = f'{actor["name"]} 弃牌'
            elif act == "call":
                pay = min(g["stacks"][actor["id"]], to_call)
                g["stacks"][actor["id"]] -= pay
                g["bets"][actor["id"]] += pay
                g["pot"] += pay
                if actor["id"] not in g["acted"]:
                    g["acted"].append(actor["id"])
                g["lastLog"] = f'{actor["name"]} 过牌' if pay == 0 else f'{actor["name"]} 跟注 {pay}'
            elif act == "raise":
                extra = max(g["bb"], int(payload.get("amount") or g["bb"] * 2))
                pay = min(g["stacks"][actor["id"]], to_call + extra)
                g["stacks"][actor["id"]] -= pay
                g["bets"][actor["id"]] += pay
                g["pot"] += pay
                if g["bets"][actor["id"]] > g["currentBet"]:
                    g["currentBet"] = g["bets"][actor["id"]]
                    g["acted"] = [actor["id"]]
                elif actor["id"] not in g["acted"]:
                    g["acted"].append(actor["id"])
                g["lastLog"] = f'{actor["name"]} 加注至 {g["bets"][actor["id"]]}'
            elif act == "allin":
                pay = g["stacks"][actor["id"]]
                g["stacks"][actor["id"]] = 0
                g["bets"][actor["id"]] += pay
                g["pot"] += pay
                if g["bets"][actor["id"]] > g["currentBet"]:
                    g["currentBet"] = g["bets"][actor["id"]]
                    g["acted"] = [actor["id"]]
                elif actor["id"] not in g["acted"]:
                    g["acted"].append(actor["id"])
                g["lastLog"] = f'{actor["name"]} All-In ({pay})！'
            _advance_holdem(g, room)

    g["version"] += 1
    return g


def _onuw_resolve(g):
    counts = {}
    for tid in g["votes"].values():
        counts[tid] = counts.get(tid, 0) + 1
    max_v = max(counts.values()) if counts else 0
    elim = [pid for pid, c in counts.items() if c == max_v] if max_v >= 2 else []
    g["eliminatedIds"] = elim
    any_wolf = any(g["finalRoles"][pid] == "wolf" for pid in g["order"])
    wolf_dead = any(g["finalRoles"][pid] == "wolf" for pid in elim)
    if not any_wolf:
        g["winner"] = "good" if not elim else "wolf"
        g["winReason"] = "全场无狼且全员平票无人出局，好人胜！" if not elim else "全场无狼但误投好人，失败！"
    elif wolf_dead:
        g["winner"], g["winReason"] = "good", "精准投出狼人！好人阵营极速获胜！"
    else:
        g["winner"], g["winReason"] = "wolf", "狼人成功躲过放逐！狼人阵营获胜！"
    g["phase"] = "ended"


def _uc_finalize(g):
    spies = sum(1 for pid in g["aliveIds"] if g["roles"][pid] == "spy")
    blanks = sum(1 for pid in g["aliveIds"] if g["roles"][pid] == "blank")
    civs = sum(1 for pid in g["aliveIds"] if g["roles"][pid] == "civ")
    g["phaseEndsAt"] = None
    now_ms = int(time.time() * 1000)
    if spies == 0 and blanks == 0:
        g["phase"], g["winner"] = "ended", "civ"
        g["winReason"] = "所有卧底与白板已被清除，平民阵营获胜！"
        g["endedAt"], g["canRestartAt"] = now_ms, now_ms + 10000
    elif len(g["aliveIds"]) <= 2 or civs <= spies:
        g["phase"], g["winner"] = "ended", ("spy" if spies > 0 else "blank")
        g["winReason"] = "卧底成功潜伏至最后，卧底阵营获胜！" if spies > 0 else "白板笑到最后，白板逆袭获胜！"
        g["endedAt"], g["canRestartAt"] = now_ms, now_ms + 10000
    else:
        g["phase"] = "reveal"


def _uc_tick(room, g):
    ends = g.get("phaseEndsAt")
    if not ends or int(time.time() * 1000) < ends:
        return False
    if g["phase"] == "deal":
        g["phase"], g["phaseEndsAt"] = "speak", None
        g["version"] += 1
        return True
    if g["phase"] == "vote":
        _uc_resolve(room, g)
        g["version"] += 1
        return True
    if g["phase"] == "spy_guess":
        g["pendingSpyId"] = None
        _uc_finalize(g)
        g["version"] += 1
        return True
    return False


def _uc_resolve(room, g):
    counts = {}
    for tid in g["votes"].values():
        if tid and tid != "skip":
            counts[tid] = counts.get(tid, 0) + 1
    ranked = sorted(counts.items(), key=lambda kv: -kv[1])
    is_tie = len(ranked) >= 2 and ranked[0][1] == ranked[1][1]
    elim = ranked[0][0] if (ranked and not is_tie) else None
    if elim:
        g["aliveIds"] = [pid for pid in g["aliveIds"] if pid != elim]
        g["lastEliminated"] = {"id": elim, "name": room["players"][elim]["name"], "role": g["roles"][elim], "votes": counts}
        if g["roles"][elim] == "spy":
            g["pendingSpyId"] = elim
            g["phase"] = "spy_guess"
            g["phaseEndsAt"] = int(time.time() * 1000) + 15000
            return
    else:
        g["lastEliminated"] = {"id": None, "name": "平票平安轮" if is_tie else "全员弃票", "role": None, "votes": counts}
    _uc_finalize(g)


def _jo_dedupe(g):
    m = {}
    for pid, w in g["clues"].items():
        k = w.strip().lower()
        m.setdefault(k, []).append(pid)
    g["cancelledIds"] = [pid for pids in m.values() if len(pids) > 1 for pid in pids]


def _fa_resolve(g):
    counts = {}
    for tid in g["votes"].values():
        counts[tid] = counts.get(tid, 0) + 1
    ranked = sorted(counts.items(), key=lambda kv: -kv[1])
    top = ranked[0][0] if ranked else None
    g["winner"], g["phase"] = ("artists" if top == g["fakerId"] else "faker"), "ended"


def serialize_game(room, viewer_id, is_screen=False):
    g = room.get("activeGame")
    if not g:
        return None
    players = [{"id": p["id"], "name": p["name"], "avatar": p["avatar"], "seat": p.get("seat"), "isHost": p["id"] == room["hostPlayerId"]} for p in _seated(room)]
    viewer = None if is_screen else viewer_id
    gt = g["type"]

    if gt in ("wits", "crown"):
        return extra_games.serialize_extra_game(room, g, players, viewer, is_screen)

    if gt == "werewolf":
        ended = g["phase"] == "ended"
        my_role = g["roles"].get(viewer) if viewer else None
        wolf_mates = [pid for pid, r in g["roles"].items() if r == "wolf" and pid != viewer] if my_role == "wolf" else []
        witch_vic = g["nightActions"]["wolfTarget"] if (my_role == "witch" and g["phase"] == "night_witch" and not g["witchHealUsed"]) else None
        return {
            "id": g["id"], "type": gt, "version": g["version"], "day": g["day"], "phase": g["phase"],
            "players": players, "aliveIds": g["aliveIds"], "readyIds": g["readyIds"],
            "myRole": my_role, "myRoleName": WW_ROLE_NAMES.get(my_role) if my_role else None,
            "wolfTeammates": wolf_mates, "wolfVotes": g["nightActions"]["wolfVotes"] if my_role == "wolf" else {},
            "lastGuardTarget": g["lastGuardTarget"] if my_role == "guard" else None,
            "seerChecks": g["seerChecks"] if my_role == "seer" else {},
            "seerCheckedThisNight": g["nightActions"]["seerTarget"] if my_role == "seer" else None,
            "witchHealUsed": g["witchHealUsed"] if my_role == "witch" else False,
            "witchPoisonUsed": g["witchPoisonUsed"] if my_role == "witch" else False,
            "witchVictimId": witch_vic, "canWitchSelfSave": g["day"] == 1,
            "lastNightDeaths": g["lastNightDeaths"], "speakStartId": g["speakStartId"],
            "votedIds": list(g["dayVotes"].keys()), "myVote": g["dayVotes"].get(viewer) if viewer else None,
            "lastVoteReveal": g["lastVoteReveal"], "pendingHunterId": g["pendingHunterId"],
            "winner": g["winner"], "winReason": g["winReason"],
            "revealAll": {"roles": g["roles"], "roleNames": WW_ROLE_NAMES} if ended else None,
        }

    if gt == "undercover":
        _uc_tick(room, g)
        ended = g["phase"] == "ended"
        return {
            "id": g["id"], "type": gt, "version": g["version"], "round": g["round"], "phase": g["phase"],
            "phaseEndsAt": g.get("phaseEndsAt"),
            "serverNow": int(time.time() * 1000),
            "players": players, "aliveIds": g["aliveIds"], "readyIds": g["readyIds"],
            "startPlayerId": g["startPlayerId"], "votedIds": list(g["votes"].keys()),
            "myVote": g["votes"].get(viewer) if viewer else None,
            "myWord": g["words"].get(viewer) if viewer else None,
            "myRole": (g["roles"].get(viewer) if ended else ("blank" if g["roles"].get(viewer) == "blank" else None)) if viewer else None,
            "lastEliminated": g["lastEliminated"], "pendingSpyId": g.get("pendingSpyId"),
            "winner": g["winner"], "winReason": g.get("winReason", ""),
            "canRestartAt": g.get("canRestartAt"),
            "revealAll": {"civWord": g["civWord"], "spyWord": g["spyWord"], "roles": g["roles"], "words": g["words"]} if ended else None,
        }

    if gt == "avalon":
        ended = g["phase"] == "ended"
        my_role = g["roles"].get(viewer) if viewer else None
        vision = []
        if my_role:
            for pid in g["playerOrder"]:
                if pid == viewer:
                    continue
                r = g["roles"][pid]
                if my_role == "merlin" and r in AVALON_EVIL and r != "mordred":
                    vision.append({"id": pid, "label": "邪恶阵营（红方）"})
                elif my_role == "percival" and r in ("merlin", "morgana"):
                    vision.append({"id": pid, "label": "疑似梅林 / 莫甘娜"})
                elif my_role in AVALON_EVIL and my_role != "oberon" and r in AVALON_EVIL and r != "oberon":
                    vision.append({"id": pid, "label": "红方队友"})
        return {
            "id": g["id"], "type": gt, "version": g["version"], "phase": g["phase"],
            "players": players, "playerOrder": g["playerOrder"], "leaderId": g["playerOrder"][g["leaderIdx"]],
            "questIdx": g["questIdx"], "needSize": g["questSizes"][g["questIdx"]], "questSizes": g["questSizes"],
            "questResults": g["questResults"], "rejectCount": g["rejectCount"], "readyIds": g["readyIds"],
            "proposedTeam": g["proposedTeam"], "votedIds": list(g["teamVotes"].keys()),
            "myTeamVote": g["teamVotes"].get(viewer) if viewer else None, "lastVoteReveal": g["lastVoteReveal"],
            "questSubmittedIds": list(g["questCards"].keys()), "myQuestCard": g["questCards"].get(viewer) if viewer else None,
            "lastQuestReveal": g["lastQuestReveal"], "myRole": my_role,
            "myRoleName": AVALON_ROLE_NAMES.get(my_role) if my_role else None,
            "myIsEvil": my_role in AVALON_EVIL if my_role else False, "myVision": vision,
            "assassinatedId": g["assassinatedId"], "winner": g["winner"], "winReason": g["winReason"],
            "revealAll": {"roles": g["roles"], "roleNames": AVALON_ROLE_NAMES} if ended else None,
        }

    if gt == "taboo":
        vis = {pid: (None if (viewer and pid == viewer) else ("🔒 手机查看" if is_screen else w)) for pid, w in g["words"].items()}
        return {"id": g["id"], "type": gt, "version": g["version"], "phase": g["phase"], "players": players, "visibleWords": vis, "strikes": g["strikes"], "logs": g["logs"]}

    if gt == "justone":
        gid = g["order"][g["guesserIdx"]]
        is_g = viewer == gid
        hide = is_g or (is_screen and g["phase"] != "result")
        show_c = g["phase"] in ("dedupe", "guess", "result")
        vc = {pid: c for pid, c in g["clues"].items() if show_c and not (g["phase"] == "guess" and pid in g["cancelledIds"])}
        return {
            "id": g["id"], "type": gt, "version": g["version"], "round": g["round"], "score": g["score"], "phase": g["phase"],
            "players": players, "guesserId": gid, "isGuesser": is_g, "secretWord": None if hide else g["secretWord"],
            "submittedIds": list(g["clues"].keys()), "myClue": g["clues"].get(viewer, "") if viewer else "",
            "visibleClues": vc, "cancelledIds": g["cancelledIds"], "lastResult": g["lastResult"],
        }

    if gt == "fakeartist":
        ended = g["phase"] == "ended"
        is_f = viewer == g["fakerId"]
        return {
            "id": g["id"], "type": gt, "version": g["version"], "phase": g["phase"], "players": players,
            "category": g["category"], "myWord": ("？（你是假面）" if is_f else g["word"]) if viewer else (g["word"] if ended else None),
            "isFaker": is_f if viewer else False,
            "currentDrawerId": g["order"][g["turnIdx"] % len(g["order"])] if g["phase"] == "draw" else None,
            "turnIdx": g["turnIdx"], "totalTurns": g["totalTurns"], "colors": g["colors"], "strokes": g["strokes"],
            "votedIds": list(g["votes"].keys()), "myVote": g["votes"].get(viewer) if viewer else None,
            "winner": g["winner"], "revealAll": {"word": g["word"], "fakerId": g["fakerId"], "votes": g["votes"]} if ended else None,
        }
    if gt == "onuw":
        ended = g["phase"] == "ended"
        my_init = g["initialRoles"].get(viewer) if viewer else None
        mates = [pid for pid in g["order"] if pid != viewer and g["initialRoles"][pid] == "wolf"] if my_init == "wolf" else []
        return {
            "id": g["id"], "type": gt, "version": g["version"], "phase": g["phase"], "players": players,
            "actedIds": g["actedIds"], "myInitialRole": my_init,
            "myInitialRoleName": ONUW_ROLE_NAMES.get(my_init) if my_init else None,
            "wolfMates": mates, "myLogs": g["privateLogs"].get(viewer, []) if viewer else [],
            "votedIds": list(g["votes"].keys()), "myVote": g["votes"].get(viewer) if viewer else None,
            "eliminatedIds": g["eliminatedIds"], "winner": g["winner"], "winReason": g["winReason"],
            "revealAll": {"initialRoles": g["initialRoles"], "finalRoles": g["finalRoles"], "centerCards": g["centerCards"], "roleNames": ONUW_ROLE_NAMES, "votes": g["votes"]} if ended else None,
        }

    if gt == "holdem":
        sd = g["phase"] == "showdown"
        cur_id = None if sd else g["order"][g["turnIdx"]]
        return {
            "id": g["id"], "type": gt, "version": g["version"], "handNo": g["handNo"], "phase": g["phase"],
            "players": players, "buyIn": g["buyIn"], "sb": g["sb"], "bb": g["bb"],
            "dealerId": g["order"][g["dealerIdx"]], "currentTurnId": cur_id,
            "pot": g["pot"], "currentBet": g["currentBet"], "community": g["community"],
            "stacks": g["stacks"], "bets": g["bets"], "folded": g["folded"],
            "myCards": g["hands"].get(viewer, []) if viewer else [],
            "toCall": max(0, g["currentBet"] - g["bets"].get(viewer, 0)) if viewer else 0,
            "lastLog": g["lastLog"], "winners": g["winners"], "revealHands": g["hands"] if sd else None,
        }
    return None
