"""本地完整预览服务（无需 Docker/Node，纯 Python 即可体验大厅、全部纯静态游戏与全局房间/筹码账本）。"""
import http.server
import json
import pathlib
import random
import secrets
import socketserver
import time
import urllib.parse
import preview_games_engine as pge

PORT = 8091
BASE = pathlib.Path(__file__).resolve().parent

DEFAULT_AVATARS = ["🦊", "🐼", "🐯", "🐸", "🦁", "🐰", "🐙", "🦄", "🐲", "🐧", "🐨", "🐻", "🦉", "🐱", "🐶", "🦖"]
DEFAULT_NICKNAMES = [
    "跨年锦鲤", "发财手", "自摸王", "绝地翻盘", "牌桌战神",
    "好运连连", "推理大师", "气氛担当", "满贯选手", "幸运星",
]
AVATAR_COLORS = ["#f6c466", "#ff6b6b", "#38e8ff", "#a78bfa", "#4ade80", "#fb923c", "#f472b6", "#60a5fa"]

STORE_FILE = BASE / "data" / "preview_store.json"
STORE = {"rooms": {}}


def _load_store():
    if STORE_FILE.exists():
        try:
            d = json.loads(STORE_FILE.read_text(encoding="utf-8"))
            if isinstance(d, dict) and isinstance(d.get("rooms"), dict):
                STORE["rooms"] = d["rooms"]
        except Exception:
            pass


def _save_store():
    try:
        STORE_FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp = STORE_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(STORE, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(STORE_FILE)
    except Exception:
        pass


_load_store()


def _rid(prefix: str) -> str:
    return f"{prefix}_{secrets.token_hex(6)}"


def _gen_code() -> str:
    for _ in range(100):
        c = str(random.randint(1000, 9999))
        if c not in STORE["rooms"]:
            return c
    return str(random.randint(100000, 999999))


def _pick_profile(idx: int):
    return {
        "name": DEFAULT_NICKNAMES[idx % len(DEFAULT_NICKNAMES)] + (str(idx + 1) if idx >= len(DEFAULT_NICKNAMES) else ""),
        "avatar": DEFAULT_AVATARS[idx % len(DEFAULT_AVATARS)],
        "color": AVATAR_COLORS[idx % len(AVATAR_COLORS)],
    }


def _compute_settlements(players):
    debtors, creditors = [], []
    total_net = 0.0
    for p in players:
        net = round(p["net"], 2)
        total_net += net
        if net < -0.001:
            debtors.append({"id": p["id"], "name": p["name"], "avatar": p["avatar"], "amount": -net})
        elif net > 0.001:
            creditors.append({"id": p["id"], "name": p["name"], "avatar": p["avatar"], "amount": net})
    debtors.sort(key=lambda x: -x["amount"])
    creditors.sort(key=lambda x: -x["amount"])
    transfers = []
    i = j = 0
    while i < len(debtors) and j < len(creditors):
        d, c = debtors[i], creditors[j]
        pay = round(min(d["amount"], c["amount"]), 2)
        if pay > 0.001:
            transfers.append({
                "fromId": d["id"], "fromName": d["name"], "fromAvatar": d["avatar"],
                "toId": c["id"], "toName": c["name"], "toAvatar": c["avatar"], "amount": pay,
            })
        d["amount"] = round(d["amount"] - pay, 2)
        c["amount"] = round(c["amount"] - pay, 2)
        if d["amount"] <= 0.001:
            i += 1
        if c["amount"] <= 0.001:
            j += 1
    return {"isZeroSum": abs(total_net) < 0.01, "totalNet": round(total_net, 2), "transfers": transfers}


def _default_stage():
    return {
        "preset": "werewolf",
        "stepIndex": 0,
        "customTitle": "",
        "customHint": "",
        "timer": {"durationSec": 60, "remainingSec": 60, "running": False, "endsAt": None},
        "poll": None,
    }


def _serialize_poll(room):
    poll = (room.get("stage") or {}).get("poll")
    if not poll:
        return None
    votes = poll.get("votes") or {}
    voted_ids = list(votes.keys())
    real_players = sum(1 for p in room["players"].values() if not p.get("isVirtual"))
    counts = {o["id"]: 0 for o in poll["options"]}
    voters = {o["id"]: [] for o in poll["options"]}
    for pid, oid in votes.items():
        if oid in counts:
            counts[oid] += 1
            if not poll.get("anonymous") and pid in room["players"]:
                voters[oid].append(room["players"][pid]["name"])
    return {
        "id": poll["id"],
        "title": poll["title"],
        "active": bool(poll.get("active")),
        "revealed": bool(poll.get("revealed")),
        "anonymous": bool(poll.get("anonymous")),
        "votedIds": voted_ids,
        "votedCount": len(voted_ids),
        "totalVoters": max(real_players, len(voted_ids)),
        "options": [
            {
                "id": o["id"],
                "label": o["label"],
                "votes": counts[o["id"]] if poll.get("revealed") else None,
                "voters": voters[o["id"]] if (poll.get("revealed") and not poll.get("anonymous")) else [],
            }
            for o in poll["options"]
        ],
    }


def _next_seat(room):
    used = {p.get("seat") for p in room["players"].values() if not p.get("isVirtual") and p.get("seat")}
    s = 1
    while s in used:
        s += 1
    return s


def _serialize_room(room):
    if "stage" not in room:
        room["stage"] = _default_stage()
    init = float(room["initialChips"])
    balances = {pid: init for pid in room["players"]}
    for tx in room["transactions"]:
        if tx.get("undone"):
            continue
        amt = float(tx["amount"])
        if tx["type"] == "transfer":
            if tx["fromId"] in balances:
                balances[tx["fromId"]] -= amt
            if tx["toId"] in balances:
                balances[tx["toId"]] += amt
        elif tx["type"] == "adjust":
            if tx["toId"] in balances:
                balances[tx["toId"]] += amt

    players = []
    for p in room["players"].values():
        chips = round(balances.get(p["id"], init), 2)
        net = round(chips - init, 2)
        if chips.is_integer():
            chips = int(chips)
        if net.is_integer():
            net = int(net)
        players.append({
            "id": p["id"], "name": p["name"], "avatar": p["avatar"], "color": p["color"],
            "isHost": p["id"] == room["hostPlayerId"], "isVirtual": bool(p.get("isVirtual")),
            "seat": p.get("seat"),
            "joinedAt": p["joinedAt"], "chips": chips, "net": net,
        })
    players.sort(key=lambda x: (-x["chips"], x["joinedAt"]))
    return {
        "code": room["code"],
        "name": room["name"],
        "initialChips": int(init) if init.is_integer() else init,
        "hostOnlyRecord": bool(room["hostOnlyRecord"]),
        "hostPlayerId": room["hostPlayerId"],
        "activeGameType": room["activeGame"]["type"] if room.get("activeGame") else None,
        "selectedGame": room.get("selectedGame"),
        "createdAt": room["createdAt"],
        "players": players,
        "transactions": list(reversed(room["transactions"][-150:])),
        "totalTransactions": len(room["transactions"]),
        "settlements": _compute_settlements(players),
        "stage": {
            "preset": room["stage"].get("preset", "werewolf"),
            "stepIndex": int(room["stage"].get("stepIndex") or 0),
            "customTitle": room["stage"].get("customTitle", ""),
            "customHint": room["stage"].get("customHint", ""),
            "timer": room["stage"].get("timer") or _default_stage()["timer"],
            "poll": _serialize_poll(room),
        },
    }


def _find_by_token(room, token):
    if not token:
        return None
    for p in room["players"].values():
        if p.get("token") == token:
            return p
    return None


def _find_by_device(room, device_id):
    clean = str(device_id or "").strip()
    if not clean:
        return None
    for p in room["players"].values():
        if not p.get("isVirtual") and p.get("deviceId") == clean:
            return p
    return None


def _is_name_taken(room, name, exclude_id=None):
    target = str(name or "").strip().lower()
    if not target:
        return False
    for p in room["players"].values():
        if p["id"] != exclude_id and str(p.get("name") or "").strip().lower() == target:
            return True
    return False


def _is_avatar_taken(room, avatar, exclude_id=None):
    target = str(avatar or "").strip()
    if not target:
        return False
    for p in room["players"].values():
        if p["id"] != exclude_id and str(p.get("avatar") or "").strip() == target:
            return True
    return False


def _compact_seats(room):
    if room.get("activeGame"):
        return
    real = [p for p in room["players"].values() if not p.get("isVirtual")]
    real.sort(key=lambda p: (p.get("seat") or 999, p.get("joinedAt", 0)))
    for idx, p in enumerate(real, start=1):
        p["seat"] = idx


def _pick_unique_profile(room):
    used_names = {str(p.get("name") or "").strip().lower() for p in room["players"].values()}
    used_avas = {str(p.get("avatar") or "").strip() for p in room["players"].values()}
    free_ava = next((a for a in DEFAULT_AVATARS if a not in used_avas), DEFAULT_AVATARS[len(room["players"]) % len(DEFAULT_AVATARS)])
    for i in range(len(DEFAULT_NICKNAMES)):
        prof = _pick_profile(i)
        if prof["name"].lower() not in used_names:
            return {**prof, "avatar": free_ava if prof["avatar"] in used_avas else prof["avatar"]}
    base = _pick_profile(len(room["players"]))
    suffix = 2
    while f'{base["name"]}{suffix}'.lower() in used_names:
        suffix += 1
    return {**base, "name": f'{base["name"]}{suffix}', "avatar": free_ava}


def _bot_step(room):
    """在本地预览模式下，自动替房间内所有机器人完成当前阶段的合法随机决策。"""
    g = room.get("activeGame")
    if not g:
        return
    bots = [p for p in room["players"].values() if p.get("isBot")]
    if not bots:
        return

    # 最多连推 8 步，防止机器人互相推进时死循环
    for _ in range(8):
        g = room.get("activeGame")
        if not g or g.get("phase") == "ended":
            break
        progressed = False
        gt = g["type"]

        if gt == "werewolf":
            ph = g["phase"]
            if ph == "deal":
                for b in bots:
                    if b["id"] not in g["readyIds"]:
                        pge.handle_action(room, b, {"action": "ready"})
                        progressed = True
            elif ph == "night_wolf":
                alive_wolves = [pid for pid in g["aliveIds"] if g["roles"].get(pid) == "wolf"]
                human_wolves = [pid for pid in alive_wolves if not room["players"][pid].get("isBot")]
                if alive_wolves and not human_wolves:
                    bot = room["players"][alive_wolves[0]]
                    targets = [pid for pid in g["aliveIds"] if g["roles"].get(pid) != "wolf"] or g["aliveIds"]
                    pge.handle_action(room, bot, {"action": "wolf_kill", "targetId": random.choice(targets), "confirm": True})
                    progressed = True
            elif ph == "night_guard":
                guards = [pid for pid in g["aliveIds"] if g["roles"].get(pid) == "guard"]
                if guards and room["players"][guards[0]].get("isBot"):
                    bot = room["players"][guards[0]]
                    cands = [pid for pid in g["aliveIds"] if pid != g["lastGuardTarget"]]
                    pge.handle_action(room, bot, {"action": "guard_protect", "targetId": random.choice(cands) if cands else None})
                    progressed = True
            elif ph == "night_seer":
                seers = [pid for pid in g["aliveIds"] if g["roles"].get(pid) == "seer"]
                if seers and room["players"][seers[0]].get("isBot"):
                    bot = room["players"][seers[0]]
                    cands = [pid for pid in g["aliveIds"] if pid != bot["id"]]
                    if cands:
                        pge.handle_action(room, bot, {"action": "seer_check", "targetId": random.choice(cands)})
                    pge.handle_action(room, bot, {"action": "seer_done"})
                    progressed = True
            elif ph == "night_witch":
                witches = [pid for pid in g["aliveIds"] if g["roles"].get(pid) == "witch"]
                if witches and room["players"][witches[0]].get("isBot"):
                    bot = room["players"][witches[0]]
                    mode = "heal" if (not g["witchHealUsed"] and g["nightActions"]["wolfTarget"] and random.random() < 0.5) else "skip"
                    if mode == "heal" and g["nightActions"]["wolfTarget"] == bot["id"] and g["day"] > 1:
                        mode = "skip"
                    pge.handle_action(room, bot, {"action": "witch_act", "mode": mode})
                    progressed = True
            elif ph == "day_vote":
                for b in bots:
                    if b["id"] in g["aliveIds"] and b["id"] not in g["dayVotes"]:
                        cands = [pid for pid in g["aliveIds"] if pid != b["id"]]
                        if cands:
                            pge.handle_action(room, b, {"action": "vote", "targetId": random.choice(cands)})
                            progressed = True
            elif ph == "hunter_shoot":
                hid = g.get("pendingHunterId")
                if hid and room["players"].get(hid, {}).get("isBot"):
                    bot = room["players"][hid]
                    cands = [pid for pid in g["aliveIds"] if pid != hid]
                    pge.handle_action(room, bot, {"action": "hunter_shoot", "targetId": random.choice(cands) if cands else "skip"})
                    progressed = True

        elif gt == "undercover":
            ph = g["phase"]
            if ph == "deal":
                for b in bots:
                    if b["id"] not in g["readyIds"]:
                        pge.handle_action(room, b, {"action": "ready"})
                        progressed = True
            elif ph == "vote":
                for b in bots:
                    if b["id"] in g["aliveIds"] and b["id"] not in g["votes"]:
                        cands = [pid for pid in g["aliveIds"] if pid != b["id"]]
                        if cands:
                            pge.handle_action(room, b, {"action": "vote", "targetId": random.choice(cands)})
                            progressed = True

        elif gt == "avalon":
            ph = g["phase"]
            if ph == "deal":
                for b in bots:
                    if b["id"] not in g["readyIds"]:
                        pge.handle_action(room, b, {"action": "ready"})
                        progressed = True
            elif ph == "propose":
                lid = g["playerOrder"][g["leaderIdx"]]
                if room["players"].get(lid, {}).get("isBot"):
                    bot = room["players"][lid]
                    need = g["questSizes"][g["questIdx"]]
                    team = random.sample(g["playerOrder"], min(need, len(g["playerOrder"])))
                    pge.handle_action(room, bot, {"action": "propose", "teamIds": team})
                    progressed = True
            elif ph == "vote_team":
                for b in bots:
                    if b["id"] in g["playerOrder"] and b["id"] not in g["teamVotes"]:
                        # 80% 同意，方便单人快速跑通 happy path
                        choice = "approve" if random.random() < 0.8 else "reject"
                        pge.handle_action(room, b, {"action": "vote_team", "choice": choice})
                        progressed = True
            elif ph == "quest":
                for b in bots:
                    if b["id"] in g["proposedTeam"] and b["id"] not in g["questCards"]:
                        is_evil = g["roles"].get(b["id"]) in pge.AVALON_EVIL
                        card = "fail" if (is_evil and random.random() < 0.45) else "success"
                        pge.handle_action(room, b, {"action": "quest_card", "card": card})
                        progressed = True
            elif ph == "assassinate":
                ass = next((pid for pid, r in g["roles"].items() if r == "assassin"), None)
                if ass and room["players"].get(ass, {}).get("isBot"):
                    bot = room["players"][ass]
                    cands = [pid for pid in g["playerOrder"] if g["roles"].get(pid) not in pge.AVALON_EVIL] or g["playerOrder"]
                    pge.handle_action(room, bot, {"action": "assassinate", "targetId": random.choice(cands)})
                    progressed = True

        elif gt == "onuw":
            ph = g["phase"]
            if ph == "night":
                for b in bots:
                    if b["id"] not in g["actedIds"]:
                        others = [pid for pid in g["order"] if pid != b["id"]]
                        r = g["initialRoles"][b["id"]]
                        if r == "robber" and others:
                            pge.handle_action(room, b, {"action": "night_act", "targetId": random.choice(others)})
                        elif r == "troublemaker" and len(others) >= 2:
                            t1, t2 = random.sample(others, 2)
                            pge.handle_action(room, b, {"action": "night_act", "target1": t1, "target2": t2})
                        elif r == "seer":
                            pge.handle_action(room, b, {"action": "night_act", "mode": "center", "c1": 0, "c2": 1})
                        else:
                            pge.handle_action(room, b, {"action": "night_act", "centerIdx": 0})
                        progressed = True
            elif ph == "vote":
                for b in bots:
                    if b["id"] not in g["votes"]:
                        others = [pid for pid in g["order"] if pid != b["id"]]
                        if others:
                            pge.handle_action(room, b, {"action": "vote", "targetId": random.choice(others)})
                            progressed = True

        elif gt == "holdem":
            if g["phase"] != "showdown":
                cid = g["order"][g["turnIdx"]]
                if room["players"].get(cid, {}).get("isBot"):
                    bot = room["players"][cid]
                    r = random.random()
                    act = "call" if r < 0.72 else ("raise" if r < 0.88 else "fold")
                    pge.handle_action(room, bot, {"action": act})
                    progressed = True

        if not progressed:
            break


class PartyHubHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass  # 保持控制台干净

    def _send_json(self, status: int, obj: dict):
        if self.command in ("POST", "PATCH"):
            _save_store()
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw) if raw else {}

    def _token(self, body: dict):
        return self.headers.get("X-Player-Token") or body.get("token")

    def do_GET(self):
        clean = urllib.parse.urlsplit(self.path).path
        if clean == "/hub-api/socket.io/socket.io.js":
            # 本地预览无实时 WS，提供无报错空壳
            js = b"/* local preview stub */\n"
            self.send_response(200)
            self.send_header("Content-Type", "application/javascript; charset=utf-8")
            self.send_header("Content-Length", str(len(js)))
            self.end_headers()
            self.wfile.write(js)
            return
        if clean == "/hub-api/health":
            return self._send_json(200, {"ok": True, "mode": "local-preview"})
        if clean.startswith("/hub-api/api/rooms/"):
            rest = clean[len("/hub-api/api/rooms/"):].strip("/")
            parts = rest.split("/")
            code = parts[0]
            room = STORE["rooms"].get(code)
            if not room:
                return self._send_json(404, {"error": "房间不存在"})
            if len(parts) == 2 and parts[1] == "game":
                qs = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
                is_screen = (qs.get("view") or [""])[0] == "screen"
                tok = self.headers.get("X-Player-Token") or (qs.get("token") or [None])[0]
                actor = _find_by_token(room, tok)
                return self._send_json(200, {
                    "game": pge.serialize_game(room, actor["id"] if actor else None, is_screen),
                    "room": _serialize_room(room),
                })
            return self._send_json(200, {"room": _serialize_room(room)})
        if clean == "/ledger":
            self.send_response(301)
            self.send_header("Location", "/ledger/")
            self.end_headers()
            return
        if clean == "/play":
            self.send_response(301)
            self.send_header("Location", "/play/")
            self.end_headers()
            return
        super().do_GET()

    def do_POST(self):
        clean = urllib.parse.urlsplit(self.path).path
        body = self._read_json()

        if clean == "/hub-api/api/rooms":
            code = _gen_code()
            prof = _pick_profile(0)
            host_id = _rid("p")
            token = secrets.token_hex(16)
            init_chips = float(body.get("initialChips") or 0)
            host = {
                "id": host_id,
                "name": str(body.get("playerName") or "").strip()[:16] or prof["name"],
                "avatar": str(body.get("avatar") or "").strip()[:4] or prof["avatar"],
                "color": prof["color"],
                "token": token,
                "deviceId": str(body.get("deviceId") or "").strip()[:64] or None,
                "isVirtual": False,
                "seat": 1,
                "joinedAt": int(time.time() * 1000),
            }
            room = {
                "code": code,
                "name": str(body.get("roomName") or "").strip()[:24] or f"跨年派对局 #{code}",
                "initialChips": init_chips,
                "hostOnlyRecord": bool(body.get("hostOnlyRecord")),
                "hostPlayerId": host_id,
                "createdAt": int(time.time() * 1000),
                "players": {host_id: host},
                "transactions": [],
                "stage": _default_stage(),
            }
            STORE["rooms"][code] = room
            return self._send_json(201, {"room": _serialize_room(room), "me": {**host, "isHost": True}})

        parts = [p for p in clean.split("/") if p]
        # ['hub-api', 'api', 'rooms', code, action, ...]
        if len(parts) >= 5 and parts[:3] == ["hub-api", "api", "rooms"]:
            code, action = parts[3], parts[4]
            room = STORE["rooms"].get(code)
            if not room:
                return self._send_json(404, {"error": "房间不存在，请检查 4 位房间号"})

            if action == "join":
                clean_dev = str(body.get("deviceId") or "").strip()[:64] or None
                clean_name = str(body.get("playerName") or "").strip()[:16]
                existing = _find_by_token(room, self._token(body)) or _find_by_device(room, clean_dev)
                if existing:
                    if clean_dev and not existing.get("deviceId"):
                        existing["deviceId"] = clean_dev
                    if clean_name:
                        if _is_name_taken(room, clean_name, existing["id"]):
                            return self._send_json(400, {"error": f"昵称「{clean_name}」已被占用，请换一个"})
                        existing["name"] = clean_name
                    if body.get("avatar") and str(body.get("avatar")).strip():
                        existing["avatar"] = str(body.get("avatar")).strip()[:4]
                    return self._send_json(200, {"room": _serialize_room(room), "me": {**existing, "isHost": existing["id"] == room["hostPlayerId"]}})
                if clean_name and _is_name_taken(room, clean_name):
                    return self._send_json(400, {"error": f"昵称「{clean_name}」已被占用，请换一个"})
                prof = _pick_unique_profile(room)
                pid = _rid("p")
                token = secrets.token_hex(16)
                player = {
                    "id": pid,
                    "name": clean_name or prof["name"],
                    "avatar": str(body.get("avatar") or "").strip()[:4] or prof["avatar"],
                    "color": prof["color"],
                    "token": token,
                    "deviceId": clean_dev,
                    "isVirtual": False,
                    "seat": _next_seat(room),
                    "joinedAt": int(time.time() * 1000),
                }
                room["players"][pid] = player
                return self._send_json(201, {"room": _serialize_room(room), "me": {**player, "isHost": False}})

            actor = _find_by_token(room, self._token(body))
            if not actor:
                return self._send_json(401, {"error": "请先加入房间"})

            if action == "virtual-players":
                if room["hostOnlyRecord"] and actor["id"] != room["hostPlayerId"]:
                    return self._send_json(403, {"error": "当前仅房主可管理"})
                clean_name = str(body.get("name") or "").strip()[:16]
                if clean_name and _is_name_taken(room, clean_name):
                    return self._send_json(400, {"error": f"昵称「{clean_name}」已被占用，请换一个"})
                prof = _pick_unique_profile(room)
                pid = _rid("vp")
                room["players"][pid] = {
                    "id": pid,
                    "name": clean_name or prof["name"],
                    "avatar": prof["avatar"],
                    "color": prof["color"],
                    "token": None,
                    "isVirtual": True,
                    "joinedAt": int(time.time() * 1000),
                }
                return self._send_json(201, {"room": _serialize_room(room)})

            if action == "transactions" and len(parts) == 5:
                if room["hostOnlyRecord"] and actor["id"] != room["hostPlayerId"]:
                    return self._send_json(403, {"error": "当前已开启「仅房主可记账」"})
                tx_type = body.get("type", "transfer")
                amt = float(body.get("amount") or 0)
                if amt == 0:
                    return self._send_json(400, {"error": "金额/分值不能为 0"})
                note = str(body.get("note") or "").strip()[:40]
                now = int(time.time() * 1000)
                if tx_type == "transfer":
                    if amt < 0:
                        return self._send_json(400, {"error": "转账金额必须大于 0"})
                    to_id = body.get("toId")
                    payers = body.get("fromIds") or ([body.get("fromId")] if body.get("fromId") else [])
                    payers = [pid for pid in dict.fromkeys(payers) if pid in room["players"] and pid != to_id]
                    if not to_id or to_id not in room["players"] or not payers:
                        return self._send_json(400, {"error": "请选择有效的赢家和至少 1 位付款人"})
                    for pid in payers:
                        room["transactions"].append({
                            "id": _rid("tx"), "type": "transfer", "fromId": pid,
                            "fromName": room["players"][pid]["name"], "toId": to_id,
                            "toName": room["players"][to_id]["name"], "amount": round(amt, 2),
                            "note": note, "createdBy": actor["id"], "createdByName": actor["name"],
                            "createdAt": now, "undone": False,
                        })
                else:
                    targets = body.get("targetIds") or ([body.get("toId")] if body.get("toId") else [])
                    targets = [pid for pid in dict.fromkeys(targets) if pid in room["players"]]
                    if not targets:
                        return self._send_json(400, {"error": "请至少选择 1 位玩家"})
                    for pid in targets:
                        room["transactions"].append({
                            "id": _rid("tx"), "type": "adjust", "fromId": None, "fromName": None,
                            "toId": pid, "toName": room["players"][pid]["name"], "amount": round(amt, 2),
                            "note": note, "createdBy": actor["id"], "createdByName": actor["name"],
                            "createdAt": now, "undone": False,
                        })
                return self._send_json(201, {"room": _serialize_room(room)})

            if action == "transactions" and len(parts) == 7 and parts[6] == "undo":
                if room["hostOnlyRecord"] and actor["id"] != room["hostPlayerId"]:
                    return self._send_json(403, {"error": "当前已开启「仅房主可记账」"})
                tx_id = parts[5]
                for tx in room["transactions"]:
                    if tx["id"] == tx_id:
                        tx["undone"] = True
                        tx["undoneByName"] = actor["name"]
                        break
                return self._send_json(200, {"room": _serialize_room(room)})

            if action == "reset":
                if actor["id"] != room["hostPlayerId"]:
                    return self._send_json(403, {"error": "只有房主可以清空流水"})
                room["transactions"] = []
                return self._send_json(200, {"room": _serialize_room(room)})

            if action == "poll" and len(parts) == 5:
                st = room.setdefault("stage", _default_stage())
                p_act = body.get("action", "create")
                if p_act == "create":
                    raw_opts = body.get("options")
                    if isinstance(raw_opts, list) and len(raw_opts) >= 2:
                        opts = [{"id": f"opt_{i+1}", "label": str(o).strip()[:30]} for i, o in enumerate(raw_opts) if str(o).strip()]
                    else:
                        opts = [{"id": p["id"], "label": f'{p["avatar"]} {p["name"]}'} for p in room["players"].values()]
                    if len(opts) < 2:
                        return self._send_json(400, {"error": "至少需要 2 个投票选项（请先添加玩家或输入自定义选项）"})
                    st["poll"] = {
                        "id": _rid("poll"),
                        "title": str(body.get("title") or "").strip()[:40] or "本轮大屏投票",
                        "options": opts,
                        "votes": {},
                        "anonymous": bool(body.get("anonymous")),
                        "revealed": False,
                        "active": True,
                    }
                elif p_act == "reveal" and st.get("poll"):
                    st["poll"]["revealed"] = True
                    st["poll"]["active"] = False
                elif p_act == "clear":
                    st["poll"] = None
                return self._send_json(200, {"room": _serialize_room(room)})

            if action == "poll" and len(parts) == 6 and parts[5] == "vote":
                poll = (room.get("stage") or {}).get("poll")
                if not poll or not poll.get("active"):
                    return self._send_json(400, {"error": "当前没有进行中的投票"})
                opt_id = body.get("optionId")
                if not any(o["id"] == opt_id for o in poll["options"]):
                    return self._send_json(400, {"error": "无效选项"})
                poll["votes"][actor["id"]] = opt_id
                return self._send_json(200, {"room": _serialize_room(room)})

            if action == "game" and len(parts) == 6 and parts[5] == "start":
                try:
                    pge.start_game(room, body.get("gameType"), body.get("options") or {})
                    _bot_step(room)
                    return self._send_json(201, {"game": pge.serialize_game(room, actor["id"], False)})
                except ValueError as exc:
                    return self._send_json(400, {"error": str(exc)})

            if action == "game" and len(parts) == 6 and parts[5] == "action":
                try:
                    pge.handle_action(room, actor, body)
                    _bot_step(room)
                    return self._send_json(200, {"game": pge.serialize_game(room, actor["id"], False)})
                except ValueError as exc:
                    return self._send_json(400, {"error": str(exc)})

            if action == "bots" and len(parts) == 6 and parts[5] == "fill":
                target_count = max(2, min(10, int(body.get("count") or 6)))
                real_ps = [p for p in room["players"].values() if not p.get("isVirtual")]
                bot_names = ["机器人·老张", "机器人·小李", "机器人·可可", "机器人·大伟", "机器人·思思", "机器人·阿杰", "机器人·甜甜", "机器人·老王"]
                while len(real_ps) < target_count:
                    idx = len(real_ps)
                    prof = _pick_profile(idx)
                    pid = _rid("bot")
                    p = {
                        "id": pid,
                        "name": bot_names[(idx - 1) % len(bot_names)],
                        "avatar": prof["avatar"],
                        "color": prof["color"],
                        "token": secrets.token_hex(16),
                        "isVirtual": False,
                        "isBot": True,
                        "seat": _next_seat(room),
                        "joinedAt": int(time.time() * 1000),
                    }
                    room["players"][pid] = p
                    real_ps.append(p)
                return self._send_json(200, {"room": _serialize_room(room)})

            if action == "bots" and len(parts) == 6 and parts[5] == "clear":
                for pid in list(room["players"].keys()):
                    if room["players"][pid].get("isBot"):
                        del room["players"][pid]
                return self._send_json(200, {"room": _serialize_room(room)})

            if action == "bots" and len(parts) == 6 and parts[5] == "step":
                _bot_step(room)
                return self._send_json(200, {"game": pge.serialize_game(room, actor["id"], False)})

            if action == "fx":
                fx_type = body.get("fxType") if body.get("fxType") in ("bomb", "rose", "beam", "splat", "cheers") else "cheers"
                to_id = body.get("toId") if body.get("toId") in room["players"] else None
                fx_obj = {
                    "id": f"fx_{int(time.time() * 1000)}_{random.randint(100, 999)}",
                    "fxType": fx_type,
                    "fromId": actor["id"],
                    "fromName": actor["name"],
                    "toId": to_id,
                    "toName": room["players"][to_id]["name"] if to_id else "",
                    "at": int(time.time() * 1000),
                }
                return self._send_json(200, {"ok": True, "fx": fx_obj})

        self._send_json(404, {"error": "Not Found"})

    def do_DELETE(self):
        clean = urllib.parse.urlsplit(self.path).path
        parts = [p for p in clean.split("/") if p]
        # ['hub-api', 'api', 'rooms', code, 'players', playerId]
        if len(parts) == 6 and parts[:3] == ["hub-api", "api", "rooms"] and parts[4] == "players":
            code, pid = parts[3], parts[5]
            room = STORE["rooms"].get(code)
            if not room:
                return self._send_json(404, {"error": "房间不存在"})
            actor = _find_by_token(room, self.headers.get("X-Player-Token"))
            if not actor:
                return self._send_json(401, {"error": "请先加入房间"})
            if pid not in room["players"]:
                return self._send_json(404, {"error": "玩家不存在"})
            if pid == room["hostPlayerId"]:
                return self._send_json(400, {"error": "不能移除房主本人"})
            if actor["id"] != room["hostPlayerId"] and actor["id"] != pid:
                return self._send_json(403, {"error": "只有房主可以移除其他玩家"})
            del room["players"][pid]
            _compact_seats(room)
            _save_store()
            return self._send_json(200, {"room": _serialize_room(room)})
        self._send_json(404, {"error": "Not Found"})

    def do_PATCH(self):
        clean = urllib.parse.urlsplit(self.path).path
        body = self._read_json()
        parts = [p for p in clean.split("/") if p]
        if len(parts) == 5 and parts[:3] == ["hub-api", "api", "rooms"]:
            code, action = parts[3], parts[4]
            room = STORE["rooms"].get(code)
            if not room:
                return self._send_json(404, {"error": "房间不存在"})
            actor = _find_by_token(room, self._token(body))
            if not actor:
                return self._send_json(401, {"error": "身份已失效"})

            if action == "profile":
                if "name" in body:
                    clean_name = str(body.get("name") or "").strip()[:16]
                    if not clean_name:
                        return self._send_json(400, {"error": "昵称不能为空"})
                    if _is_name_taken(room, clean_name, actor["id"]):
                        return self._send_json(400, {"error": f"昵称「{clean_name}」已被占用，请换一个"})
                    actor["name"] = clean_name
                if body.get("avatar"):
                    clean_ava = str(body["avatar"]).strip()[:4]
                    if _is_avatar_taken(room, clean_ava, actor["id"]):
                        return self._send_json(400, {"error": f"头像 {clean_ava} 已被其他玩家选用，请换一个"})
                    actor["avatar"] = clean_ava
                return self._send_json(200, {"room": _serialize_room(room), "me": {**actor, "isHost": actor["id"] == room["hostPlayerId"]}})

            if action == "settings":
                if actor["id"] != room["hostPlayerId"]:
                    return self._send_json(403, {"error": "只有房主可以修改设置"})
                if "hostOnlyRecord" in body:
                    room["hostOnlyRecord"] = bool(body["hostOnlyRecord"])
                if "selectedGame" in body:
                    room["selectedGame"] = str(body["selectedGame"] or "").strip()[:24] or None
                return self._send_json(200, {"room": _serialize_room(room)})

            if action == "seat":
                real_ps = [p for p in room["players"].values() if not p.get("isVirtual")]
                if body.get("shuffle"):
                    nums = list(range(1, len(real_ps) + 1))
                    random.shuffle(nums)
                    for i, p in enumerate(real_ps):
                        p["seat"] = nums[i]
                else:
                    target = max(1, min(20, int(body.get("seat") or 1)))
                    occ = next((p for p in real_ps if p.get("seat") == target and p["id"] != actor["id"]), None)
                    if occ:
                        occ["seat"] = actor.get("seat") or _next_seat(room)
                    actor["seat"] = target
                return self._send_json(200, {"room": _serialize_room(room)})

            if action == "stage":
                st = room.setdefault("stage", _default_stage())
                if "preset" in body:
                    st["preset"] = str(body["preset"])[:24]
                if "stepIndex" in body:
                    st["stepIndex"] = max(0, int(body["stepIndex"] or 0))
                if "customTitle" in body:
                    st["customTitle"] = str(body["customTitle"] or "").strip()[:40]
                if "customHint" in body:
                    st["customHint"] = str(body["customHint"] or "").strip()[:120]
                t_act = body.get("timerAction")
                if t_act:
                    t = st.get("timer") or _default_stage()["timer"]
                    now = int(time.time() * 1000)
                    if t_act == "set":
                        sec = max(5, min(3600, int(body.get("durationSec") or 60)))
                        st["timer"] = {"durationSec": sec, "remainingSec": sec, "running": False, "endsAt": None}
                    elif t_act == "start":
                        rem = max(0, int((t["endsAt"] - now + 999) // 1000)) if (t.get("running") and t.get("endsAt")) else int(t.get("remainingSec") or t.get("durationSec") or 60)
                        sec = rem if rem > 0 else int(t.get("durationSec") or 60)
                        st["timer"] = {"durationSec": int(t.get("durationSec") or sec), "remainingSec": sec, "running": True, "endsAt": now + sec * 1000}
                    elif t_act == "pause":
                        rem = max(0, int((t["endsAt"] - now + 999) // 1000)) if (t.get("running") and t.get("endsAt")) else int(t.get("remainingSec") or 0)
                        st["timer"] = {**t, "remainingSec": rem, "running": False, "endsAt": None}
                    elif t_act == "reset":
                        sec = int(t.get("durationSec") or 60)
                        st["timer"] = {"durationSec": sec, "remainingSec": sec, "running": False, "endsAt": None}
                return self._send_json(200, {"room": _serialize_room(room)})

        self._send_json(404, {"error": "Not Found"})

    def translate_path(self, path: str) -> str:
        clean = urllib.parse.urlsplit(path).path
        if clean in ("/ledger", "/ledger/"):
            target = BASE / "hub" / "ledger.html"
        elif clean in ("/play", "/play/"):
            target = BASE / "hub" / "play.html"
        elif clean.startswith("/games/"):
            rel = clean[len("/games/"):].lstrip("/")
            target = BASE / "static-games" / rel
        else:
            rel = clean.lstrip("/")
            target = BASE / "hub" / rel
        if target.is_dir():
            target = target / "index.html"
        return str(target)


if __name__ == "__main__":
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    with socketserver.ThreadingTCPServer(("127.0.0.1", PORT), PartyHubHandler) as httpd:
        print(f"Party Hub 本地完整预览已启动: http://127.0.0.1:{PORT}/")
        print(f"独立筹码记账台: http://127.0.0.1:{PORT}/ledger/")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
