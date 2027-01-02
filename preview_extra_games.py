"""Party Hub v2.4.0 — 《神算大富翁 (wits)》 & 《皇冠大盗 (crown)》Python 镜像引擎。"""
import json
import math
import pathlib
import random
import secrets
import time

BASE_DIR = pathlib.Path(__file__).resolve().parent
Q_PATH = BASE_DIR / "hub" / "data" / "wits-questions.json"
try:
    WITS_QUESTIONS = json.loads(Q_PATH.read_text(encoding="utf-8"))
except Exception:
    WITS_QUESTIONS = [
        {"id": "q01", "question": "北京故宫现存古建筑房间总数是多少间？", "answer": 8707, "unit": "间", "precision": 0, "min": 0, "max": 100000, "category": "中国历史", "referenceGuesses": [5000, 9999], "explanation": "实测共 8707 间。", "source": "故宫博物院"},
    ]

WITS_MULTS = {
    1: [1],
    2: [2, 2],
    3: [3, 2, 3],
    4: [3, 2, 2, 3],
    5: [4, 3, 2, 3, 4],
    6: [4, 3, 2, 2, 3, 4],
    7: [5, 4, 3, 2, 3, 4, 5],
    8: [5, 4, 3, 2, 2, 3, 4, 5],
    9: [6, 5, 4, 3, 2, 3, 4, 5, 6],
    10: [6, 5, 4, 3, 2, 2, 3, 4, 5, 6],
}
CROWN_CAP = {4: 0, 5: 1, 6: 1, 7: 2, 8: 2}


def _now_ms():
    return int(time.time() * 1000)


def _to_fixed(val, precision):
    p = max(0, int(precision or 0))
    return int(round(float(val) * (10 ** p)))


def _build_wits_buckets(g):
    q = g["currentQuestion"]
    p = q.get("precision", 0)
    mp = {}
    for pid, num in g["guesses"].items():
        fi = _to_fixed(num, p)
        if fi not in mp:
            mp[fi] = {"value": num, "fixedInt": fi, "guesserIds": [], "isRef": False}
        mp[fi]["guesserIds"].append(pid)
    if len(g["order"]) <= 3 and isinstance(q.get("referenceGuesses"), list):
        for rv in q["referenceGuesses"][:2]:
            fi = _to_fixed(rv, p)
            if fi not in mp:
                mp[fi] = {"value": rv, "fixedInt": fi, "guesserIds": [], "isRef": True}
    ordered = sorted(mp.values(), key=lambda x: x["fixedInt"])
    mults = WITS_MULTS[min(10, max(1, len(ordered)))]
    return [
        {"id": f"b_{i}", "value": b["value"], "fixedInt": b["fixedInt"], "guesserIds": b["guesserIds"], "isRef": b["isRef"], "mult": mults[i]}
        for i, b in enumerate(ordered)
    ]


def _deal_wits_round(g):
    refills = {}
    for pid in g["order"]:
        if g["balances"][pid] < 5:
            refills[pid] = 5 - g["balances"][pid]
            g["balances"][pid] = 5
    q = g["questionQueue"][g["qPtr"] % len(g["questionQueue"])]
    g["qPtr"] += 1
    g["currentQuestion"] = q
    g["guesses"], g["buckets"], g["bets"], g["lastSettlement"], g["refills"] = {}, [], {}, None, refills
    g["phase"] = "guess"
    g["phaseEndsAt"] = _now_ms() + 30000


def _finalize_wits_guesses(g):
    if not g["guesses"]:
        _deal_wits_round(g)
        return
    g["buckets"] = _build_wits_buckets(g)
    if len(g["buckets"]) <= 1:
        _settle_wits_round(g)
        return
    g["phase"] = "discuss"
    g["phaseEndsAt"] = _now_ms() + 30000


def _settle_wits_round(g):
    if g.get("lastSettlement"):
        return
    q = g["currentQuestion"]
    ans_int = _to_fixed(q["answer"], q.get("precision", 0))
    min_err = min(abs(b["fixedInt"] - ans_int) for b in g["buckets"])
    win_ids = {b["id"] for b in g["buckets"] if abs(b["fixedInt"] - ans_int) == min_err}
    closest_humans = {pid for b in g["buckets"] if b["id"] in win_ids for pid in b["guesserIds"]}
    b_map = {b["id"]: b for b in g["buckets"]}

    deltas, breakdown = {}, {}
    for pid in g["order"]:
        stakes = (g["bets"].get(pid) or {}).get("stakes") or {}
        spent = sum(stakes.values())
        returned = sum(amt * b_map[bid]["mult"] for bid, amt in stakes.items() if bid in win_ids and bid in b_map)
        reward = g["guessReward"] if pid in closest_humans else 0
        net = -spent + returned + reward
        g["balances"][pid] += net
        deltas[pid] = net
        breakdown[pid] = {"spent": spent, "returned": returned, "reward": reward, "net": net, "balance": g["balances"][pid]}

    g["lastSettlement"] = {
        "answer": q["answer"], "unit": q["unit"], "explanation": q.get("explanation", ""), "source": q.get("source", ""),
        "winBucketIds": list(win_ids), "closestHumans": list(closest_humans), "deltas": deltas, "breakdown": breakdown,
    }
    g["phase"], g["phaseEndsAt"] = "reveal", None


def _tick_wits(g):
    ends = g.get("phaseEndsAt")
    if not ends or _now_ms() < ends:
        return False
    if g["phase"] == "guess":
        _finalize_wits_guesses(g)
        g["version"] += 1
        return True
    if g["phase"] == "discuss":
        g["phase"], g["phaseEndsAt"] = "bet", _now_ms() + 20000
        g["version"] += 1
        return True
    if g["phase"] == "bet":
        _settle_wits_round(g)
        g["version"] += 1
        return True
    return False


def _build_crown(order):
    n = len(order)
    cap = CROWN_CAP.get(n, 1)
    thief = random.choice(order)
    dice = {}
    for _ in range(60):
        dice = {pid: random.randint(1, 6) for pid in order}
        co = sum(1 for pid in order if pid != thief and dice[pid] == dice[thief])
        if co <= cap:
            break
    thief_die = dice[thief]
    accomplices = [pid for pid in order if pid != thief and dice[pid] == thief_die]
    by_hour = {h: [] for h in range(1, 7)}
    for pid in order:
        by_hour[dice[pid]].append(pid)
    return {"thiefId": thief, "thiefDie": thief_die, "dice": dice, "accomplices": accomplices, "byHour": by_hour}


def _resolve_crown_vote(room, g):
    counts = {}
    for tid in g["votes"].values():
        if tid and tid != "skip":
            counts[tid] = counts.get(tid, 0) + 1
    ranked = sorted(counts.items(), key=lambda kv: -kv[1])
    max_v = ranked[0][1] if ranked else 0
    top_ids = [pid for pid, c in ranked if c == max_v] if max_v > 0 else []

    if len(top_ids) == 1:
        acc = top_ids[0]
        g["accusedId"] = acc
        g["winner"] = "guards" if acc == g["thiefId"] else "thief"
        g["winReason"] = (
            f'🎉 精准揪出真正皇冠大盗 {room["players"][acc]["name"]}！守卫阵营获胜！'
            if acc == g["thiefId"]
            else f'😈 冤枉了 {room["players"][acc]["name"]}！真正大盗 {room["players"][g["thiefId"]]["name"]} 逃之夭夭！'
        )
        g["phase"], g["phaseEndsAt"] = "ended", None
        return

    if len(top_ids) > 1 and not g["isRevote"]:
        g["isRevote"], g["revoteCandidates"], g["revoteCounts"], g["votes"] = True, top_ids, counts, {}
        g["phase"], g["phaseEndsAt"] = "revote", _now_ms() + 30000
        return

    g["accusedId"], g["winner"], g["phase"], g["phaseEndsAt"] = None, "thief", "ended", None
    g["winReason"] = "全员弃权无人指认，皇冠大盗安全脱身！" if max_v == 0 else "复投再次平票！皇冠大盗趁乱逃脱获胜！"


def _tick_crown(room, g):
    ends = g.get("phaseEndsAt")
    if not ends or _now_ms() < ends:
        return False
    if g["phase"] == "night":
        g["phase"], g["phaseEndsAt"] = "discuss", _now_ms() + 120000
        g["version"] += 1
        return True
    if g["phase"] in ("vote", "revote"):
        _resolve_crown_vote(room, g)
        g["version"] += 1
        return True
    return False


def start_extra_game(room, players, game_type, options=None):
    options = options or {}
    n = len(players)
    order = [p["id"] for p in players]

    if game_type == "wits":
        if n < 2 or n > 10:
            raise ValueError("神算大富翁需要 2~10 名真人玩家")
        rounds = int(options.get("rounds") or 5)
        if rounds not in (3, 5, 7, 10):
            rounds = 5
        init_score = int(options.get("initialScore") or 100)
        if init_score not in (50, 100, 200):
            init_score = 100
        max_bet = int(options.get("maxBet") or 20)
        if max_bet not in (10, 20, 30):
            max_bet = 20
        reward = 0 if options.get("guessReward") == 0 else 10
        qs = list(WITS_QUESTIONS)
        random.shuffle(qs)
        g = {
            "id": secrets.token_hex(4), "type": "wits", "version": 1, "round": 1, "totalRounds": rounds,
            "initialScore": init_score, "maxBet": max_bet, "guessReward": reward, "order": order,
            "balances": {pid: init_score for pid in order}, "questionQueue": qs, "qPtr": 0,
            "currentQuestion": None, "guesses": {}, "buckets": [], "bets": {}, "refills": {},
            "lastSettlement": None, "phase": "guess", "phaseEndsAt": None, "winnerIds": [],
        }
        _deal_wits_round(g)
        room["activeGame"] = g
        return g

    if game_type == "crown":
        if n < 4 or n > 8:
            raise ValueError("皇冠大盗需要 4~8 名真人玩家")
        setup = _build_crown(order)
        g = {
            "id": secrets.token_hex(4), "type": "crown", "version": 1, "phase": "night",
            "phaseEndsAt": _now_ms() + 30000, "order": order, **setup,
            "inspections": {}, "readyIds": [], "votes": {}, "isRevote": False,
            "revoteCandidates": [], "revoteCounts": None, "accusedId": None, "winner": None, "winReason": "",
        }
        room["activeGame"] = g
        return g
    return None


def handle_extra_action(room, g, actor, payload=None):
    payload = payload or {}
    act = payload.get("action")

    if g["type"] == "wits":
        _tick_wits(g)
        if act == "submit_guess" and g["phase"] == "guess":
            if actor["id"] in g["guesses"]:
                raise ValueError("你已提交过数字，不可修改")
            try:
                num = float(payload.get("value"))
            except Exception:
                raise ValueError("请输入有效数字")
            if not math.isfinite(num):
                raise ValueError("请输入有效数字")
            q = g["currentQuestion"]
            if num < q["min"] or num > q["max"]:
                raise ValueError(f'请输入 {q["min"]} ~ {q["max"]} 范围内的数字')
            p = q.get("precision", 0)
            g["guesses"][actor["id"]] = round(num, p) if p > 0 else int(round(num))
            if len(g["guesses"]) >= len(g["order"]):
                _finalize_wits_guesses(g)
        elif act == "force_discuss" and g["phase"] == "guess":
            _finalize_wits_guesses(g)
        elif act == "to_bet" and g["phase"] == "discuss":
            g["phase"], g["phaseEndsAt"] = "bet", _now_ms() + 20000
        elif act == "extend_discuss" and g["phase"] == "discuss":
            g["phaseEndsAt"] = max(_now_ms(), g.get("phaseEndsAt") or _now_ms()) + 15000
        elif act == "submit_bet" and g["phase"] == "bet":
            if (g["bets"].get(actor["id"]) or {}).get("locked"):
                raise ValueError("你已锁定本轮押注")
            raw = payload.get("stakes") or {}
            valid_ids = {b["id"] for b in g["buckets"]}
            clean, total = {}, 0
            for bid, amt_raw in raw.items():
                if not amt_raw:
                    continue
                if bid not in valid_ids:
                    raise ValueError("无效档位")
                amt = int(amt_raw)
                if amt <= 0 or amt % 5 != 0:
                    raise ValueError("筹码必须是 5 的正整数倍")
                clean[bid] = amt
                total += amt
            if len(clean) > 2:
                raise ValueError("最多只能押注 2 个不同档位")
            limit = min(g["maxBet"], g["balances"][actor["id"]])
            if total > limit:
                raise ValueError(f"本轮最多投入 {limit} 积分")
            g["bets"][actor["id"]] = {"locked": True, "stakes": clean}
            if len(g["bets"]) >= len(g["order"]):
                _settle_wits_round(g)
        elif act == "force_reveal" and g["phase"] == "bet":
            _settle_wits_round(g)
        elif act == "void_round" and g["phase"] == "reveal":
            if g.get("lastSettlement") and g["lastSettlement"].get("deltas"):
                for pid, delta in g["lastSettlement"]["deltas"].items():
                    g["balances"][pid] -= delta
            _deal_wits_round(g)
        elif act == "next_round" and g["phase"] == "reveal":
            if g["round"] >= g["totalRounds"]:
                top = max(g["balances"][pid] for pid in g["order"])
                g["winnerIds"] = [pid for pid in g["order"] if g["balances"][pid] == top]
                g["phase"] = "ended"
            else:
                g["round"] += 1
                _deal_wits_round(g)
        g["version"] += 1
        return g

    if g["type"] == "crown":
        _tick_crown(room, g)
        if act == "inspect" and g["phase"] == "night":
            h = g["dice"][actor["id"]]
            is_solo = actor["id"] != g["thiefId"] and len(g["byHour"][h]) == 1
            if not is_solo:
                raise ValueError("只有独自醒来的普通守卫才能查验骰点")
            if actor["id"] in g["inspections"]:
                raise ValueError("每局只能查验 1 次")
            tid = payload.get("targetId")
            if tid not in g["order"] or tid == actor["id"]:
                raise ValueError("请选择其他玩家查验")
            g["inspections"][actor["id"]] = {"targetId": tid, "die": g["dice"][tid]}
        elif act == "ready_night" and g["phase"] == "night":
            if actor["id"] not in g["readyIds"]:
                g["readyIds"].append(actor["id"])
            if len(g["readyIds"]) >= len(g["order"]):
                g["phase"], g["phaseEndsAt"] = "discuss", _now_ms() + 120000
        elif act == "to_discuss" and g["phase"] == "night":
            g["phase"], g["phaseEndsAt"] = "discuss", _now_ms() + 120000
        elif act == "extend_discuss" and g["phase"] == "discuss":
            g["phaseEndsAt"] = max(_now_ms(), g.get("phaseEndsAt") or _now_ms()) + 30000
        elif act == "to_vote" and g["phase"] == "discuss":
            g["phase"], g["votes"], g["phaseEndsAt"] = "vote", {}, _now_ms() + 20000
        elif act == "vote" and g["phase"] in ("vote", "revote"):
            tid = payload.get("targetId")
            if tid != "skip":
                if tid not in g["order"] or tid == actor["id"]:
                    raise ValueError("不能投给自己")
                if g["phase"] == "revote" and tid not in g["revoteCandidates"]:
                    raise ValueError("复投只能从平票候选中选择")
            g["votes"][actor["id"]] = tid
            if len(g["votes"]) >= len(g["order"]):
                _resolve_crown_vote(room, g)
        elif act == "force_reveal" and g["phase"] in ("vote", "revote"):
            _resolve_crown_vote(room, g)
        g["version"] += 1
        return g
    return g


def serialize_extra_game(room, g, players, viewer, is_screen):
    if g["type"] == "wits":
        _tick_wits(g)
        rev = g["phase"] in ("reveal", "ended")
        q = g["currentQuestion"]
        return {
            "id": g["id"], "type": "wits", "version": g["version"], "phase": g["phase"],
            "phaseEndsAt": g.get("phaseEndsAt"), "serverNow": _now_ms(), "round": g["round"], "totalRounds": g["totalRounds"],
            "maxBet": g["maxBet"], "guessReward": g["guessReward"], "players": players,
            "balances": g["balances"], "refills": g["refills"],
            "question": {"id": q["id"], "question": q["question"], "unit": q["unit"], "precision": q.get("precision", 0), "min": q["min"], "max": q["max"], "category": q.get("category", "")} if q else None,
            "guessedIds": list(g["guesses"].keys()),
            "myGuess": g["guesses"].get(viewer) if viewer else None,
            "buckets": [] if g["phase"] == "guess" else [
                {"id": b["id"], "value": b["value"], "mult": b["mult"], "isRef": b["isRef"], "guesserIds": b["guesserIds"] if rev else [], "count": len(b["guesserIds"])}
                for b in g["buckets"]
            ],
            "betLockedIds": list(g["bets"].keys()),
            "myBet": g["bets"].get(viewer) if viewer else None,
            "lastSettlement": g["lastSettlement"] if rev else None,
            "winnerIds": g["winnerIds"] if g["phase"] == "ended" else [],
        }

    if g["type"] == "crown":
        _tick_crown(room, g)
        ended = g["phase"] == "ended"
        my_priv = None
        if viewer and viewer in g["dice"]:
            h = g["dice"][viewer]
            is_thief = viewer == g["thiefId"]
            is_acc = viewer in g["accomplices"]
            my_priv = {
                "die": h,
                "role": "thief" if is_thief else ("accomplice" if is_acc else "guard"),
                "roleName": "👑 皇冠大盗" if is_thief else ("🤝 大盗共犯" if is_acc else "🛡️ 皇宫守卫"),
                "crownPresent": False if is_thief else (h < g["thiefDie"]),
                "coWakers": [pid for pid in g["byHour"][h] if pid != viewer],
                "thiefKnownId": g["thiefId"] if (is_thief or is_acc) else None,
                "canInspect": (not is_thief) and len(g["byHour"][h]) == 1,
                "inspection": g["inspections"].get(viewer),
            }
        timeline = [
            {"hour": h, "wakers": g["byHour"][h], "stoleHere": h == g["thiefDie"], "crownPresentBefore": h < g["thiefDie"]}
            for h in range(1, 7)
        ] if ended else None
        return {
            "id": g["id"], "type": "crown", "version": g["version"], "phase": g["phase"],
            "phaseEndsAt": g.get("phaseEndsAt"), "serverNow": _now_ms(), "players": players, "readyIds": g["readyIds"],
            "votedIds": list(g["votes"].keys()), "myVote": g["votes"].get(viewer) if viewer else None,
            "isRevote": g["isRevote"], "revoteCandidates": g["revoteCandidates"], "revoteCounts": g["revoteCounts"],
            "myPrivate": my_priv, "accusedId": g["accusedId"], "winner": g["winner"], "winReason": g["winReason"],
            "revealAll": {"thiefId": g["thiefId"], "thiefDie": g["thiefDie"], "accomplices": g["accomplices"], "dice": g["dice"], "inspections": g["inspections"], "votes": g["votes"], "timeline": timeline} if ended else None,
        }
    return None
