"""Party Hub 原生游戏全量自动化测试套件（正常流程 + 边界条件 + 特殊玩法 + 防作弊拦截）。"""
import json
import pathlib
import sys
import urllib.error
import urllib.request

BASE_DIR = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))
import preview_games_engine as pge

BASE_URL = "http://127.0.0.1:8091"
RESULTS = []


def req(method, path, body=None, token=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["X-Player-Token"] = token
    r = urllib.request.Request(BASE_URL + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(r, timeout=5) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="ignore")
        try:
            obj = json.loads(raw)
        except Exception:
            obj = {"raw": raw}
        return e.code, obj


def make_room(n=6, name="测试房"):
    st, d = req("POST", "/hub-api/api/rooms", {"roomName": name, "initialChips": 100, "playerName": "玩家1"})
    assert st == 201
    code = d["room"]["code"]
    ps = [{"id": d["me"]["id"], "token": d["me"]["token"], "name": "玩家1"}]
    for i in range(2, n + 1):
        st, dj = req("POST", f"/hub-api/api/rooms/{code}/join", {"playerName": f"玩家{i}"})
        assert st == 201
        ps.append({"id": dj["me"]["id"], "token": dj["me"]["token"], "name": f"玩家{i}"})
    return code, ps


def run_case(name, fn):
    try:
        fn()
        RESULTS.append((name, "PASS", ""))
        print(f"[PASS] {name}")
    except Exception as exc:
        RESULTS.append((name, "FAIL", str(exc)))
        print(f"[FAIL] {name} -> {exc}")


# ==================== 1. 房间、踢人、机器人与人数不足拦截 ====================
def test_room_kick_bots_and_min_players():
    code, ps = make_room(1, "人数边界房")
    host = ps[0]
    # 1 人不能开任何多人游戏
    for gt in ["holdem", "taboo", "undercover", "onuw", "werewolf", "avalon", "justone", "fakeartist"]:
        st, _ = req("POST", f"/hub-api/api/rooms/{code}/game/start", {"gameType": gt}, host["token"])
        assert st == 400, f"1p should block {gt}, got {st}"

    # 补满 6 人机器人 -> 踢掉 1 个 -> 剩余 5 人 -> 清空机器人 -> 回到 1 人
    st, d = req("POST", f"/hub-api/api/rooms/{code}/bots/fill", {"count": 6}, host["token"])
    assert st == 200 and len(d["room"]["players"]) == 6
    bot_id = [p["id"] for p in d["room"]["players"] if p["id"] != host["id"]][0]

    # 房主不能踢自己
    st, _ = req("DELETE", f"/hub-api/api/rooms/{code}/players/{host['id']}", token=host["token"])
    assert st == 400

    # 房主踢掉 1 个机器人
    st, d = req("DELETE", f"/hub-api/api/rooms/{code}/players/{bot_id}", token=host["token"])
    assert st == 200 and len(d["room"]["players"]) == 5

    # 再加 1 个真人，验证非房主不能踢别人 (403)
    _, d2 = req("POST", f"/hub-api/api/rooms/{code}/join", {"playerName": "路人"})
    other_bot = [p["id"] for p in d2["room"]["players"] if p["id"] not in (host["id"], d2["me"]["id"])][0]
    st, _ = req("DELETE", f"/hub-api/api/rooms/{code}/players/{other_bot}", token=d2["me"]["token"])
    assert st == 403

    # 一键清空全部机器人，只剩房主 + 路人 = 2 人
    st, d = req("POST", f"/hub-api/api/rooms/{code}/bots/clear", {}, host["token"])
    assert st == 200 and len(d["room"]["players"]) == 2

    # 2 人可开德州/害你在心口难开，但不能开谁是卧底(需3)/狼人杀(需4)/阿瓦隆(需5)
    for gt in ["undercover", "onuw", "werewolf", "avalon"]:
        st, _ = req("POST", f"/hub-api/api/rooms/{code}/game/start", {"gameType": gt}, host["token"])
        assert st == 400, f"2p should block {gt}, got {st}"


# ==================== 2. 狼人杀特殊边界：奶穿 / 连守 / 自救 / 平票 / 猎人毒杀不开枪 ====================
def test_werewolf_special_rules():
    # 直接测引擎级精确场景（可控角色分配，覆盖极端边界）
    room = {
        "code": "9001", "hostPlayerId": "p1",
        "players": {
            f"p{i}": {"id": f"p{i}", "name": f"玩家{i}", "avatar": "🦊", "seat": i, "joinedAt": i, "isVirtual": False}
            for i in range(1, 7)
        },
    }
    pge.start_game(room, "werewolf", {"withGuard": True, "withHunter": True})
    g = room["activeGame"]
    # 手动指定确定性角色：p1,p2=狼, p3=守卫, p4=预言家, p5=女巫, p6=猎人
    g["roles"] = {"p1": "wolf", "p2": "wolf", "p3": "guard", "p4": "seer", "p5": "witch", "p6": "hunter"}
    for i in range(1, 7):
        pge.handle_action(room, room["players"][f"p{i}"], {"action": "ready"})
    assert g["phase"] == "night_wolf"

    # A. 同守同救奶穿测试：狼刀 p4，守卫守 p4，女巫救 p4 -> p4 必须奶穿死亡！
    pge.handle_action(room, room["players"]["p1"], {"action": "wolf_kill", "targetId": "p4", "confirm": True})
    pge.handle_action(room, room["players"]["p3"], {"action": "guard_protect", "targetId": "p4"})
    pge.handle_action(room, room["players"]["p4"], {"action": "seer_check", "targetId": "p1"})
    assert g["seerChecks"]["p1"] == "wolf"
    pge.handle_action(room, room["players"]["p4"], {"action": "seer_done"})
    pge.handle_action(room, room["players"]["p5"], {"action": "witch_act", "mode": "heal"})
    assert "p4" not in g["aliveIds"], "同守同救应该奶穿导致 p4 死亡！"
    assert g["phase"] == "day_speak"

    # B. 白天平票平安日测试（p1,p2 投 p6；p3,p5 投 p1；p6 弃票 -> 2:2 平票！）
    pge.handle_action(room, room["players"]["p1"], {"action": "to_vote"})
    pge.handle_action(room, room["players"]["p1"], {"action": "vote", "targetId": "p6"})
    pge.handle_action(room, room["players"]["p2"], {"action": "vote", "targetId": "p6"})
    pge.handle_action(room, room["players"]["p3"], {"action": "vote", "targetId": "p1"})
    pge.handle_action(room, room["players"]["p5"], {"action": "vote", "targetId": "p1"})
    pge.handle_action(room, room["players"]["p6"], {"action": "vote", "targetId": "skip"})
    assert g["phase"] == "day_reveal" and g["lastVoteReveal"]["isTie"] is True and g["lastVoteReveal"]["eliminatedId"] is None

    # C. 第 2 晚：守卫连守 p4 必须报错；女巫毒死猎人 p6 绝不能触发 hunter_shoot！
    pge.handle_action(room, room["players"]["p1"], {"action": "next_night"})
    pge.handle_action(room, room["players"]["p1"], {"action": "wolf_kill", "targetId": "p5", "confirm": True})
    try:
        pge.handle_action(room, room["players"]["p3"], {"action": "guard_protect", "targetId": "p4"})
        raise AssertionError("守卫连守同一人应该被拒绝")
    except ValueError:
        pass
    pge.handle_action(room, room["players"]["p3"], {"action": "guard_protect", "targetId": "p5"})
    # 第 2 晚女巫毒死猎人 p6 -> 猎人被毒不能开枪，且因神职全灭或只剩 p3/p5 继续
    pge.handle_action(room, room["players"]["p5"], {"action": "witch_act", "mode": "poison", "targetId": "p6"})
    assert "p6" not in g["aliveIds"] and g["phase"] != "hunter_shoot", "猎人被毒死绝不能触发开枪！"


def test_werewolf_hunter_shot_and_witch_self_save_limit():
    room = {
        "code": "9002", "hostPlayerId": "p1",
        "players": {f"p{i}": {"id": f"p{i}", "name": f"玩家{i}", "avatar": "🦊", "seat": i, "joinedAt": i, "isVirtual": False} for i in range(1, 7)},
    }
    pge.start_game(room, "werewolf", {"withHunter": True})
    g = room["activeGame"]
    g["roles"] = {"p1": "wolf", "p2": "wolf", "p3": "seer", "p4": "witch", "p5": "hunter", "p6": "villager"}
    for i in range(1, 7):
        pge.handle_action(room, room["players"][f"p{i}"], {"action": "ready"})

    # 狼刀猎人 p5，女巫不救 -> 触发猎人开枪 hunter_shoot -> 猎人开枪带走 p1 狼！
    pge.handle_action(room, room["players"]["p1"], {"action": "wolf_kill", "targetId": "p5", "confirm": True})
    pge.handle_action(room, room["players"]["p3"], {"action": "seer_done"})
    pge.handle_action(room, room["players"]["p4"], {"action": "witch_act", "mode": "skip"})
    assert g["phase"] == "hunter_shoot" and g["pendingHunterId"] == "p5"
    pge.handle_action(room, room["players"]["p5"], {"action": "hunter_shoot", "targetId": "p1"})
    assert "p1" not in g["aliveIds"] and g["phase"] == "day_speak"

    # 第 2 晚狼刀女巫 p4，女巫试图第 2 晚自救必须报错！
    pge.handle_action(room, room["players"]["p2"], {"action": "to_vote"})
    for pid in list(g["aliveIds"]):
        pge.handle_action(room, room["players"][pid], {"action": "vote", "targetId": "skip"})
    pge.handle_action(room, room["players"]["p2"], {"action": "next_night"})
    pge.handle_action(room, room["players"]["p2"], {"action": "wolf_kill", "targetId": "p4", "confirm": True})
    pge.handle_action(room, room["players"]["p3"], {"action": "seer_done"})
    try:
        pge.handle_action(room, room["players"]["p4"], {"action": "witch_act", "mode": "heal"})
        raise AssertionError("女巫第 2 晚自救应该被拒绝")
    except ValueError:
        pass


# ==================== 3. 极速一夜狼人（ONUW） ====================
def test_onuw_full_and_swaps():
    code, ps = make_room(6, "极速一夜狼人房")
    st, g = req("POST", f"/hub-api/api/rooms/{code}/game/start", {"gameType": "onuw"}, ps[0]["token"])
    assert st == 201 and g["game"]["phase"] == "night"
    # 大屏不泄露身份
    _, scr = req("GET", f"/hub-api/api/rooms/{code}/game?view=screen")
    assert scr["game"]["myInitialRole"] is None

    for p in ps:
        _, pv = req("GET", f"/hub-api/api/rooms/{code}/game", token=p["token"])
        r = pv["game"]["myInitialRole"]
        others = [x["id"] for x in ps if x["id"] != p["id"]]
        if r == "robber":
            req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "night_act", "targetId": others[0]}, p["token"])
        elif r == "troublemaker":
            req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "night_act", "target1": others[0], "target2": others[1]}, p["token"])
        elif r == "seer":
            req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "night_act", "mode": "center", "c1": 0, "c2": 1}, p["token"])
        else:
            req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "night_act", "centerIdx": 0}, p["token"])

    _, st_d = req("GET", f"/hub-api/api/rooms/{code}/game", token=ps[0]["token"])
    assert st_d["game"]["phase"] == "discuss"
    req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "to_vote"}, ps[0]["token"])
    for p in ps:
        tid = ps[1]["id"] if p["id"] == ps[0]["id"] else ps[0]["id"]
        req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "vote", "targetId": tid}, p["token"])
    _, end = req("GET", f"/hub-api/api/rooms/{code}/game", token=ps[0]["token"])
    assert end["game"]["phase"] == "ended" and len(end["game"]["revealAll"]["centerCards"]) == 3


# ==================== 4. 阿瓦隆特殊玩法：好人禁出失败 + 5次否决红方胜 ====================
def test_avalon_anticheat_and_5_rejects():
    code, ps = make_room(6, "阿瓦隆边界房")
    req("POST", f"/hub-api/api/rooms/{code}/game/start", {"gameType": "avalon"}, ps[0]["token"])
    roles = {}
    for p in ps:
        _, pv = req("GET", f"/hub-api/api/rooms/{code}/game", token=p["token"])
        roles[p["id"]] = pv["game"]["myRole"]
        if roles[p["id"]] == "percival":
            assert len(pv["game"]["myVision"]) == 2, "派西维尔必须看到梅林+莫甘娜共2人"
        req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "ready"}, p["token"])

    # A. 好人强行提交 card='fail' 必须被服务端强制矫正为 'success'！
    _, st = req("GET", f"/hub-api/api/rooms/{code}/game", token=ps[0]["token"])
    good_ids = [p["id"] for p in ps if roles[p["id"]] in ("merlin", "percival", "loyal")]
    leader_tok = next(p["token"] for p in ps if p["id"] == st["game"]["leaderId"])
    req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "propose", "teamIds": good_ids[:2]}, leader_tok)
    for p in ps:
        req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "vote_team", "choice": "approve"}, p["token"])
    for gid in good_ids[:2]:
        tok = next(p["token"] for p in ps if p["id"] == gid)
        req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "quest_card", "card": "fail"}, tok)
    _, after_q1 = req("GET", f"/hub-api/api/rooms/{code}/game", token=ps[0]["token"])
    assert after_q1["game"]["questResults"][0]["passed"] is True and after_q1["game"]["questResults"][0]["fails"] == 0, "好人作弊点失败应被锁死为成功！"

    # B. 连续 5 次否决组队 -> 红方直接获胜！
    for _ in range(5):
        _, st = req("GET", f"/hub-api/api/rooms/{code}/game", token=ps[0]["token"])
        leader_tok = next(p["token"] for p in ps if p["id"] == st["game"]["leaderId"])
        need = st["game"]["needSize"]
        req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "propose", "teamIds": [p["id"] for p in ps[:need]]}, leader_tok)
        for p in ps:
            req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "vote_team", "choice": "reject"}, p["token"])
    _, end = req("GET", f"/hub-api/api/rooms/{code}/game", token=ps[0]["token"])
    assert end["game"]["phase"] == "ended" and end["game"]["winner"] == "evil"


# ==================== 5. 德州扑克：10种牌型全覆盖 + All-In摊牌 + 弃牌胜 + 庄家轮转 ====================
def test_holdem_evaluator_and_special_plays():
    def mk(arr):
        m = {"J": 11, "Q": 12, "K": 13, "A": 14}
        return [{"r": m[x[:-1]] if x[:-1] in m else int(x[:-1]), "s": x[-1]} for x in arr]

    hands = [
        ("高牌", mk(["2♠", "5♦", "7♣", "9♥", "J♠", "K♦", "3♣"])),
        ("一对", mk(["2♠", "2♦", "7♣", "9♥", "J♠", "K♦", "3♣"])),
        ("两对", mk(["2♠", "2♦", "7♣", "7♥", "J♠", "K♦", "3♣"])),
        ("三条", mk(["8♠", "8♦", "8♣", "2♥", "J♠", "K♦", "3♣"])),
        ("顺子(A2345)", mk(["A♠", "2♦", "3♣", "4♥", "5♠", "K♦", "9♣"])),
        ("同花", mk(["2♥", "5♥", "7♥", "9♥", "K♥", "3♣", "4♠"])),
        ("葫芦", mk(["Q♠", "Q♦", "Q♣", "9♥", "9♠", "2♦", "3♣"])),
        ("四条", mk(["A♠", "A♦", "A♣", "A♥", "9♠", "2♦", "3♣"])),
        ("同花顺", mk(["5♠", "6♠", "7♠", "8♠", "9♠", "2♦", "3♣"])),
        ("皇家同花顺", mk(["10♠", "J♠", "Q♠", "K♠", "A♠", "2♦", "3♣"])),
    ]
    scores = [pge._eval7(h)["score"] for _, h in hands]
    assert scores == sorted(scores) and len(set(scores)) == 10, f"牌型大小排序异常: {scores}"

    # 2 人单挑 All-In 直接发完 5 张公共牌摊牌 + next_hand 轮转庄家
    code, ps = make_room(2, "德州单挑房")
    _, g = req("POST", f"/hub-api/api/rooms/{code}/game/start", {"gameType": "holdem"}, ps[0]["token"])
    d1 = g["game"]["dealerId"]
    cur = g["game"]["currentTurnId"]
    tok1 = next(p["token"] for p in ps if p["id"] == cur)
    tok2 = next(p["token"] for p in ps if p["id"] != cur)
    req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "allin"}, tok1)
    _, sd = req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "call"}, tok2)
    assert sd["game"]["phase"] == "showdown" and len(sd["game"]["community"]) == 5

    # 下一手庄家必须轮换
    _, g2 = req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "next_hand"}, ps[0]["token"])
    assert g2["game"]["dealerId"] != d1 and g2["game"]["handNo"] == 2

    # 弃牌直接判胜
    cur2 = g2["game"]["currentTurnId"]
    tok_f = next(p["token"] for p in ps if p["id"] == cur2)
    _, sd2 = req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "fold"}, tok_f)
    assert sd2["game"]["phase"] == "showdown" and sd2["game"]["winners"][0]["handName"] == "其余玩家弃牌"


# ==================== 6. 谁是卧底 / 害你在心口难开 / 只言片语 / 假面艺术家 ====================
def test_other_4_native_multiplayer():
    code, ps = make_room(5, "四合一联机房")
    # 谁是卧底含白板 + 连续两局绝不重复同一卧底/同一词对/同一首发发言人
    _, g = req("POST", f"/hub-api/api/rooms/{code}/game/start", {"gameType": "undercover", "options": {"includeBlank": True}}, ps[0]["token"])
    words = [req("GET", f"/hub-api/api/rooms/{code}/game", token=p["token"])[1]["game"]["myWord"] for p in ps]
    assert "（你是白板）" in words, "5人局勾选白板应发到白板"
    # 引擎级连续 5 局验证：相邻两局绝不重复同一卧底 & 绝不重复同一首发发言人
    uc_room = {
        "code": "9005", "hostPlayerId": "p1",
        "players": {f"p{i}": {"id": f"p{i}", "name": f"玩家{i}", "avatar": "🦊", "seat": i, "joinedAt": i, "isVirtual": False} for i in range(1, 6)},
    }
    prev_spy, prev_start = None, None
    for _ in range(5):
        g_uc = pge.start_game(uc_room, "undercover", {})
        cur_spy = sorted(pid for pid, r in g_uc["roles"].items() if r == "spy")
        cur_start = g_uc["startPlayerId"]
        if prev_spy is not None:
            assert cur_spy != prev_spy, f"连续两局卧底重复: {cur_spy}"
            assert cur_start != prev_start, f"连续两局首发发言人重复: {cur_start}"
        prev_spy, prev_start = cur_spy, cur_start

    # 害你在心口难开防作弊
    req("POST", f"/hub-api/api/rooms/{code}/game/start", {"gameType": "taboo"}, ps[0]["token"])
    _, tv = req("GET", f"/hub-api/api/rooms/{code}/game", token=ps[0]["token"])
    assert tv["game"]["visibleWords"][ps[0]["id"]] is None and tv["game"]["visibleWords"][ps[1]["id"]] is not None
    old_w = tv["game"]["visibleWords"][ps[1]["id"]]
    _, tv2 = req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "catch", "targetId": ps[1]["id"]}, ps[0]["token"])
    assert tv2["game"]["strikes"][ps[1]["id"]] == 1 and tv2["game"]["visibleWords"][ps[1]["id"]] != old_w

    # 只言片语自动消重（大小写不敏感）
    _, jg = req("POST", f"/hub-api/api/rooms/{code}/game/start", {"gameType": "justone"}, ps[0]["token"])
    gid = jg["game"]["guesserId"]
    others = [p for p in ps if p["id"] != gid]
    _, gv = req("GET", f"/hub-api/api/rooms/{code}/game", token=next(p["token"] for p in ps if p["id"] == gid))
    assert gv["game"]["secretWord"] is None, "猜词人绝不能看到题目词"
    req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "submit_clue", "clue": "Apple"}, others[0]["token"])
    req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "submit_clue", "clue": "apple"}, others[1]["token"])
    req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "submit_clue", "clue": "水果"}, others[2]["token"])
    _, jd = req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "submit_clue", "clue": "红色"}, others[3]["token"])
    assert jd["game"]["phase"] == "dedupe" and len(jd["game"]["cancelledIds"]) == 2

    # 假面艺术家（2轮10笔自动进投票）
    _, fg = req("POST", f"/hub-api/api/rooms/{code}/game/start", {"gameType": "fakeartist"}, ps[0]["token"])
    for _ in range(10):
        cid = fg["game"]["currentDrawerId"]
        tok = next(p["token"] for p in ps if p["id"] == cid)
        _, fg = req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "stroke", "points": [{"x": 0.1, "y": 0.1}, {"x": 0.5, "y": 0.5}]}, tok)
    assert fg["game"]["phase"] == "vote"


# ==================== 7. 全局筹码权限与零和清算 + 5款原生静态热场游戏 ====================
def test_ledger_permissions_and_static_games():
    code, ps = make_room(4, "筹码权限房")
    # 开启仅房主可记账 -> 玩家2记账必须 403
    req("PATCH", f"/hub-api/api/rooms/{code}/settings", {"hostOnlyRecord": True}, ps[0]["token"])
    st, _ = req("POST", f"/hub-api/api/rooms/{code}/transactions", {"type": "adjust", "targetIds": [ps[0]["id"]], "amount": 10}, ps[1]["token"])
    assert st == 403

    # 房主记一笔自摸 1赢3付 20 -> 零和守恒 & 清算3笔
    st, d = req("POST", f"/hub-api/api/rooms/{code}/transactions", {"type": "transfer", "toId": ps[0]["id"], "fromIds": [p["id"] for p in ps[1:]], "amount": 20, "note": "自摸"}, ps[0]["token"])
    assert st == 201 and d["room"]["settlements"]["isZeroSum"] is True and len(d["room"]["settlements"]["transfers"]) == 3

    # 撤销其中一笔
    tx_id = d["room"]["transactions"][0]["id"]
    st, d2 = req("POST", f"/hub-api/api/rooms/{code}/transactions/{tx_id}/undo", {}, ps[0]["token"])
    assert st == 200 and len(d2["room"]["settlements"]["transfers"]) == 2

    # 筹码圆桌全场互动特效广播接口（炸弹/动感光波/干杯）
    st_fx, dfx = req("POST", f"/hub-api/api/rooms/{code}/fx", {"fxType": "beam", "toId": ps[1]["id"]}, ps[0]["token"])
    assert st_fx == 200 and dfx["fx"]["fxType"] == "beam" and dfx["fx"]["toId"] == ps[1]["id"]

    # 10 款原生单机热场游戏 HTTP 200（原有 5 款 + 新增 5 款单手机操作台游戏）
    for f in [
        "bomb.html", "truth-dare.html", "dice.html", "wheel.html", "turtle-soup.html",
        "finger-picker.html", "croc-bite.html", "kings-cup.html", "reflex-duel.html", "pass-undercover.html",
    ]:
        with urllib.request.urlopen(f"{BASE_URL}/games/classic/{f}", timeout=5) as r:
            assert r.status == 200, f"static game {f} failed"


# ==================== 8. 极速一夜狼人单人+5机器人完整自动演练 ====================
def test_onuw_solo_with_bots():
    code, ps = make_room(1, "一夜狼机器人房")
    host = ps[0]
    req("POST", f"/hub-api/api/rooms/{code}/bots/fill", {"count": 6}, host["token"])
    st, g = req("POST", f"/hub-api/api/rooms/{code}/game/start", {"gameType": "onuw"}, host["token"])
    assert st == 201 and g["game"]["phase"] == "night"
    r = g["game"]["myInitialRole"]
    others = [p["id"] for p in req("GET", f"/hub-api/api/rooms/{code}", token=host["token"])[1]["room"]["players"] if p["id"] != host["id"]]
    if r == "robber":
        _, g = req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "night_act", "targetId": others[0]}, host["token"])
    elif r == "troublemaker":
        _, g = req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "night_act", "target1": others[0], "target2": others[1]}, host["token"])
    elif r == "seer":
        _, g = req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "night_act", "mode": "center", "c1": 0, "c2": 1}, host["token"])
    else:
        _, g = req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "night_act", "centerIdx": 0}, host["token"])
    assert g["game"]["phase"] == "discuss", f"机器人应自动完成夜晚并进入讨论，当前: {g['game']['phase']}"
    req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "to_vote"}, host["token"])
    _, end = req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "vote", "targetId": others[0]}, host["token"])
    assert end["game"]["phase"] == "ended", f"机器人应自动完成投票并结算，当前: {end['game']['phase']}"


# ==================== 9. 阿瓦隆 7 人局第 4 轮双败保护 & 刺杀梅林 ====================
def test_avalon_7p_double_fail_and_assassin():
    room = {
        "code": "9003", "hostPlayerId": "p1",
        "players": {f"p{i}": {"id": f"p{i}", "name": f"玩家{i}", "avatar": "🦊", "seat": i, "joinedAt": i, "isVirtual": False} for i in range(1, 8)},
    }
    pge.start_game(room, "avalon", {})
    g = room["activeGame"]
    g["roles"] = {"p1": "merlin", "p2": "percival", "p3": "loyal", "p4": "loyal", "p5": "assassin", "p6": "morgana", "p7": "minion"}
    for i in range(1, 8):
        pge.handle_action(room, room["players"][f"p{i}"], {"action": "ready"})

    def run_quest(team_ids, fail_ids):
        leader = room["players"][g["playerOrder"][g["leaderIdx"]]]
        pge.handle_action(room, leader, {"action": "propose", "teamIds": team_ids})
        for i in range(1, 8):
            pge.handle_action(room, room["players"][f"p{i}"], {"action": "vote_team", "choice": "approve"})
        for pid in team_ids:
            card = "fail" if pid in fail_ids else "success"
            pge.handle_action(room, room["players"][pid], {"action": "quest_card", "card": card})

    # 第1轮(2人)红胜, 第2轮(3人)蓝胜, 第3轮(3人)蓝胜 -> 此时 2蓝1红，进入第4轮(4人，7人局需2张失败才判失败！)
    run_quest(["p1", "p5"], ["p5"])
    run_quest(["p1", "p2", "p3"], [])
    run_quest(["p1", "p2", "p3"], [])
    assert g["questIdx"] == 3 and g["questSizes"][3] == 4
    # 第4轮仅 1 张失败 -> 7人局双败保护，任务仍然成功！蓝方 3 胜进入刺杀阶段
    run_quest(["p1", "p2", "p3", "p5"], ["p5"])
    assert g["questResults"][3]["fails"] == 1 and g["questResults"][3]["passed"] is True, "7人局第4轮1张失败应判成功！"
    assert g["phase"] == "assassinate"
    # 刺客精准刺杀梅林 p1 -> 红方逆转胜
    pge.handle_action(room, room["players"]["p5"], {"action": "assassinate", "targetId": "p1"})
    assert g["phase"] == "ended" and g["winner"] == "evil"


# ==================== 10. 越权/错回合非法操作拦截 ====================
def test_illegal_action_interceptions():
    # 10.1 德州扑克非当前行动玩家强行 call 必须返回 400
    code, ps = make_room(3, "非法拦截房")
    _, g = req("POST", f"/hub-api/api/rooms/{code}/game/start", {"gameType": "holdem"}, ps[0]["token"])
    cur = g["game"]["currentTurnId"]
    wrong_tok = next(p["token"] for p in ps if p["id"] != cur)
    st, _ = req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "call"}, wrong_tok)
    assert st == 400, f"德州非当前玩家行动应返回 400，实际 {st}"

    # 10.2 假面艺术家非当前画手提交笔画必须返回 400
    _, fg = req("POST", f"/hub-api/api/rooms/{code}/game/start", {"gameType": "fakeartist"}, ps[0]["token"])
    drawer = fg["game"]["currentDrawerId"]
    other_tok = next(p["token"] for p in ps if p["id"] != drawer)
    st, _ = req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "stroke", "points": [{"x": 0.1, "y": 0.1}]}, other_tok)
    assert st == 400, f"假面艺术家非当前画手落笔应返回 400，实际 {st}"

    # 10.3 狼人杀非狼人玩家在狼人夜强行刀人必须报错
    room = {
        "code": "9004", "hostPlayerId": "p1",
        "players": {f"p{i}": {"id": f"p{i}", "name": f"玩家{i}", "avatar": "🦊", "seat": i, "joinedAt": i, "isVirtual": False} for i in range(1, 5)},
    }
    pge.start_game(room, "werewolf", {})
    room["activeGame"]["roles"] = {"p1": "wolf", "p2": "seer", "p3": "witch", "p4": "villager"}
    for i in range(1, 5):
        pge.handle_action(room, room["players"][f"p{i}"], {"action": "ready"})
    try:
        pge.handle_action(room, room["players"]["p2"], {"action": "wolf_kill", "targetId": "p4", "confirm": True})
        raise AssertionError("非狼人刀人应该被拦截")
    except ValueError:
        pass


# ==================== 11. Node 后端协议与前端文件完整性静态校验 ====================
def test_node_and_frontend_parity():
    ge_js = (BASE_DIR / "services" / "hub-api" / "games-engine.js").read_text(encoding="utf-8")
    sv_js = (BASE_DIR / "services" / "hub-api" / "server.js").read_text(encoding="utf-8")
    pl_js = (BASE_DIR / "hub" / "play.js").read_text(encoding="utf-8")
    games_json = json.loads((BASE_DIR / "hub" / "games.json").read_text(encoding="utf-8"))

    # 所有 8 款原生联机游戏都在 Node 引擎 & 前端 play.js 中实现
    for gt in ["werewolf", "onuw", "undercover", "avalon", "holdem", "taboo", "justone", "fakeartist"]:
        assert f'"{gt}"' in ge_js or f"'{gt}'" in ge_js, f"Node games-engine.js 缺少 {gt}"
    assert 'app.delete("/api/rooms/:code/players/:playerId"' in sv_js or "app.delete('/api/rooms/:code/players/:playerId'" in sv_js, "Node server.js 缺少踢人 DELETE 接口"
    assert "renderOnuw" in pl_js and "renderHoldem" in pl_js and "data-kick" in pl_js and "btn-clear-bots" in pl_js, "hub/play.js 缺少关键渲染或踢人控件"
    assert any(x["id"] == "onuw-online" for x in games_json["games"]), "hub/games.json 缺少 onuw-online 入口"

    # 校验所有 games.json 里的本地图片路径均存在
    for item in games_json["games"]:
        img = item.get("image", "")
        if img.startswith("assets/"):
            assert (BASE_DIR / "hub" / img).exists(), f"缺失封面图片: {img}"


# ==================== 12. 5人重复入房防重校验（1设备严格=1席位） ====================
def test_five_players_no_duplicate_slots():
    # 5 台设备：房主开房 + 4 位朋友入房，每人用相同 deviceId 重复 join 3 次，总人数必须严格 == 5！
    st, d0 = req("POST", "/hub-api/api/rooms", {"playerName": "房主", "deviceId": "dev_1"})
    assert st == 201
    code = d0["room"]["code"]
    host_id = d0["me"]["id"]
    host_tok = d0["me"]["token"]
    # 房主自己再 join 2 次 -> 还是 1 人
    for _ in range(2):
        st2, dr = req("POST", f"/hub-api/api/rooms/{code}/join", {"deviceId": "dev_1"})
        assert st2 == 200 and dr["me"]["id"] == host_id and len(dr["room"]["players"]) == 1

    # 4 位朋友每人重复 join 3 次（模拟大厅拨盘 + 跳游戏页 + 刷新）
    ids = {host_id}
    for idx in range(2, 6):
        dev = f"dev_{idx}"
        first_id = None
        for attempt in range(3):
            stj, dj = req("POST", f"/hub-api/api/rooms/{code}/join", {"deviceId": dev})
            assert stj in (200, 201)
            if first_id is None:
                first_id = dj["me"]["id"]
                ids.add(first_id)
            else:
                assert dj["me"]["id"] == first_id, f"设备 {dev} 第 {attempt+1} 次加入产生了重复账号！"
            assert len(dj["room"]["players"]) == idx, f"当前应为 {idx} 人，实际 {len(dj['room']['players'])} 人"

    assert len(ids) == 5
    # 禁止重名校验：新设备用已占用昵称 join 必须返回 400；改名重名必须 400；添加虚拟玩家重名必须 400
    st_dup_join, _ = req("POST", f"/hub-api/api/rooms/{code}/join", {"playerName": "房主", "deviceId": "dev_99"})
    assert st_dup_join == 400, f"重名入房应返回 400，实际 {st_dup_join}"
    p2_tok = req("POST", f"/hub-api/api/rooms/{code}/join", {"deviceId": "dev_2"})[1]["me"]["token"]
    st_dup_ren, _ = req("PATCH", f"/hub-api/api/rooms/{code}/profile", {"name": "房主"}, p2_tok)
    assert st_dup_ren == 400, f"改名重名应返回 400，实际 {st_dup_ren}"
    st_dup_vp, _ = req("POST", f"/hub-api/api/rooms/{code}/virtual-players", {"name": "房主"}, host_tok)
    assert st_dup_vp == 400, f"虚拟玩家重名应返回 400，实际 {st_dup_vp}"
    # 踢人后再默认加虚拟玩家，绝不能生成与现有玩家重名的默认名
    st_vp, dvp = req("POST", f"/hub-api/api/rooms/{code}/virtual-players", {"name": ""}, host_tok)
    assert st_vp == 201
    names = [p["name"] for p in dvp["room"]["players"]]
    assert len(names) == len(set(names)), f"存在重名玩家: {names}"

    # 开启狼人杀后，房间快照必须带 activeGameType == 'werewolf' 供自动跳转
    req("POST", f"/hub-api/api/rooms/{code}/game/start", {"gameType": "werewolf"}, host_tok)
    st3, d3 = req("POST", f"/hub-api/api/rooms/{code}/join", {"deviceId": "dev_2"})
    assert st3 == 200 and d3["room"]["activeGameType"] == "werewolf" and len(d3["room"]["players"]) == 6

    # 静态校验：app.js / room-widget.js / play.js 全部统一使用 party-hub-session-v1，绝不出现旧错键
    for rel in ["hub/app.js", "hub/room-widget.js", "hub/play.js"]:
        txt = (BASE_DIR / rel).read_text(encoding="utf-8")
        assert "party-hub-room-session-v1" not in txt, f"{rel} 存在错误会话键名！"
        assert "party-hub-session-v1" in txt, f"{rel} 缺少统一会话键名！"


# ==================== 14. v2.3.0 头像防重 / 踢人重排号 / selectedGame / 卧底自爆与10秒结算锁 ====================
def test_v230_avatars_seats_and_undercover_upgrades():
    code, ps = make_room(5, "v230专项房")
    # 1. 头像不重复：p2 试图抢占 p1 的头像必须返回 400；换空闲头像 🦖 必须 200
    r0 = req("GET", f"/hub-api/api/rooms/{code}", token=ps[0]["token"])[1]["room"]
    p1_ava = next(p["avatar"] for p in r0["players"] if p["id"] == ps[0]["id"])
    st_dup_ava, _ = req("PATCH", f"/hub-api/api/rooms/{code}/profile", {"avatar": p1_ava}, ps[1]["token"])
    assert st_dup_ava == 400, f"抢占他人头像应返回 400，实际 {st_dup_ava}"
    st_ok_ava, _ = req("PATCH", f"/hub-api/api/rooms/{code}/profile", {"avatar": "🦖"}, ps[1]["token"])
    assert st_ok_ava == 200

    # 2. 踢掉 2 号玩家后，剩余 4 名真人座位号必须自动紧凑重排为 [1, 2, 3, 4]
    st_k, dk = req("DELETE", f"/hub-api/api/rooms/{code}/players/{ps[1]['id']}", token=ps[0]["token"])
    assert st_k == 200
    seats = sorted(p["seat"] for p in dk["room"]["players"] if not p["isVirtual"])
    assert seats == [1, 2, 3, 4], f"踢人后座位应重排为 [1,2,3,4]，实际 {seats}"

    # 3. 房主设置 selectedGame = 'undercover' -> 新玩家 join 立刻拿到 selectedGame == 'undercover'
    req("PATCH", f"/hub-api/api/rooms/{code}/settings", {"selectedGame": "undercover"}, ps[0]["token"])
    st_j, dj = req("POST", f"/hub-api/api/rooms/{code}/join", {"deviceId": "dev_v230_new"})
    assert st_j == 201 and dj["room"]["selectedGame"] == "undercover"

    # 4. 谁是卧底引擎：30s看词超时自动进发言 -> 卧底被投出进 spy_guess -> 自爆猜中平民词翻盘 -> 10秒结算锁拦截重开
    uc_room = {
        "code": "9230", "hostPlayerId": "p1",
        "players": {f"p{i}": {"id": f"p{i}", "name": f"玩家{i}", "avatar": "🦊", "seat": i, "joinedAt": i, "isVirtual": False} for i in range(1, 6)},
    }
    g = pge.start_game(uc_room, "undercover", {"includeBlank": True})
    assert g["phase"] == "deal" and g["phaseEndsAt"] is not None
    # 模拟 30s 超时 -> serialize_game 自动推进到 speak
    g["phaseEndsAt"] = 1
    sv = pge.serialize_game(uc_room, "p1", False)
    assert sv["phase"] == "speak", "看词超时应自动进入发言"

    # 白板自爆猜错出局 -> 游戏继续；再投出卧底 -> 进入 spy_guess -> 卧底猜中平民词绝地翻盘！
    blank_id = next(pid for pid, r in g["roles"].items() if r == "blank")
    spy_id = next(pid for pid, r in g["roles"].items() if r == "spy")
    pge.handle_action(uc_room, uc_room["players"][blank_id], {"action": "blank_guess", "guess": "肯定不对的词"})
    assert blank_id not in g["aliveIds"] and g["phase"] == "reveal"
    pge.handle_action(uc_room, uc_room["players"]["p1"], {"action": "next_round"})
    pge.handle_action(uc_room, uc_room["players"]["p1"], {"action": "to_vote"})
    for pid in list(g["aliveIds"]):
        tid = "skip" if pid == spy_id else spy_id
        pge.handle_action(uc_room, uc_room["players"][pid], {"action": "vote", "targetId": tid})
    assert g["phase"] == "spy_guess" and g["pendingSpyId"] == spy_id, "投出卧底应进入临终自爆阶段"

    pge.handle_action(uc_room, uc_room["players"][spy_id], {"action": "spy_guess", "guess": g["civWord"]})
    assert g["phase"] == "ended" and g["winner"] == "spy" and g["canRestartAt"] is not None

    # 10秒结算锁拦截：未满10秒重开必须报错！
    try:
        pge.start_game(uc_room, "undercover", {})
        raise AssertionError("10秒结算展示期内应禁止重开")
    except ValueError:
        pass


# ==================== 15. v2.4.0 神算大富翁（Wits）全流程、防作弊、参考估值、存疑回滚与静态资源 ====================
def test_wits_engine_and_boundaries():
    # 1. 静态资源与单机版页面 HTTP 200 校验
    for url in [
        "/games/classic/pass-wits.html",
        "/games/classic/pass-crown.html",
        "/assets/cards/wits-cover.jpg",
        "/assets/cards/crown-cover.jpg",
        "/data/wits-questions.json",
    ]:
        with urllib.request.urlopen(f"{BASE_URL}{url}") as resp:
            assert resp.status == 200, f"{url} 应返回 200"

    # 2. 2 人局自动注入预置参考估值（referenceGuesses），答案在 reveal 前严格隐藏
    code, ps = make_room(2, "神算2人局")
    st, d = req("POST", f"/hub-api/api/rooms/{code}/game/start", {"gameType": "wits"}, ps[0]["token"])
    assert st in (200, 201) and d["game"]["phase"] == "guess"
    # 大屏免占位查看：不带 token 的 GET /game?view=screen 正常返回且隐藏答案与他人估数
    st_sc, d_sc = req("GET", f"/hub-api/api/rooms/{code}/game?view=screen")
    assert st_sc == 200 and d_sc["game"]["lastSettlement"] is None and d_sc["game"]["myGuess"] is None

    q = d["game"]["question"]
    v1 = q["min"]
    v2 = min(q["max"], q["min"] + 10)
    assert req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "submit_guess", "value": v1}, ps[0]["token"])[0] == 200
    # 重复提交必须拦截
    assert req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "submit_guess", "value": v1}, ps[0]["token"])[0] == 400
    st2, d2 = req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "submit_guess", "value": v2}, ps[1]["token"])
    assert st2 == 200 and d2["game"]["phase"] == "discuss"
    # 2人局应有参考档位（isRef == True）
    assert any(b["isRef"] for b in d2["game"]["buckets"]), "2~3人局应自动注入参考估值档位"

    # 进入押注 -> 校验非法步长(非5倍数)、超2档、超上限全部拦截
    req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "to_bet"}, ps[0]["token"])
    b_ids = [b["id"] for b in d2["game"]["buckets"]]
    assert req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "submit_bet", "stakes": {b_ids[0]: 3}}, ps[0]["token"])[0] == 400
    if len(b_ids) >= 3:
        assert req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "submit_bet", "stakes": {b_ids[0]: 5, b_ids[1]: 5, b_ids[2]: 5}}, ps[0]["token"])[0] == 400
    assert req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "submit_bet", "stakes": {b_ids[0]: 50}}, ps[0]["token"])[0] == 400

    # 合法押注 -> 自动进入 reveal 结算
    assert req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "submit_bet", "stakes": {b_ids[0]: 5}}, ps[0]["token"])[0] == 200
    st_rev, d_rev = req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "submit_bet", "stakes": {b_ids[-1]: 5}}, ps[1]["token"])
    assert st_rev == 200 and d_rev["game"]["phase"] == "reveal" and d_rev["game"]["lastSettlement"] is not None

    # 本题存疑作废 -> 余额严格回滚至初始 20 并换新题
    st_void, d_void = req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "void_round"}, ps[0]["token"])
    assert st_void == 200 and d_void["game"]["phase"] == "guess"
    assert all(bal == 100 for bal in d_void["game"]["balances"].values()), f"作废回滚后余额应全为100，实际 {d_void['game']['balances']}"


# ==================== 16. v2.4.0 皇冠大盗（Crown）共犯上限、独醒查验、平票复投、大屏隐私隔离 ====================
def test_crown_engine_and_boundaries():
    # 人数不足 4 人必须拦截
    code3, ps3 = make_room(3, "皇冠3人拦截")
    assert req("POST", f"/hub-api/api/rooms/{code3}/game/start", {"gameType": "crown"}, ps3[0]["token"])[0] == 400

    # 6 人标准局
    code, ps = make_room(6, "皇冠6人局")
    st, d = req("POST", f"/hub-api/api/rooms/{code}/game/start", {"gameType": "crown"}, ps[0]["token"])
    assert st in (200, 201) and d["game"]["phase"] == "night"

    # 大屏免占位查看：myPrivate 必须为 None，revealAll 必须为 None
    st_sc, d_sc = req("GET", f"/hub-api/api/rooms/{code}/game?view=screen")
    assert st_sc == 200 and d_sc["game"]["myPrivate"] is None and d_sc["game"]["revealAll"] is None

    # 检查每人私密信息包：至少有 1 位玩家，独醒守卫只能查验 1 次且不能查自己
    inspected_once = False
    for p in ps:
        gv = req("GET", f"/hub-api/api/rooms/{code}/game", token=p["token"])[1]["game"]
        priv = gv["myPrivate"]
        assert priv is not None and 1 <= priv["die"] <= 6
        if priv["canInspect"] and not inspected_once:
            # 查自己必须拦截
            assert req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "inspect", "targetId": p["id"]}, p["token"])[0] == 400
            other = next(x["id"] for x in ps if x["id"] != p["id"])
            st_i, d_i = req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "inspect", "targetId": other}, p["token"])
            assert st_i == 200 and d_i["game"]["myPrivate"]["inspection"]["targetId"] == other
            # 第二次查验必须拦截
            assert req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "inspect", "targetId": other}, p["token"])[0] == 400
            inspected_once = True

    # 全员 ready -> 自动进 discuss -> to_vote -> 故意制造平票 -> 进入 revote -> 再平票 -> 大盗胜 & 1~6点时间轴完整
    for p in ps:
        req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "ready_night"}, p["token"])
    g_disc = req("GET", f"/hub-api/api/rooms/{code}/game", token=ps[0]["token"])[1]["game"]
    assert g_disc["phase"] == "discuss"
    req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "to_vote"}, ps[0]["token"])

    # 3票投 p1，3票投 p2 -> 触发平票复投 revote
    for idx, p in enumerate(ps):
        tid = ps[1]["id"] if idx in (0, 2, 4) else ps[0]["id"]
        req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "vote", "targetId": tid}, p["token"])
    g_rev = req("GET", f"/hub-api/api/rooms/{code}/game", token=ps[0]["token"])[1]["game"]
    assert g_rev["phase"] == "revote" and len(g_rev["revoteCandidates"]) == 2

    # 复投再次 3:3 平票 -> 自动结束且大盗方获胜 + 返回 6 小时真相时间轴
    for idx, p in enumerate(ps):
        tid = ps[1]["id"] if idx in (0, 2, 4) else ps[0]["id"]
        req("POST", f"/hub-api/api/rooms/{code}/game/action", {"action": "vote", "targetId": tid}, p["token"])
    g_end = req("GET", f"/hub-api/api/rooms/{code}/game", token=ps[0]["token"])[1]["game"]
    assert g_end["phase"] == "ended" and g_end["winner"] == "thief"
    assert len(g_end["revealAll"]["timeline"]) == 6
    assert len(g_end["revealAll"]["accomplices"]) <= 1, "6人局共犯上限为1"


if __name__ == "__main__":
    run_case("1. 房间踢人 / 机器人增减 / 人数不足拦截", test_room_kick_bots_and_min_players)
    run_case("2. 狼人杀特殊玩法：奶穿 / 连守拦截 / 平票 / 毒杀猎人不开枪", test_werewolf_special_rules)
    run_case("3. 狼人杀特殊玩法：猎人被刀开枪带狼 / 女巫第2晚禁自救", test_werewolf_hunter_shot_and_witch_self_save_limit)
    run_case("4. 极速一夜狼人（ONUW）：防作弊 / 换牌 / 投票结算", test_onuw_full_and_swaps)
    run_case("5. 阿瓦隆特殊玩法：好人作弊锁死 / 5次否决红方胜 / 视野校验", test_avalon_anticheat_and_5_rejects)
    run_case("6. 德州扑克：10种牌型全覆盖 / All-In摊牌 / 弃牌胜 / 庄家轮转", test_holdem_evaluator_and_special_plays)
    run_case("7. 谁是卧底(白板) / 害你在心口难开 / 只言片语(消重) / 假面艺术家(10笔画)", test_other_4_native_multiplayer)
    run_case("8. 全局筹码权限拦截 / 零和清算 / 撤销 + 5款原生热场游戏", test_ledger_permissions_and_static_games)
    run_case("9. 极速一夜狼人：1真人+5机器人单人完整演练", test_onuw_solo_with_bots)
    run_case("10. 阿瓦隆7人局：第4轮双败保护 + 刺客刺杀梅林逆转", test_avalon_7p_double_fail_and_assassin)
    run_case("11. 越权与错回合拦截（德州/假面艺术家/狼人杀）", test_illegal_action_interceptions)
    run_case("12. Node 后端协议对齐 & 前端入口与封面资源完整性校验", test_node_and_frontend_parity)
    run_case("13. 5人重复入房防重校验（1设备=1席位 + 自动跳当前游戏 + 会话键统一）", test_five_players_no_duplicate_slots)
    run_case("14. v2.3.0 头像防重 / 踢人重排连续号 / selectedGame / 卧底自爆与10秒结算锁", test_v230_avatars_seats_and_undercover_upgrades)
    run_case("15. v2.4.0 神算大富翁（Wits）2~3人参考档 / 押注边界 / 存疑回滚 / 静态资源", test_wits_engine_and_boundaries)
    run_case("16. v2.4.0 皇冠大盗（Crown）共犯上限 / 独醒查验 / 平票复投 / 大屏免占位隐私隔离", test_crown_engine_and_boundaries)

    passed = sum(1 for _, s, _ in RESULTS if s == "PASS")
    failed = sum(1 for _, s, _ in RESULTS if s == "FAIL")
    print(f"\n========== TEST SUMMARY: {passed}/{len(RESULTS)} PASSED, {failed} FAILED ==========")
    sys.exit(1 if failed else 0)
