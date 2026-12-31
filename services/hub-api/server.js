const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const path = require("path");
const cors = require("cors");
const express = require("express");
const { Server } = require("socket.io");
const gamesEngine = require("./games-engine");

const PORT = Number(process.env.PORT || 3020);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const STORE_FILE = path.join(DATA_DIR, "store.json");

const DEFAULT_AVATARS = [
  "🦊", "🐼", "🐯", "🐸", "🦁", "🐰", "🐙", "🦄",
  "🐲", "🐧", "🐨", "🐻", "🦉", "🐱", "🐶", "🦖",
];
const DEFAULT_NICKNAMES = [
  "跨年锦鲤", "发财手", "自摸王", "绝地翻盘", "牌桌战神",
  "好运连连", "推理大师", "气氛担当", "满贯选手", "幸运星",
  "神算子", "快乐赢家", "欧气满满", "大赢家",
];
const AVATAR_COLORS = [
  "#f6c466", "#ff6b6b", "#38e8ff", "#a78bfa",
  "#4ade80", "#fb923c", "#f472b6", "#60a5fa",
];

// ---------- 持久化存储（原子写盘 JSON，零原生依赖） ----------
let store = { rooms: {} };

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadStore() {
  ensureDataDir();
  if (!fs.existsSync(STORE_FILE)) return;
  try {
    const raw = fs.readFileSync(STORE_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.rooms === "object") {
      store = parsed;
    }
  } catch (err) {
    console.error("Failed to load store.json, starting fresh:", err.message);
  }
}

function saveStore() {
  ensureDataDir();
  const tmp = STORE_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), "utf-8");
  fs.renameSync(tmp, STORE_FILE);
}

loadStore();

// ---------- 业务辅助函数 ----------
function randomId(prefix = "id") {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}

function randomToken() {
  return crypto.randomBytes(16).toString("hex");
}

function generateRoomCode() {
  for (let i = 0; i < 100; i++) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    if (!store.rooms[code]) return code;
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

function pickDefaultProfile(existingCount = 0) {
  const avatar = DEFAULT_AVATARS[existingCount % DEFAULT_AVATARS.length];
  const color = AVATAR_COLORS[existingCount % AVATAR_COLORS.length];
  const baseName = DEFAULT_NICKNAMES[existingCount % DEFAULT_NICKNAMES.length];
  const suffix = existingCount >= DEFAULT_NICKNAMES.length ? `${existingCount + 1}` : "";
  return { name: `${baseName}${suffix}`, avatar, color };
}

function computeBalances(room) {
  const initial = Number(room.initialChips) || 0;
  const balances = {};
  for (const pid of Object.keys(room.players)) {
    balances[pid] = initial;
  }

  for (const tx of room.transactions) {
    if (tx.undone) continue;
    const amt = Number(tx.amount) || 0;
    if (tx.type === "transfer") {
      if (tx.fromId && balances[tx.fromId] !== undefined) balances[tx.fromId] -= amt;
      if (tx.toId && balances[tx.toId] !== undefined) balances[tx.toId] += amt;
    } else if (tx.type === "adjust") {
      if (tx.toId && balances[tx.toId] !== undefined) balances[tx.toId] += amt;
    }
  }

  return balances;
}

function computeSettlements(playersWithStats) {
  // 最小转账次数贪心算法（按净盈亏 net 结算）
  const debtors = [];
  const creditors = [];
  let totalNet = 0;

  for (const p of playersWithStats) {
    const net = Math.round(p.net * 100) / 100;
    totalNet += net;
    if (net < -0.001) debtors.push({ id: p.id, name: p.name, avatar: p.avatar, amount: -net });
    else if (net > 0.001) creditors.push({ id: p.id, name: p.name, avatar: p.avatar, amount: net });
  }

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const transfers = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const pay = Math.round(Math.min(d.amount, c.amount) * 100) / 100;
    if (pay > 0.001) {
      transfers.push({
        fromId: d.id,
        fromName: d.name,
        fromAvatar: d.avatar,
        toId: c.id,
        toName: c.name,
        toAvatar: c.avatar,
        amount: pay,
      });
    }
    d.amount = Math.round((d.amount - pay) * 100) / 100;
    c.amount = Math.round((c.amount - pay) * 100) / 100;
    if (d.amount <= 0.001) i++;
    if (c.amount <= 0.001) j++;
  }

  return {
    isZeroSum: Math.abs(totalNet) < 0.01,
    totalNet: Math.round(totalNet * 100) / 100,
    transfers,
  };
}

function defaultStage() {
  return {
    preset: "werewolf",
    stepIndex: 0,
    customTitle: "",
    customHint: "",
    timer: {
      durationSec: 60,
      remainingSec: 60,
      running: false,
      endsAt: null,
    },
    poll: null,
  };
}

function serializePoll(room) {
  const poll = room.stage?.poll;
  if (!poll) return null;
  const votedIds = Object.keys(poll.votes || {});
  const totalRealPlayers = Object.values(room.players).filter((p) => !p.isVirtual).length;
  const counts = {};
  const votersByOption = {};
  for (const opt of poll.options) {
    counts[opt.id] = 0;
    votersByOption[opt.id] = [];
  }
  for (const [pid, optId] of Object.entries(poll.votes || {})) {
    if (counts[optId] !== undefined) {
      counts[optId] += 1;
      if (!poll.anonymous && room.players[pid]) {
        votersByOption[optId].push(room.players[pid].name);
      }
    }
  }
  return {
    id: poll.id,
    title: poll.title,
    active: Boolean(poll.active),
    revealed: Boolean(poll.revealed),
    anonymous: Boolean(poll.anonymous),
    votedIds,
    votedCount: votedIds.length,
    totalVoters: Math.max(totalRealPlayers, votedIds.length),
    options: poll.options.map((opt) => ({
      id: opt.id,
      label: opt.label,
      votes: poll.revealed ? counts[opt.id] : null,
      voters: poll.revealed && !poll.anonymous ? votersByOption[opt.id] : [],
    })),
  };
}

function nextFreeSeat(room) {
  const used = new Set(Object.values(room.players).filter((p) => !p.isVirtual && p.seat).map((p) => p.seat));
  let s = 1;
  while (used.has(s)) s++;
  return s;
}

function serializeRoom(room) {
  if (!room.stage) room.stage = defaultStage();
  const balances = computeBalances(room);
  const initial = Number(room.initialChips) || 0;

  const players = Object.values(room.players)
    .map((p) => {
      const chips = Math.round((balances[p.id] ?? initial) * 100) / 100;
      const net = Math.round((chips - initial) * 100) / 100;
      return {
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        color: p.color,
        isHost: p.id === room.hostPlayerId,
        isVirtual: Boolean(p.isVirtual),
        seat: p.seat || null,
        joinedAt: p.joinedAt,
        chips,
        net,
      };
    })
    .sort((a, b) => b.chips - a.chips || a.joinedAt - b.joinedAt);

  const settlements = computeSettlements(players);

  return {
    code: room.code,
    name: room.name,
    initialChips: initial,
    hostOnlyRecord: Boolean(room.hostOnlyRecord),
    hostPlayerId: room.hostPlayerId,
    activeGameType: room.activeGame ? room.activeGame.type : null,
    selectedGame: room.selectedGame || null,
    createdAt: room.createdAt,
    players,
    transactions: room.transactions.slice(-150).reverse(),
    totalTransactions: room.transactions.length,
    settlements,
    stage: {
      preset: room.stage.preset || "werewolf",
      stepIndex: Number(room.stage.stepIndex) || 0,
      customTitle: room.stage.customTitle || "",
      customHint: room.stage.customHint || "",
      timer: room.stage.timer || defaultStage().timer,
      poll: serializePoll(room),
    },
  };
}

function findPlayerByToken(room, token) {
  if (!token) return null;
  return Object.values(room.players).find((p) => p.token === token) || null;
}

function findPlayerByDevice(room, deviceId) {
  const clean = String(deviceId || "").trim();
  if (!clean) return null;
  return Object.values(room.players).find((p) => !p.isVirtual && p.deviceId && p.deviceId === clean) || null;
}

function isNameTaken(room, name, excludePlayerId = null) {
  const target = String(name || "").trim().toLowerCase();
  if (!target) return false;
  return Object.values(room.players).some(
    (p) => p.id !== excludePlayerId && String(p.name || "").trim().toLowerCase() === target
  );
}

function isAvatarTaken(room, avatar, excludePlayerId = null) {
  const target = String(avatar || "").trim();
  if (!target) return false;
  return Object.values(room.players).some(
    (p) => p.id !== excludePlayerId && String(p.avatar || "").trim() === target
  );
}

function compactSeats(room) {
  if (room.activeGame) return;
  const real = Object.values(room.players)
    .filter((p) => !p.isVirtual)
    .sort((a, b) => (a.seat || 999) - (b.seat || 999) || a.joinedAt - b.joinedAt);
  real.forEach((p, idx) => { p.seat = idx + 1; });
}

function pickUniqueProfile(room) {
  const usedNames = new Set(Object.values(room.players).map((p) => String(p.name || "").trim().toLowerCase()));
  const usedAvatars = new Set(Object.values(room.players).map((p) => String(p.avatar || "").trim()));
  const freeAvatar = DEFAULT_AVATARS.find((a) => !usedAvatars.has(a)) || DEFAULT_AVATARS[Object.keys(room.players).length % DEFAULT_AVATARS.length];
  for (let i = 0; i < DEFAULT_NICKNAMES.length; i++) {
    const prof = pickDefaultProfile(i);
    if (!usedNames.has(prof.name.toLowerCase())) {
      return { ...prof, avatar: usedAvatars.has(prof.avatar) ? freeAvatar : prof.avatar };
    }
  }
  const base = pickDefaultProfile(Object.keys(room.players).length);
  let suffix = 2;
  while (usedNames.has(`${base.name}${suffix}`.toLowerCase())) suffix += 1;
  return { ...base, name: `${base.name}${suffix}`, avatar: freeAvatar };
}

// ---------- Express & Socket.IO ----------
const app = express();
app.set("trust proxy", true);
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*", methods: ["GET", "POST", "PATCH"] },
  pingInterval: 25000,
  pingTimeout: 60000,
});

function broadcastRoom(room) {
  io.to(`room:${room.code}`).emit("roomUpdated", serializeRoom(room));
}

io.on("connection", (socket) => {
  socket.on("joinRoom", ({ code }) => {
    const cleanCode = String(code || "").trim();
    const room = store.rooms[cleanCode];
    if (!room) return;
    socket.join(`room:${cleanCode}`);
    socket.emit("roomUpdated", serializeRoom(room));
  });
});

app.get("/health", (_req, res) => {
  res.json({ ok: true, rooms: Object.keys(store.rooms).length });
});

// 1. 创建房间
app.post("/api/rooms", (req, res) => {
  const { roomName, initialChips = 0, hostOnlyRecord = false, playerName, avatar, deviceId } = req.body || {};
  const initNum = Number(initialChips);
  if (!Number.isFinite(initNum) || Math.abs(initNum) > 10000000) {
    return res.status(400).json({ error: "初始筹码必须是有效数字" });
  }

  const code = generateRoomCode();
  const profile = pickDefaultProfile(0);
  const hostId = randomId("p");
  const token = randomToken();

  const hostPlayer = {
    id: hostId,
    name: String(playerName || "").trim().slice(0, 16) || profile.name,
    avatar: String(avatar || "").trim().slice(0, 4) || profile.avatar,
    color: profile.color,
    token,
    deviceId: String(deviceId || "").trim().slice(0, 64) || null,
    isVirtual: false,
    seat: 1,
    joinedAt: Date.now(),
  };

  const room = {
    code,
    name: String(roomName || "").trim().slice(0, 24) || `跨年派对局 #${code}`,
    initialChips: initNum,
    hostOnlyRecord: Boolean(hostOnlyRecord),
    hostPlayerId: hostId,
    createdAt: Date.now(),
    players: { [hostId]: hostPlayer },
    transactions: [],
    stage: defaultStage(),
  };

  store.rooms[code] = room;
  saveStore();

  res.status(201).json({
    room: serializeRoom(room),
    me: {
      id: hostPlayer.id,
      name: hostPlayer.name,
      avatar: hostPlayer.avatar,
      color: hostPlayer.color,
      isHost: true,
      token,
    },
  });
});

// 2. 获取房间快照
app.get("/api/rooms/:code", (req, res) => {
  const room = store.rooms[String(req.params.code || "").trim()];
  if (!room) return res.status(404).json({ error: "房间不存在或已过期" });
  res.json({ room: serializeRoom(room) });
});

// 3. 加入房间 / 令牌重连
app.post("/api/rooms/:code/join", (req, res) => {
  const code = String(req.params.code || "").trim();
  const room = store.rooms[code];
  if (!room) return res.status(404).json({ error: "房间不存在，请检查 4 位房间号" });

  const { token, deviceId, playerName, avatar } = req.body || {};
  const cleanDev = String(deviceId || "").trim().slice(0, 64) || null;
  const cleanName = String(playerName || "").trim().slice(0, 16);
  const existing = findPlayerByToken(room, token || req.headers["x-player-token"]) || findPlayerByDevice(room, cleanDev);
  if (existing) {
    if (cleanDev && !existing.deviceId) existing.deviceId = cleanDev;
    if (cleanName) {
      if (isNameTaken(room, cleanName, existing.id)) {
        return res.status(400).json({ error: `昵称「${cleanName}」已被占用，请换一个` });
      }
      existing.name = cleanName;
    }
    if (avatar && String(avatar).trim()) {
      existing.avatar = String(avatar).trim().slice(0, 4);
    }
    saveStore();
    broadcastRoom(room);
    return res.json({
      room: serializeRoom(room),
      me: {
        id: existing.id,
        name: existing.name,
        avatar: existing.avatar,
        color: existing.color,
        isHost: existing.id === room.hostPlayerId,
        token: existing.token,
      },
    });
  }

  if (cleanName && isNameTaken(room, cleanName)) {
    return res.status(400).json({ error: `昵称「${cleanName}」已被占用，请换一个` });
  }
  const profile = pickUniqueProfile(room);
  const newId = randomId("p");
  const newToken = randomToken();

  const player = {
    id: newId,
    name: cleanName || profile.name,
    avatar: String(avatar || "").trim().slice(0, 4) || profile.avatar,
    color: profile.color,
    token: newToken,
    deviceId: cleanDev,
    isVirtual: false,
    seat: nextFreeSeat(room),
    joinedAt: Date.now(),
  };

  room.players[newId] = player;
  saveStore();
  broadcastRoom(room);

  res.status(201).json({
    room: serializeRoom(room),
    me: {
      id: player.id,
      name: player.name,
      avatar: player.avatar,
      color: player.color,
      isHost: player.id === room.hostPlayerId,
      token: newToken,
    },
  });
});

// 4. 修改个人昵称与头像
app.patch("/api/rooms/:code/profile", (req, res) => {
  const room = store.rooms[String(req.params.code || "").trim()];
  if (!room) return res.status(404).json({ error: "房间不存在" });

  const token = req.headers["x-player-token"] || req.body?.token;
  const player = findPlayerByToken(room, token);
  if (!player) return res.status(401).json({ error: "身份已失效，请重新加入房间" });

  const { name, avatar } = req.body || {};
  if (name !== undefined) {
    const clean = String(name).trim().slice(0, 16);
    if (!clean) return res.status(400).json({ error: "昵称不能为空" });
    if (isNameTaken(room, clean, player.id)) {
      return res.status(400).json({ error: `昵称「${clean}」已被占用，请换一个` });
    }
    player.name = clean;
  }
  if (avatar !== undefined && String(avatar).trim()) {
    const cleanAva = String(avatar).trim().slice(0, 4);
    if (isAvatarTaken(room, cleanAva, player.id)) {
      return res.status(400).json({ error: `头像 ${cleanAva} 已被其他玩家选用，请换一个` });
    }
    player.avatar = cleanAva;
  }

  saveStore();
  broadcastRoom(room);
  res.json({
    room: serializeRoom(room),
    me: {
      id: player.id,
      name: player.name,
      avatar: player.avatar,
      color: player.color,
      isHost: player.id === room.hostPlayerId,
      token: player.token,
    },
  });
});

// 5. 添加虚拟/线下代管玩家（如打麻将不想所有人都扫码）
app.post("/api/rooms/:code/virtual-players", (req, res) => {
  const room = store.rooms[String(req.params.code || "").trim()];
  if (!room) return res.status(404).json({ error: "房间不存在" });

  const token = req.headers["x-player-token"] || req.body?.token;
  const actor = findPlayerByToken(room, token);
  if (!actor) return res.status(401).json({ error: "请先加入房间" });
  if (room.hostOnlyRecord && actor.id !== room.hostPlayerId) {
    return res.status(403).json({ error: "当前房间已开启「仅房主可记账/管理」" });
  }

  const cleanName = String(req.body?.name || "").trim().slice(0, 16);
  if (cleanName && isNameTaken(room, cleanName)) {
    return res.status(400).json({ error: `昵称「${cleanName}」已被占用，请换一个` });
  }
  const profile = pickUniqueProfile(room);
  const name = cleanName || profile.name;
  const avatar = String(req.body?.avatar || "").trim().slice(0, 4) || profile.avatar;

  const pid = randomId("vp");
  room.players[pid] = {
    id: pid,
    name,
    avatar,
    color: profile.color,
    token: null,
    isVirtual: true,
    joinedAt: Date.now(),
  };

  saveStore();
  broadcastRoom(room);
  res.status(201).json({ room: serializeRoom(room) });
});

// 6. 房主修改房间设置（仅房主可记账开关、房间名、初始筹码）
app.patch("/api/rooms/:code/settings", (req, res) => {
  const room = store.rooms[String(req.params.code || "").trim()];
  if (!room) return res.status(404).json({ error: "房间不存在" });

  const token = req.headers["x-player-token"] || req.body?.token;
  const actor = findPlayerByToken(room, token);
  if (!actor || actor.id !== room.hostPlayerId) {
    return res.status(403).json({ error: "只有房主可以修改房间设置" });
  }

  const { hostOnlyRecord, roomName, initialChips, selectedGame } = req.body || {};
  if (hostOnlyRecord !== undefined) room.hostOnlyRecord = Boolean(hostOnlyRecord);
  if (selectedGame !== undefined) room.selectedGame = String(selectedGame || "").trim().slice(0, 24) || null;
  if (roomName !== undefined && String(roomName).trim()) {
    room.name = String(roomName).trim().slice(0, 24);
  }
  if (initialChips !== undefined) {
    const num = Number(initialChips);
    if (!Number.isFinite(num) || Math.abs(num) > 10000000) {
      return res.status(400).json({ error: "初始筹码必须是有效数字" });
    }
    room.initialChips = num;
  }

  saveStore();
  broadcastRoom(room);
  res.json({ room: serializeRoom(room) });
});

// 7. 记一笔（支持 1对1转账、1赢多付批量自摸转账、多人积分加减）
app.post("/api/rooms/:code/transactions", (req, res) => {
  const room = store.rooms[String(req.params.code || "").trim()];
  if (!room) return res.status(404).json({ error: "房间不存在" });

  const token = req.headers["x-player-token"] || req.body?.token;
  const actor = findPlayerByToken(room, token);
  if (!actor) return res.status(401).json({ error: "请先加入房间再记账" });
  if (room.hostOnlyRecord && actor.id !== room.hostPlayerId) {
    return res.status(403).json({ error: "当前房间已开启「仅房主可记账」" });
  }

  const { type = "transfer", fromId, fromIds, toId, targetIds, amount, note } = req.body || {};
  const numAmount = Number(amount);
  if (!Number.isFinite(numAmount) || numAmount === 0 || Math.abs(numAmount) > 10000000) {
    return res.status(400).json({ error: "金额/分值必须为非零有效数字" });
  }

  const cleanNote = String(note || "").trim().slice(0, 40);
  const batchId = randomId("batch");
  const now = Date.now();
  const created = [];

  if (type === "transfer") {
    if (numAmount < 0) return res.status(400).json({ error: "筹码转账金额必须大于 0" });
    if (!toId || !room.players[toId]) {
      return res.status(400).json({ error: "请选择有效的收款/赢家玩家" });
    }
    const payers = Array.isArray(fromIds) && fromIds.length > 0 ? fromIds : (fromId ? [fromId] : []);
    const validPayers = [...new Set(payers)].filter((pid) => room.players[pid] && pid !== toId);
    if (validPayers.length === 0) {
      return res.status(400).json({ error: "请至少选择 1 位不同的付款玩家" });
    }

    for (const pid of validPayers) {
      const tx = {
        id: randomId("tx"),
        batchId,
        type: "transfer",
        fromId: pid,
        fromName: room.players[pid].name,
        toId,
        toName: room.players[toId].name,
        amount: Math.round(numAmount * 100) / 100,
        note: cleanNote,
        createdBy: actor.id,
        createdByName: actor.name,
        createdAt: now,
        undone: false,
      };
      room.transactions.push(tx);
      created.push(tx);
    }
  } else if (type === "adjust") {
    const targets = Array.isArray(targetIds) && targetIds.length > 0 ? targetIds : (toId ? [toId] : []);
    const validTargets = [...new Set(targets)].filter((pid) => room.players[pid]);
    if (validTargets.length === 0) {
      return res.status(400).json({ error: "请至少选择 1 位玩家" });
    }

    for (const pid of validTargets) {
      const tx = {
        id: randomId("tx"),
        batchId,
        type: "adjust",
        fromId: null,
        fromName: null,
        toId: pid,
        toName: room.players[pid].name,
        amount: Math.round(numAmount * 100) / 100,
        note: cleanNote,
        createdBy: actor.id,
        createdByName: actor.name,
        createdAt: now,
        undone: false,
      };
      room.transactions.push(tx);
      created.push(tx);
    }
  } else {
    return res.status(400).json({ error: "不支持的记账类型" });
  }

  saveStore();
  broadcastRoom(room);
  res.status(201).json({ created, room: serializeRoom(room) });
});

// 8. 撤销一笔流水
app.post("/api/rooms/:code/transactions/:txId/undo", (req, res) => {
  const room = store.rooms[String(req.params.code || "").trim()];
  if (!room) return res.status(404).json({ error: "房间不存在" });

  const token = req.headers["x-player-token"] || req.body?.token;
  const actor = findPlayerByToken(room, token);
  if (!actor) return res.status(401).json({ error: "请先加入房间" });
  if (room.hostOnlyRecord && actor.id !== room.hostPlayerId) {
    return res.status(403).json({ error: "当前房间已开启「仅房主可记账」" });
  }

  const tx = room.transactions.find((t) => t.id === req.params.txId);
  if (!tx) return res.status(404).json({ error: "记录不存在" });
  if (tx.undone) return res.json({ room: serializeRoom(room) });

  tx.undone = true;
  tx.undoneAt = Date.now();
  tx.undoneByName = actor.name;

  saveStore();
  broadcastRoom(room);
  res.json({ room: serializeRoom(room) });
});

// 9. 房主清空本局流水（保留成员）
app.post("/api/rooms/:code/reset", (req, res) => {
  const room = store.rooms[String(req.params.code || "").trim()];
  if (!room) return res.status(404).json({ error: "房间不存在" });

  const token = req.headers["x-player-token"] || req.body?.token;
  const actor = findPlayerByToken(room, token);
  if (!actor || actor.id !== room.hostPlayerId) {
    return res.status(403).json({ error: "只有房主可以清空本局账本" });
  }

  room.transactions = [];
  saveStore();
  broadcastRoom(room);
  res.json({ room: serializeRoom(room) });
});

// 10. 更新公屏阶段引导与倒计时
app.patch("/api/rooms/:code/stage", (req, res) => {
  const room = store.rooms[String(req.params.code || "").trim()];
  if (!room) return res.status(404).json({ error: "房间不存在" });
  const token = req.headers["x-player-token"] || req.body?.token;
  const actor = findPlayerByToken(room, token);
  if (!actor) return res.status(401).json({ error: "请先加入房间" });

  if (!room.stage) room.stage = defaultStage();
  const { preset, stepIndex, customTitle, customHint, timerAction, durationSec } = req.body || {};

  if (preset !== undefined) room.stage.preset = String(preset).slice(0, 24);
  if (stepIndex !== undefined) room.stage.stepIndex = Math.max(0, Number(stepIndex) || 0);
  if (customTitle !== undefined) room.stage.customTitle = String(customTitle).trim().slice(0, 40);
  if (customHint !== undefined) room.stage.customHint = String(customHint).trim().slice(0, 120);

  if (timerAction) {
    const t = room.stage.timer || defaultStage().timer;
    const now = Date.now();
    if (timerAction === "set") {
      const sec = Math.max(5, Math.min(3600, Number(durationSec) || 60));
      room.stage.timer = { durationSec: sec, remainingSec: sec, running: false, endsAt: null };
    } else if (timerAction === "start") {
      const rem = t.running && t.endsAt ? Math.max(0, Math.ceil((t.endsAt - now) / 1000)) : (t.remainingSec || t.durationSec || 60);
      const sec = rem > 0 ? rem : (t.durationSec || 60);
      room.stage.timer = { durationSec: t.durationSec || sec, remainingSec: sec, running: true, endsAt: now + sec * 1000 };
    } else if (timerAction === "pause") {
      const rem = t.running && t.endsAt ? Math.max(0, Math.ceil((t.endsAt - now) / 1000)) : t.remainingSec;
      room.stage.timer = { ...t, remainingSec: rem, running: false, endsAt: null };
    } else if (timerAction === "reset") {
      const sec = t.durationSec || 60;
      room.stage.timer = { durationSec: sec, remainingSec: sec, running: false, endsAt: null };
    }
  }

  saveStore();
  broadcastRoom(room);
  res.json({ room: serializeRoom(room) });
});

// 11. 发起/揭晓/关闭全局投票
app.post("/api/rooms/:code/poll", (req, res) => {
  const room = store.rooms[String(req.params.code || "").trim()];
  if (!room) return res.status(404).json({ error: "房间不存在" });
  const token = req.headers["x-player-token"] || req.body?.token;
  const actor = findPlayerByToken(room, token);
  if (!actor) return res.status(401).json({ error: "请先加入房间" });

  if (!room.stage) room.stage = defaultStage();
  const { action = "create", title, options, anonymous = false } = req.body || {};

  if (action === "create") {
    let opts = [];
    if (Array.isArray(options) && options.length >= 2) {
      opts = options
        .map((o, idx) => ({ id: `opt_${idx + 1}`, label: String(o || "").trim().slice(0, 30) }))
        .filter((o) => o.label);
    } else {
      opts = Object.values(room.players).map((p) => ({ id: p.id, label: `${p.avatar} ${p.name}` }));
    }
    if (opts.length < 2) {
      return res.status(400).json({ error: "至少需要 2 个投票选项（请先邀请好友或添加玩家）" });
    }
    room.stage.poll = {
      id: randomId("poll"),
      title: String(title || "").trim().slice(0, 40) || "本轮大屏投票",
      options: opts,
      votes: {},
      anonymous: Boolean(anonymous),
      revealed: false,
      active: true,
    };
  } else if (action === "reveal") {
    if (room.stage.poll) {
      room.stage.poll.revealed = true;
      room.stage.poll.active = false;
    }
  } else if (action === "clear") {
    room.stage.poll = null;
  }

  saveStore();
  broadcastRoom(room);
  res.json({ room: serializeRoom(room) });
});

// 12. 游客手机端提交投票
app.post("/api/rooms/:code/poll/vote", (req, res) => {
  const room = store.rooms[String(req.params.code || "").trim()];
  if (!room) return res.status(404).json({ error: "房间不存在" });
  const token = req.headers["x-player-token"] || req.body?.token;
  const actor = findPlayerByToken(room, token);
  if (!actor) return res.status(401).json({ error: "请先加入房间再投票" });

  const poll = room.stage?.poll;
  if (!poll || !poll.active) return res.status(400).json({ error: "当前没有进行中的投票" });

  const { optionId } = req.body || {};
  if (!poll.options.some((o) => o.id === optionId)) {
    return res.status(400).json({ error: "无效的投票选项" });
  }
  poll.votes[actor.id] = optionId;

  saveStore();
  broadcastRoom(room);
  res.json({ room: serializeRoom(room) });
});

// 13. 调整顺时针座位号 / 打乱座位
app.patch("/api/rooms/:code/seat", (req, res) => {
  const room = store.rooms[String(req.params.code || "").trim()];
  if (!room) return res.status(404).json({ error: "房间不存在" });
  const token = req.headers["x-player-token"] || req.body?.token;
  const actor = findPlayerByToken(room, token);
  if (!actor) return res.status(401).json({ error: "请先加入房间" });

  const { seat, shuffle } = req.body || {};
  const realPlayers = Object.values(room.players).filter((p) => !p.isVirtual);
  if (shuffle) {
    const nums = realPlayers.map((_, i) => i + 1).sort(() => Math.random() - 0.5);
    realPlayers.forEach((p, i) => { p.seat = nums[i]; });
  } else {
    const targetSeat = Math.max(1, Math.min(20, Number(seat) || 1));
    const occupant = realPlayers.find((p) => p.seat === targetSeat && p.id !== actor.id);
    if (occupant) occupant.seat = actor.seat || nextFreeSeat(room);
    actor.seat = targetSeat;
  }
  saveStore();
  broadcastRoom(room);
  io.to(`room:${room.code}`).emit("gamePing", { code: room.code, version: Date.now() });
  res.json({ room: serializeRoom(room) });
});

// 13.5 移除玩家（房主可踢任意人/机器人，普通玩家可移除自己）
app.delete("/api/rooms/:code/players/:playerId", (req, res) => {
  const room = store.rooms[String(req.params.code || "").trim()];
  if (!room) return res.status(404).json({ error: "房间不存在" });
  const token = req.headers["x-player-token"] || req.body?.token;
  const actor = findPlayerByToken(room, token);
  if (!actor) return res.status(401).json({ error: "请先加入房间" });

  const pid = req.params.playerId;
  if (!room.players[pid]) return res.status(404).json({ error: "玩家不存在" });
  if (pid === room.hostPlayerId) return res.status(400).json({ error: "不能移除房主本人" });
  if (actor.id !== room.hostPlayerId && actor.id !== pid) {
    return res.status(403).json({ error: "只有房主可以移除其他玩家" });
  }
  delete room.players[pid];
  compactSeats(room);
  saveStore();
  broadcastRoom(room);
  io.to(`room:${room.code}`).emit("gamePing", { code: room.code, version: Date.now() });
  res.json({ room: serializeRoom(room) });
});

// 14. 获取当前联机游戏（严格按身份裁剪，大屏加 ?view=screen）
app.get("/api/rooms/:code/game", (req, res) => {
  const room = store.rooms[String(req.params.code || "").trim()];
  if (!room) return res.status(404).json({ error: "房间不存在" });
  const token = req.headers["x-player-token"] || req.query.token;
  const actor = findPlayerByToken(room, token);
  const isScreen = req.query.view === "screen";
  const game = gamesEngine.serializeGameForViewer(room, actor ? actor.id : null, isScreen);
  res.json({ game, room: serializeRoom(room) });
});

// 15. 启动一款原生联机游戏
app.post("/api/rooms/:code/game/start", (req, res) => {
  const room = store.rooms[String(req.params.code || "").trim()];
  if (!room) return res.status(404).json({ error: "房间不存在" });
  const token = req.headers["x-player-token"] || req.body?.token;
  const actor = findPlayerByToken(room, token);
  if (!actor) return res.status(401).json({ error: "请先加入房间" });

  try {
    const { gameType, options } = req.body || {};
    const g = gamesEngine.startGame(room, gameType, options || {});
    saveStore();
    io.to(`room:${room.code}`).emit("gamePing", { code: room.code, version: g.version });
    res.status(201).json({ game: gamesEngine.serializeGameForViewer(room, actor.id, false) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 16. 提交联机游戏动作（投票、任务、提示词、画一笔、抓包等）
app.post("/api/rooms/:code/game/action", (req, res) => {
  const room = store.rooms[String(req.params.code || "").trim()];
  if (!room) return res.status(404).json({ error: "房间不存在" });
  const token = req.headers["x-player-token"] || req.body?.token;
  const actor = findPlayerByToken(room, token);
  if (!actor) return res.status(401).json({ error: "请先加入房间" });

  try {
    const g = gamesEngine.handleGameAction(room, actor, req.body || {});
    saveStore();
    io.to(`room:${room.code}`).emit("gamePing", { code: room.code, version: g ? g.version : 0 });
    res.json({ game: gamesEngine.serializeGameForViewer(room, actor.id, false) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 17. 筹码圆桌全场互动特效广播（炸弹/献花/动感光波/西红柿/干杯）
app.post("/api/rooms/:code/fx", (req, res) => {
  const room = store.rooms[String(req.params.code || "").trim()];
  if (!room) return res.status(404).json({ error: "房间不存在" });
  const token = req.headers["x-player-token"] || req.body?.token;
  const actor = findPlayerByToken(room, token);
  if (!actor) return res.status(401).json({ error: "请先加入房间" });

  const allowed = new Set(["bomb", "rose", "beam", "splat", "cheers"]);
  const fxType = allowed.has(req.body?.fxType) ? req.body.fxType : "cheers";
  const toId = req.body?.toId && room.players[req.body.toId] ? req.body.toId : null;
  const payload = {
    id: crypto.randomBytes(4).toString("hex"),
    fxType,
    fromId: actor.id,
    fromName: actor.name,
    toId,
    toName: toId ? room.players[toId].name : "",
    at: Date.now(),
  };
  io.to(`room:${room.code}`).emit("room:fx", payload);
  res.json({ ok: true, fx: payload });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Party Hub API listening on 0.0.0.0:${PORT}, data: ${STORE_FILE}`);
});
