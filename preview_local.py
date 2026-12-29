"""本地完整预览服务（无需 Docker/Node，纯 Python 即可体验大厅、全部纯静态游戏与全局房间/筹码账本）。"""
import http.server
import json
import pathlib
import random
import secrets
import socketserver
import time
import urllib.parse

PORT = 8091
BASE = pathlib.Path(__file__).resolve().parent

DEFAULT_AVATARS = ["🦊", "🐼", "🐯", "🐸", "🦁", "🐰", "🐙", "🦄", "🐲", "🐧", "🐨", "🐻", "🦉", "🐱", "🐶", "🦖"]
DEFAULT_NICKNAMES = [
    "跨年锦鲤", "发财手", "自摸王", "绝地翻盘", "牌桌战神",
    "好运连连", "推理大师", "气氛担当", "满贯选手", "幸运星",
]
AVATAR_COLORS = ["#f6c466", "#ff6b6b", "#38e8ff", "#a78bfa", "#4ade80", "#fb923c", "#f472b6", "#60a5fa"]

STORE = {"rooms": {}}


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


class PartyHubHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass  # 保持控制台干净

    def _send_json(self, status: int, obj: dict):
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
            code = clean[len("/hub-api/api/rooms/"):].strip("/")
            room = STORE["rooms"].get(code)
            if not room:
                return self._send_json(404, {"error": "房间不存在"})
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
                existing = _find_by_token(room, body.get("token"))
                if existing:
                    return self._send_json(200, {"room": _serialize_room(room), "me": {**existing, "isHost": existing["id"] == room["hostPlayerId"]}})
                prof = _pick_profile(len(room["players"]))
                pid = _rid("p")
                token = secrets.token_hex(16)
                player = {
                    "id": pid,
                    "name": str(body.get("playerName") or "").strip()[:16] or prof["name"],
                    "avatar": str(body.get("avatar") or "").strip()[:4] or prof["avatar"],
                    "color": prof["color"],
                    "token": token,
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
                prof = _pick_profile(len(room["players"]))
                pid = _rid("vp")
                room["players"][pid] = {
                    "id": pid,
                    "name": str(body.get("name") or "").strip()[:16] or prof["name"],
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
                if body.get("name"):
                    actor["name"] = str(body["name"]).strip()[:16]
                if body.get("avatar"):
                    actor["avatar"] = str(body["avatar"]).strip()[:4]
                return self._send_json(200, {"room": _serialize_room(room), "me": {**actor, "isHost": actor["id"] == room["hostPlayerId"]}})

            if action == "settings":
                if actor["id"] != room["hostPlayerId"]:
                    return self._send_json(403, {"error": "只有房主可以修改设置"})
                if "hostOnlyRecord" in body:
                    room["hostOnlyRecord"] = bool(body["hostOnlyRecord"])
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
