const crypto = require("crypto");

// ==================== 精选内置词库 ====================
const UNDERCOVER_PAIRS = [
  ["拿铁", "摩卡"], ["火锅", "麻辣烫"], ["西瓜", "哈密瓜"], ["可乐", "雪碧"],
  ["微信", "QQ"], ["牛肉面", "拉面"], ["羽毛球", "乒乓球"], ["电影院", "KTV"],
  ["饺子", "馄饨"], ["奶茶", "果茶"], ["猫", "老虎"], ["飞机", "高铁"],
  ["空调", "电风扇"], ["薯片", "锅巴"], ["口红", "唇膏"], ["眼镜", "墨镜"],
  ["草莓", "车厘子"], ["烤肉", "铁板烧"], ["双肩包", "手提包"], ["枕头", "抱枕"],
  ["蜘蛛侠", "蝙蝠侠"], ["周杰伦", "林俊杰"], ["麻将", "扑克"], ["雪糕", "冰沙"],
];

const TABOO_WORDS = [
  "真的", "没有", "不是", "好的", "可以", "哈哈", "卧槽", "等等", "我觉得", "其实",
  "对呀", "怎么", "什么", "不知道", "手机", "喝酒", "吃饭", "刚才", "那个", "肯定",
  "应该", "不行", "快点", "谢谢", "没事", "厉害", "完了", "看看", "为什么", "算了",
];

const JUSTONE_WORDS = [
  "火锅", "长城", "熊猫", "春节", "高铁", "奶茶", "月亮", "恐龙", "海盗", "吉他",
  "富士山", "金字塔", "宇航员", "吸血鬼", "巧克力", "向日葵", "兵马俑", "过山车",
  "摩天轮", "哈利波特", "孙悟空", "奥特曼", "冰淇淋", "萤火虫", "红绿灯", "降落伞",
  "潜艇", "灯塔", "仙人掌", "企鹅", "指南针", "烟花", "麻将", "望远镜",
];

const FAKEARTIST_TOPICS = [
  { category: "动物", word: "大象" }, { category: "动物", word: "长颈鹿" },
  { category: "动物", word: "章鱼" }, { category: "动物", word: "企鹅" },
  { category: "美食", word: "汉堡" }, { category: "美食", word: "披萨" },
  { category: "美食", word: "糖葫芦" }, { category: "美食", word: "生日蛋糕" },
  { category: "物品", word: "雨伞" }, { category: "物品", word: "自行车" },
  { category: "物品", word: "电吉他" }, { category: "物品", word: "火箭" },
  { category: "建筑", word: "灯塔" }, { category: "建筑", word: "城堡" },
  { category: "自然", word: "火山" }, { category: "自然", word: "彩虹" },
];

// 阿瓦隆标准人数配置 (5~10人)
const AVALON_QUEST_SIZES = {
  5: [2, 3, 2, 3, 3],
  6: [2, 3, 4, 3, 4],
  7: [2, 3, 3, 4, 4],
  8: [3, 4, 4, 5, 5],
  9: [3, 4, 4, 5, 5],
  10: [3, 4, 4, 5, 5],
};

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function getSeatedPlayers(room) {
  return Object.values(room.players)
    .filter((p) => !p.isVirtual)
    .sort((a, b) => (a.seat || 999) - (b.seat || 999) || a.joinedAt - b.joinedAt);
}

// ==================== 1. 启动游戏 ====================
function startGame(room, gameType, options = {}) {
  const players = getSeatedPlayers(room);
  const n = players.length;

  if (gameType === "undercover") {
    if (n < 3) throw new Error("谁是卧底至少需要 3 名真人玩家加入房间");
    const pair = UNDERCOVER_PAIRS[Math.floor(Math.random() * UNDERCOVER_PAIRS.length)];
    const [civWord, spyWord] = Math.random() < 0.5 ? pair : [pair[1], pair[0]];
    const spyCount = Math.min(Math.max(1, Number(options.spyCount) || (n >= 7 ? 2 : 1)), Math.floor((n - 1) / 2));
    const blankCount = options.includeBlank && n >= 5 ? 1 : 0;

    const rolesPool = [
      ...Array(spyCount).fill("spy"),
      ...Array(blankCount).fill("blank"),
      ...Array(n - spyCount - blankCount).fill("civ"),
    ];
    const shuffledRoles = shuffle(rolesPool);
    const roles = {};
    const words = {};
    players.forEach((p, i) => {
      roles[p.id] = shuffledRoles[i];
      words[p.id] = shuffledRoles[i] === "civ" ? civWord : shuffledRoles[i] === "spy" ? spyWord : "（你是白板）";
    });

    const startIdx = Math.floor(Math.random() * n);
    room.activeGame = {
      id: crypto.randomBytes(4).toString("hex"),
      type: "undercover",
      version: 1,
      round: 1,
      phase: "deal", // deal | speak | vote | reveal | ended
      civWord,
      spyWord,
      roles,
      words,
      aliveIds: players.map((p) => p.id),
      readyIds: [],
      startPlayerId: players[startIdx].id,
      votes: {},
      lastEliminated: null,
      winner: null,
    };
    return room.activeGame;
  }

  if (gameType === "avalon") {
    if (n < 5 || n > 10) throw new Error("阿瓦隆需要 5~10 名真人玩家加入房间");
    const roleConfigs = {
      5: ["merlin", "percival", "loyal", "morgana", "assassin"],
      6: ["merlin", "percival", "loyal", "loyal", "morgana", "assassin"],
      7: ["merlin", "percival", "loyal", "loyal", "morgana", "assassin", "oberon"],
      8: ["merlin", "percival", "loyal", "loyal", "loyal", "morgana", "assassin", "minion"],
      9: ["merlin", "percival", "loyal", "loyal", "loyal", "loyal", "morgana", "assassin", "mordred"],
      10: ["merlin", "percival", "loyal", "loyal", "loyal", "loyal", "morgana", "assassin", "mordred", "oberon"],
    };
    const shuffled = shuffle(roleConfigs[n]);
    const roles = {};
    players.forEach((p, i) => { roles[p.id] = shuffled[i]; });

    room.activeGame = {
      id: crypto.randomBytes(4).toString("hex"),
      type: "avalon",
      version: 1,
      phase: "deal", // deal | propose | vote_team | quest | assassinate | ended
      roles,
      playerOrder: players.map((p) => p.id),
      leaderIdx: Math.floor(Math.random() * n),
      questIdx: 0, // 0..4
      questSizes: AVALON_QUEST_SIZES[n],
      questResults: [], // Array<{ passed: boolean, fails: number, teamIds: string[] }>
      rejectCount: 0,
      readyIds: [],
      proposedTeam: [],
      teamVotes: {}, // { pid: 'approve' | 'reject' }
      lastVoteReveal: null,
      questCards: {}, // { pid: 'success' | 'fail' }
      lastQuestReveal: null,
      assassinatedId: null,
      winner: null, // 'good' | 'evil'
      winReason: "",
    };
    return room.activeGame;
  }

  if (gameType === "taboo") {
    if (n < 2) throw new Error("害你在心口难开至少需要 2 名真人玩家");
    const pool = shuffle(TABOO_WORDS);
    const words = {};
    const strikes = {};
    players.forEach((p, i) => {
      words[p.id] = pool[i % pool.length];
      strikes[p.id] = 0;
    });
    room.activeGame = {
      id: crypto.randomBytes(4).toString("hex"),
      type: "taboo",
      version: 1,
      phase: "playing",
      words,
      strikes,
      usedIndex: n,
      logs: [],
    };
    return room.activeGame;
  }

  if (gameType === "justone") {
    if (n < 3) throw new Error("只言片语至少需要 3 名真人玩家");
    const order = players.map((p) => p.id);
    room.activeGame = {
      id: crypto.randomBytes(4).toString("hex"),
      type: "justone",
      version: 1,
      round: 1,
      score: 0,
      phase: "clue", // clue | dedupe | guess | result
      order,
      guesserIdx: 0,
      secretWord: JUSTONE_WORDS[Math.floor(Math.random() * JUSTONE_WORDS.length)],
      clues: {}, // { pid: string }
      cancelledIds: [],
      lastResult: null,
    };
    return room.activeGame;
  }

  if (gameType === "fakeartist") {
    if (n < 3) throw new Error("假面艺术家至少需要 3 名真人玩家");
    const topic = FAKEARTIST_TOPICS[Math.floor(Math.random() * FAKEARTIST_TOPICS.length)];
    const order = players.map((p) => p.id);
    const fakerId = order[Math.floor(Math.random() * n)];
    const palette = ["#e63946", "#3b82f6", "#22c55e", "#f59e0b", "#a855f7", "#ec4899", "#14b8a6", "#f97316"];
    const colors = {};
    order.forEach((pid, i) => { colors[pid] = palette[i % palette.length]; });

    room.activeGame = {
      id: crypto.randomBytes(4).toString("hex"),
      type: "fakeartist",
      version: 1,
      phase: "draw", // draw | vote | ended
      category: topic.category,
      word: topic.word,
      fakerId,
      order,
      colors,
      turnIdx: 0,
      totalTurns: n * 2, // 每人画 2 笔
      strokes: [], // Array<{ playerId, color, points: [{x,y}] }>
      votes: {},
      winner: null,
    };
    return room.activeGame;
  }

  throw new Error("不支持的游戏类型");
}

// ==================== 2. 执行玩家动作 ====================
function handleGameAction(room, actor, payload = {}) {
  const g = room.activeGame;
  if (!g) throw new Error("当前没有进行中的联机游戏");
  const { action } = payload;

  if (action === "close") {
    room.activeGame = null;
    return null;
  }

  // ---------- 谁是卧底 ----------
  if (g.type === "undercover") {
    if (action === "ready" && g.phase === "deal") {
      if (!g.readyIds.includes(actor.id)) g.readyIds.push(actor.id);
      if (g.readyIds.length >= g.aliveIds.length) g.phase = "speak";
    } else if (action === "to_vote" && g.phase === "speak") {
      g.phase = "vote";
      g.votes = {};
    } else if (action === "force_speak" && g.phase === "deal") {
      g.phase = "speak";
    } else if (action === "vote" && g.phase === "vote") {
      if (!g.aliveIds.includes(actor.id)) throw new Error("你已出局，无法投票");
      const targetId = payload.targetId;
      if (!g.aliveIds.includes(targetId) || targetId === actor.id) throw new Error("请选择有效的其他存活玩家");
      g.votes[actor.id] = targetId;
      if (Object.keys(g.votes).length >= g.aliveIds.length) {
        resolveUndercoverVote(room, g);
      }
    } else if (action === "force_reveal" && g.phase === "vote") {
      resolveUndercoverVote(room, g);
    } else if (action === "next_round" && g.phase === "reveal") {
      g.round += 1;
      g.phase = "speak";
      g.votes = {};
      g.lastEliminated = null;
    }
    g.version += 1;
    return g;
  }

  // ---------- 阿瓦隆 ----------
  if (g.type === "avalon") {
    const leaderId = g.playerOrder[g.leaderIdx];
    const needSize = g.questSizes[g.questIdx];

    if (action === "ready" && g.phase === "deal") {
      if (!g.readyIds.includes(actor.id)) g.readyIds.push(actor.id);
      if (g.readyIds.length >= g.playerOrder.length) g.phase = "propose";
    } else if (action === "force_propose" && g.phase === "deal") {
      g.phase = "propose";
    } else if (action === "propose" && g.phase === "propose") {
      if (actor.id !== leaderId && actor.id !== room.hostPlayerId) throw new Error("只有当前队长可以提议出征名单");
      const teamIds = [...new Set(payload.teamIds || [])].filter((id) => g.playerOrder.includes(id));
      if (teamIds.length !== needSize) throw new Error(`本轮任务需要选择恰好 ${needSize} 名出征队员`);
      g.proposedTeam = teamIds;
      g.teamVotes = {};
      g.lastVoteReveal = null;
      g.phase = "vote_team";
    } else if (action === "vote_team" && g.phase === "vote_team") {
      if (!g.playerOrder.includes(actor.id)) throw new Error("你不在本局中");
      const choice = payload.choice === "approve" ? "approve" : "reject";
      g.teamVotes[actor.id] = choice;
      if (Object.keys(g.teamVotes).length >= g.playerOrder.length) {
        const approves = Object.values(g.teamVotes).filter((v) => v === "approve").length;
        const passed = approves > g.playerOrder.length / 2;
        g.lastVoteReveal = { votes: { ...g.teamVotes }, passed, approves, total: g.playerOrder.length };
        if (passed) {
          g.rejectCount = 0;
          g.questCards = {};
          g.phase = "quest";
        } else {
          g.rejectCount += 1;
          if (g.rejectCount >= 5) {
            g.phase = "ended";
            g.winner = "evil";
            g.winReason = "连续 5 次组队被否决，红方（邪恶阵营）直接获胜！";
          } else {
            g.leaderIdx = (g.leaderIdx + 1) % g.playerOrder.length;
            g.proposedTeam = [];
            g.phase = "propose";
          }
        }
      }
    } else if (action === "quest_card" && g.phase === "quest") {
      if (!g.proposedTeam.includes(actor.id)) throw new Error("你不在本次出征队伍中");
      const isEvil = ["morgana", "assassin", "mordred", "oberon", "minion"].includes(g.roles[actor.id]);
      const card = isEvil && payload.card === "fail" ? "fail" : "success";
      g.questCards[actor.id] = card;
      if (Object.keys(g.questCards).length >= g.proposedTeam.length) {
        const fails = Object.values(g.questCards).filter((c) => c === "fail").length;
        const needTwoFails = g.playerOrder.length >= 7 && g.questIdx === 3;
        const passed = needTwoFails ? fails < 2 : fails === 0;
        g.questResults.push({ passed, fails, teamIds: [...g.proposedTeam] });
        g.lastQuestReveal = { passed, fails, total: g.proposedTeam.length };
        const goodWins = g.questResults.filter((r) => r.passed).length;
        const evilWins = g.questResults.filter((r) => !r.passed).length;
        if (evilWins >= 3) {
          g.phase = "ended";
          g.winner = "evil";
          g.winReason = "红方成功破坏 3 轮任务，邪恶阵营获胜！";
        } else if (goodWins >= 3) {
          g.phase = "assassinate";
        } else {
          g.questIdx += 1;
          g.leaderIdx = (g.leaderIdx + 1) % g.playerOrder.length;
          g.proposedTeam = [];
          g.phase = "propose";
        }
      }
    } else if (action === "assassinate" && g.phase === "assassinate") {
      if (g.roles[actor.id] !== "assassin" && actor.id !== room.hostPlayerId) {
        throw new Error("只有刺客可以执行终局刺杀");
      }
      const targetId = payload.targetId;
      if (!g.playerOrder.includes(targetId)) throw new Error("请选择有效目标");
      g.assassinatedId = targetId;
      if (g.roles[targetId] === "merlin") {
        g.winner = "evil";
        g.winReason = `刺客精准刺杀梅林（${room.players[targetId]?.name || ""}），红方惊天翻盘！`;
      } else {
        g.winner = "good";
        g.winReason = `刺客未能刺中梅林，蓝方（正义阵营）大获全胜！`;
      }
      g.phase = "ended";
    }
    g.version += 1;
    return g;
  }

  // ---------- 害你在心口难开 ----------
  if (g.type === "taboo") {
    if (action === "catch") {
      const targetId = payload.targetId;
      if (!g.words[targetId]) throw new Error("目标玩家不在本局中");
      const oldWord = g.words[targetId];
      g.strikes[targetId] = (g.strikes[targetId] || 0) + 1;
      const nextWord = TABOO_WORDS[g.usedIndex % TABOO_WORDS.length];
      g.usedIndex += 1;
      g.words[targetId] = nextWord;
      g.logs.unshift({
        targetName: room.players[targetId]?.name || "玩家",
        catcherName: actor.name,
        oldWord,
        at: Date.now(),
      });
      g.logs = g.logs.slice(0, 30);
    } else if (action === "reroll_all") {
      const pool = shuffle(TABOO_WORDS);
      Object.keys(g.words).forEach((pid, i) => { g.words[pid] = pool[i % pool.length]; });
    }
    g.version += 1;
    return g;
  }

  // ---------- 只言片语 ----------
  if (g.type === "justone") {
    const guesserId = g.order[g.guesserIdx];
    if (action === "submit_clue" && g.phase === "clue") {
      if (actor.id === guesserId) throw new Error("猜词人不能提交提示词");
      const word = String(payload.clue || "").trim().slice(0, 12);
      if (!word) throw new Error("请输入 1 个提示词");
      g.clues[actor.id] = word;
      if (Object.keys(g.clues).length >= g.order.length - 1) {
        autoDedupeJustOne(g);
        g.phase = "dedupe";
      }
    } else if (action === "force_dedupe" && g.phase === "clue") {
      autoDedupeJustOne(g);
      g.phase = "dedupe";
    } else if (action === "toggle_cancel" && g.phase === "dedupe") {
      const pid = payload.targetId;
      if (g.cancelledIds.includes(pid)) g.cancelledIds = g.cancelledIds.filter((x) => x !== pid);
      else g.cancelledIds.push(pid);
    } else if (action === "to_guess" && g.phase === "dedupe") {
      g.phase = "guess";
    } else if (action === "judge" && g.phase === "guess") {
      const correct = Boolean(payload.correct);
      if (correct) g.score += 1;
      g.lastResult = { correct, word: g.secretWord };
      g.phase = "result";
    } else if (action === "next_round" && g.phase === "result") {
      g.round += 1;
      g.guesserIdx = (g.guesserIdx + 1) % g.order.length;
      g.secretWord = JUSTONE_WORDS[Math.floor(Math.random() * JUSTONE_WORDS.length)];
      g.clues = {};
      g.cancelledIds = [];
      g.lastResult = null;
      g.phase = "clue";
    }
    g.version += 1;
    return g;
  }

  // ---------- 假面艺术家 ----------
  if (g.type === "fakeartist") {
    const currentDrawer = g.order[g.turnIdx % g.order.length];
    if (action === "stroke" && g.phase === "draw") {
      if (actor.id !== currentDrawer) throw new Error("还没轮到你画这一笔");
      const pts = Array.isArray(payload.points) ? payload.points.slice(0, 260) : [];
      if (pts.length < 2) throw new Error("请至少画出一笔线条");
      g.strokes.push({
        playerId: actor.id,
        playerName: actor.name,
        color: g.colors[actor.id] || "#e5c07b",
        points: pts.map((p) => ({ x: Math.round(Number(p.x) * 1000) / 1000, y: Math.round(Number(p.y) * 1000) / 1000 })),
      });
      g.turnIdx += 1;
      if (g.turnIdx >= g.totalTurns) {
        g.phase = "vote";
        g.votes = {};
      }
    } else if (action === "vote" && g.phase === "vote") {
      const targetId = payload.targetId;
      if (!g.order.includes(targetId)) throw new Error("无效目标");
      g.votes[actor.id] = targetId;
      if (Object.keys(g.votes).length >= g.order.length) {
        resolveFakeArtistVote(g);
      }
    } else if (action === "force_reveal" && g.phase === "vote") {
      resolveFakeArtistVote(g);
    }
    g.version += 1;
    return g;
  }

  return g;
}

function resolveUndercoverVote(room, g) {
  const counts = {};
  Object.values(g.votes).forEach((tid) => { counts[tid] = (counts[tid] || 0) + 1; });
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const eliminatedId = sorted.length ? sorted[0][0] : null;
  if (eliminatedId) {
    g.aliveIds = g.aliveIds.filter((id) => id !== eliminatedId);
    g.lastEliminated = {
      id: eliminatedId,
      name: room.players[eliminatedId]?.name || "",
      role: g.roles[eliminatedId],
      votes: counts,
    };
  }
  const aliveSpies = g.aliveIds.filter((id) => g.roles[id] === "spy").length;
  const aliveBlanks = g.aliveIds.filter((id) => g.roles[id] === "blank").length;
  const aliveCivs = g.aliveIds.filter((id) => g.roles[id] === "civ").length;

  if (aliveSpies === 0 && aliveBlanks === 0) {
    g.phase = "ended";
    g.winner = "civ";
  } else if (g.aliveIds.length <= 2 || aliveCivs <= aliveSpies) {
    g.phase = "ended";
    g.winner = aliveSpies > 0 ? "spy" : "blank";
  } else {
    g.phase = "reveal";
  }
}

function autoDedupeJustOne(g) {
  const normMap = {};
  for (const [pid, raw] of Object.entries(g.clues)) {
    const key = String(raw || "").trim().toLowerCase();
    if (!normMap[key]) normMap[key] = [];
    normMap[key].push(pid);
  }
  const dupIds = [];
  Object.values(normMap).forEach((pids) => {
    if (pids.length > 1) dupIds.push(...pids);
  });
  g.cancelledIds = dupIds;
}

function resolveFakeArtistVote(g) {
  const counts = {};
  Object.values(g.votes).forEach((tid) => { counts[tid] = (counts[tid] || 0) + 1; });
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const topId = sorted.length ? sorted[0][0] : null;
  g.winner = topId === g.fakerId ? "artists" : "faker";
  g.phase = "ended";
}

// ==================== 3. 按身份防作弊裁剪序列化 ====================
const AVALON_EVIL_ROLES = new Set(["morgana", "assassin", "mordred", "oberon", "minion"]);
const AVALON_ROLE_NAMES = {
  merlin: "梅林（蓝方·先知）",
  percival: "派西维尔（蓝方·护卫）",
  loyal: "亚瑟忠臣（蓝方）",
  morgana: "莫甘娜（红方·伪装梅林）",
  assassin: "刺客（红方·终局刺杀）",
  mordred: "莫德雷德（红方·梅林不可见）",
  oberon: "奥伯伦（红方·孤狼）",
  minion: "红方爪牙",
};

function getAvalonVision(room, g, viewerId) {
  if (!viewerId || !g.roles[viewerId]) return [];
  const myRole = g.roles[viewerId];
  const sees = [];
  for (const pid of g.playerOrder) {
    if (pid === viewerId) continue;
    const r = g.roles[pid];
    if (myRole === "merlin" && AVALON_EVIL_ROLES.has(r) && r !== "mordred") {
      sees.push({ id: pid, label: "邪恶阵营（红方）" });
    } else if (myRole === "percival" && (r === "merlin" || r === "morgana")) {
      sees.push({ id: pid, label: "疑似梅林 / 莫甘娜" });
    } else if (AVALON_EVIL_ROLES.has(myRole) && myRole !== "oberon" && AVALON_EVIL_ROLES.has(r) && r !== "oberon") {
      sees.push({ id: pid, label: "红方队友" });
    }
  }
  return sees;
}

function serializeGameForViewer(room, viewerId, isScreen = false) {
  const g = room.activeGame;
  if (!g) return null;
  const players = getSeatedPlayers(room).map((p) => ({
    id: p.id, name: p.name, avatar: p.avatar, seat: p.seat, isHost: p.id === room.hostPlayerId,
  }));

  const viewer = isScreen ? null : viewerId;

  if (g.type === "undercover") {
    const ended = g.phase === "ended";
    return {
      id: g.id, type: g.type, version: g.version, round: g.round, phase: g.phase,
      players,
      aliveIds: g.aliveIds,
      readyIds: g.readyIds,
      startPlayerId: g.startPlayerId,
      votedIds: Object.keys(g.votes),
      myVote: viewer ? (g.votes[viewer] || null) : null,
      myWord: viewer ? (g.words[viewer] || null) : null,
      myRole: viewer && ended ? g.roles[viewer] : (viewer && g.roles[viewer] === "blank" ? "blank" : null),
      lastEliminated: g.lastEliminated,
      winner: g.winner,
      revealAll: ended ? { civWord: g.civWord, spyWord: g.spyWord, roles: g.roles, words: g.words } : null,
    };
  }

  if (g.type === "avalon") {
    const ended = g.phase === "ended";
    const myRole = viewer ? g.roles[viewer] : null;
    return {
      id: g.id, type: g.type, version: g.version, phase: g.phase,
      players,
      playerOrder: g.playerOrder,
      leaderId: g.playerOrder[g.leaderIdx],
      questIdx: g.questIdx,
      needSize: g.questSizes[g.questIdx],
      questSizes: g.questSizes,
      questResults: g.questResults,
      rejectCount: g.rejectCount,
      readyIds: g.readyIds,
      proposedTeam: g.proposedTeam,
      votedIds: Object.keys(g.teamVotes),
      myTeamVote: viewer ? (g.teamVotes[viewer] || null) : null,
      lastVoteReveal: g.lastVoteReveal,
      questSubmittedIds: Object.keys(g.questCards),
      myQuestCard: viewer ? (g.questCards[viewer] || null) : null,
      lastQuestReveal: g.lastQuestReveal,
      myRole,
      myRoleName: myRole ? AVALON_ROLE_NAMES[myRole] : null,
      myIsEvil: myRole ? AVALON_EVIL_ROLES.has(myRole) : false,
      myVision: getAvalonVision(room, g, viewer),
      assassinatedId: g.assassinatedId,
      winner: g.winner,
      winReason: g.winReason,
      revealAll: ended ? { roles: g.roles, roleNames: AVALON_ROLE_NAMES } : null,
    };
  }

  if (g.type === "taboo") {
    // 关键防作弊：绝不下发 viewer 自己的禁词！
    const visibleWords = {};
    for (const [pid, w] of Object.entries(g.words)) {
      visibleWords[pid] = viewer && pid === viewer ? null : (isScreen ? "🔒 手机查看" : w);
    }
    return {
      id: g.id, type: g.type, version: g.version, phase: g.phase,
      players,
      visibleWords,
      strikes: g.strikes,
      logs: g.logs,
    };
  }

  if (g.type === "justone") {
    const guesserId = g.order[g.guesserIdx];
    const isGuesser = viewer === guesserId;
    const hideSecret = isGuesser || (isScreen && g.phase !== "result");
    const showClues = g.phase === "dedupe" || g.phase === "guess" || g.phase === "result";
    const visibleClues = {};
    if (showClues) {
      for (const [pid, c] of Object.entries(g.clues)) {
        if (g.phase === "guess" && g.cancelledIds.includes(pid)) continue;
        visibleClues[pid] = c;
      }
    }
    return {
      id: g.id, type: g.type, version: g.version, round: g.round, score: g.score, phase: g.phase,
      players,
      guesserId,
      isGuesser,
      secretWord: hideSecret ? null : g.secretWord,
      submittedIds: Object.keys(g.clues),
      myClue: viewer ? (g.clues[viewer] || "") : "",
      visibleClues,
      cancelledIds: g.cancelledIds,
      lastResult: g.lastResult,
    };
  }

  if (g.type === "fakeartist") {
    const ended = g.phase === "ended";
    const isFaker = viewer === g.fakerId;
    return {
      id: g.id, type: g.type, version: g.version, phase: g.phase,
      players,
      category: g.category,
      myWord: viewer ? (isFaker ? "？（你是假面艺术家）" : g.word) : (ended ? g.word : null),
      isFaker: viewer ? isFaker : false,
      currentDrawerId: g.phase === "draw" ? g.order[g.turnIdx % g.order.length] : null,
      turnIdx: g.turnIdx,
      totalTurns: g.totalTurns,
      colors: g.colors,
      strokes: g.strokes,
      votedIds: Object.keys(g.votes),
      myVote: viewer ? (g.votes[viewer] || null) : null,
      winner: g.winner,
      revealAll: ended ? { word: g.word, fakerId: g.fakerId, votes: g.votes } : null,
    };
  }

  return null;
}

module.exports = {
  startGame,
  handleGameAction,
  serializeGameForViewer,
};
