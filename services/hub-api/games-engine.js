const crypto = require("crypto");
const extraGames = require("./extra-games-engine");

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

const WW_ROLE_NAMES = {
  wolf: "狼人",
  seer: "预言家",
  witch: "女巫",
  guard: "守卫",
  hunter: "猎人",
  villager: "村民",
};
const WW_GOD_ROLES = new Set(["seer", "witch", "guard", "hunter"]);

function buildWerewolfRoles(n, options = {}) {
  // 默认 6 人局：2狼 + 预言家 + 女巫 + 2民（可勾选加守卫/猎人替换村民）
  const wolfCount = n >= 8 ? 3 : (n >= 5 ? 2 : 1);
  const roles = Array(wolfCount).fill("wolf");
  roles.push("seer");
  if (n >= 5) roles.push("witch");
  if (options.withGuard && roles.length < n) roles.push("guard");
  if ((options.withHunter || n >= 7) && roles.length < n) roles.push("hunter");
  if (n >= 10 && !roles.includes("guard") && roles.length < n) roles.push("guard");
  while (roles.length < n) roles.push("villager");
  return shuffle(roles);
}

function nextWerewolfNightPhase(g, afterPhase) {
  const hasAliveRole = (r) => g.aliveIds.some((id) => g.roles[id] === r);
  const order = ["night_wolf", "night_guard", "night_seer", "night_witch"];
  const startIdx = afterPhase ? order.indexOf(afterPhase) + 1 : 0;
  for (let i = startIdx; i < order.length; i++) {
    const ph = order[i];
    if (ph === "night_wolf" && hasAliveRole("wolf")) return ph;
    if (ph === "night_guard" && hasAliveRole("guard")) return ph;
    if (ph === "night_seer" && hasAliveRole("seer")) return ph;
    if (ph === "night_witch" && hasAliveRole("witch")) return ph;
  }
  return "day_resolve";
}

function checkWerewolfWinner(g) {
  const aliveWolves = g.aliveIds.filter((id) => g.roles[id] === "wolf").length;
  const aliveGods = g.aliveIds.filter((id) => WW_GOD_ROLES.has(g.roles[id])).length;
  const aliveVillagers = g.aliveIds.filter((id) => g.roles[id] === "villager").length;
  const hasGodsInGame = Object.values(g.roles).some((r) => WW_GOD_ROLES.has(r));
  const hasVillagersInGame = Object.values(g.roles).some((r) => r === "villager");

  if (aliveWolves === 0) return { winner: "good", reason: "所有狼人已被放逐，好人阵营获胜！" };
  // 屠边规则：神职全灭 或 村民全灭即狼人胜
  if (hasGodsInGame && aliveGods === 0) return { winner: "wolf", reason: "神职已全部出局（屠神），狼人阵营获胜！" };
  if (hasVillagersInGame && aliveVillagers === 0) return { winner: "wolf", reason: "村民已全部出局（屠民），狼人阵营获胜！" };
  if (aliveWolves >= g.aliveIds.length - aliveWolves) return { winner: "wolf", reason: "狼人人数已占优，狼人阵营获胜！" };
  return null;
}

function resolveWerewolfNight(room, g) {
  const deaths = [];
  const poisoned = new Set();
  const wolfTarget = g.nightActions.wolfTarget;
  const guardTarget = g.nightActions.guardTarget;
  const witchHeal = g.nightActions.witchHeal;
  const witchPoison = g.nightActions.witchPoison;

  // 同守同救奶穿规则
  if (wolfTarget && g.aliveIds.includes(wolfTarget)) {
    const guarded = guardTarget === wolfTarget;
    const healed = witchHeal && wolfTarget === g.nightActions.wolfTarget;
    if (guarded && healed) {
      deaths.push(wolfTarget); // 奶穿死亡
    } else if (!guarded && !healed) {
      deaths.push(wolfTarget);
    }
  }
  if (witchPoison && g.aliveIds.includes(witchPoison) && !deaths.includes(witchPoison)) {
    deaths.push(witchPoison);
    poisoned.add(witchPoison);
  }

  g.lastGuardTarget = guardTarget || null;
  g.aliveIds = g.aliveIds.filter((id) => !deaths.includes(id));
  g.lastNightDeaths = deaths.map((id) => ({ id, name: room.players[id]?.name || "", seat: room.players[id]?.seat }));

  // 检查是否触发猎人开枪（被刀且非被毒）
  const deadHunter = deaths.find((id) => g.roles[id] === "hunter" && !poisoned.has(id));
  const win = checkWerewolfWinner(g);
  if (win) {
    g.phase = "ended";
    g.winner = win.winner;
    g.winReason = win.reason;
    return;
  }
  if (deadHunter) {
    g.pendingHunterId = deadHunter;
    g.hunterNextPhase = "day_speak";
    g.phase = "hunter_shoot";
    return;
  }
  const aliveOrdered = g.aliveIds;
  g.speakStartId = aliveOrdered.length ? aliveOrdered[Math.floor(Math.random() * aliveOrdered.length)] : null;
  g.phase = "day_speak";
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ==================== 德州扑克牌型评估器 (7选5) ====================
const HOLDEM_SUITS = ["♠", "♥", "♣", "♦"];
const HOLDEM_RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
const RANK_LABELS = { 11: "J", 12: "Q", 13: "K", 14: "A" };
const HAND_NAMES = [
  "高牌", "一对", "两对", "三条", "顺子", "同花", "葫芦", "四条", "同花顺", "皇家同花顺",
];

function makeDeck() {
  const d = [];
  for (const s of HOLDEM_SUITS) {
    for (const r of HOLDEM_RANKS) {
      d.push({ r, s, label: (RANK_LABELS[r] || String(r)) + s });
    }
  }
  return shuffle(d);
}

function eval5(cards) {
  const ranks = cards.map((c) => c.r).sort((a, b) => b - a);
  const flush = cards.every((c) => c.s === cards[0].s);
  const counts = {};
  ranks.forEach((r) => { counts[r] = (counts[r] || 0) + 1; });
  const groups = Object.entries(counts)
    .map(([r, cnt]) => ({ r: Number(r), cnt }))
    .sort((a, b) => b.cnt - a.cnt || b.r - a.r);

  let straightHigh = 0;
  const uniq = [...new Set(ranks)];
  if (uniq.length === 5) {
    if (uniq[0] - uniq[4] === 4) straightHigh = uniq[0];
    else if (uniq[0] === 14 && uniq[1] === 5 && uniq[4] === 2) straightHigh = 5;
  }

  let cat = 0;
  let tie = groups.map((g) => g.r);
  if (flush && straightHigh) {
    cat = straightHigh === 14 ? 9 : 8;
    tie = [straightHigh];
  } else if (groups[0].cnt === 4) {
    cat = 7;
  } else if (groups[0].cnt === 3 && groups[1].cnt === 2) {
    cat = 6;
  } else if (flush) {
    cat = 5;
    tie = ranks;
  } else if (straightHigh) {
    cat = 4;
    tie = [straightHigh];
  } else if (groups[0].cnt === 3) {
    cat = 3;
  } else if (groups[0].cnt === 2 && groups[1].cnt === 2) {
    cat = 2;
  } else if (groups[0].cnt === 2) {
    cat = 1;
  } else {
    cat = 0;
    tie = ranks;
  }
  const paddedTie = [...tie, 0, 0, 0, 0, 0].slice(0, 5);
  const score = [cat, ...paddedTie].reduce((acc, v) => acc * 16 + v, 0);
  return { cat, name: HAND_NAMES[cat], score };
}

function evalBest7(cards) {
  let best = null;
  const n = cards.length;
  for (let a = 0; a < n; a++) {
    for (let b = a + 1; b < n; b++) {
      for (let c = b + 1; c < n; c++) {
        for (let d = c + 1; d < n; d++) {
          for (let e = d + 1; e < n; e++) {
            const res = eval5([cards[a], cards[b], cards[c], cards[d], cards[e]]);
            if (!best || res.score > best.score) best = res;
          }
        }
      }
    }
  }
  return best || { cat: 0, name: "高牌", score: 0 };
}

function dealHoldemHand(g, room) {
  const activeOrder = g.order.filter((pid) => (g.stacks[pid] || 0) > 0);
  if (activeOrder.length < 2) {
    g.order.forEach((pid) => { g.stacks[pid] = g.buyIn; });
  }
  const deck = makeDeck();
  g.deck = deck;
  g.community = [];
  g.hands = {};
  g.bets = {};
  g.folded = [];
  g.acted = [];
  g.pot = 0;
  g.currentBet = 0;
  g.phase = "preflop";
  g.winners = [];
  g.lastLog = "新一手发牌开始";

  const n = g.order.length;
  g.order.forEach((pid) => {
    g.hands[pid] = [deck.pop(), deck.pop()];
    g.bets[pid] = 0;
  });

  const sbIdx = (g.dealerIdx + 1) % n;
  const bbIdx = (g.dealerIdx + 2) % n;
  const postBlind = (pid, amt) => {
    const pay = Math.min(g.stacks[pid], amt);
    g.stacks[pid] -= pay;
    g.bets[pid] += pay;
    g.pot += pay;
    if (g.bets[pid] > g.currentBet) g.currentBet = g.bets[pid];
  };
  postBlind(g.order[sbIdx], g.sb);
  postBlind(g.order[bbIdx], g.bb);
  g.turnIdx = (bbIdx + 1) % n;
  if (n === 2) g.turnIdx = sbIdx;
}

function advanceHoldemTurn(g, room) {
  const alive = g.order.filter((pid) => !g.folded.includes(pid));
  if (alive.length <= 1) {
    const winId = alive[0];
    g.stacks[winId] += g.pot;
    g.winners = [{ id: winId, name: room.players[winId]?.name || "", handName: "其余玩家弃牌", won: g.pot }];
    g.phase = "showdown";
    return;
  }

  const canAct = alive.filter((pid) => g.stacks[pid] > 0);
  const allMatched = canAct.every((pid) => g.acted.includes(pid) && g.bets[pid] === g.currentBet);
  if (allMatched || canAct.length === 0) {
    // 进入下一条街
    g.order.forEach((pid) => { g.bets[pid] = 0; });
    g.currentBet = 0;
    g.acted = [];
    if (g.phase === "preflop") {
      g.community.push(g.deck.pop(), g.deck.pop(), g.deck.pop());
      g.phase = "flop";
    } else if (g.phase === "flop") {
      g.community.push(g.deck.pop());
      g.phase = "turn";
    } else if (g.phase === "turn") {
      g.community.push(g.deck.pop());
      g.phase = "river";
    } else if (g.phase === "river") {
      resolveHoldemShowdown(g, room);
      return;
    }
    if (canAct.length <= 1) {
      while (g.community.length < 5) g.community.push(g.deck.pop());
      resolveHoldemShowdown(g, room);
      return;
    }
    // 翻牌后从庄家左手边第一个未弃牌且有筹码的人开始
    const n = g.order.length;
    for (let k = 1; k <= n; k++) {
      const idx = (g.dealerIdx + k) % n;
      const pid = g.order[idx];
      if (!g.folded.includes(pid) && g.stacks[pid] > 0) {
        g.turnIdx = idx;
        return;
      }
    }
    return;
  }

  const n = g.order.length;
  for (let k = 1; k <= n; k++) {
    const idx = (g.turnIdx + k) % n;
    const pid = g.order[idx];
    if (!g.folded.includes(pid) && g.stacks[pid] > 0) {
      g.turnIdx = idx;
      return;
    }
  }
}

function resolveHoldemShowdown(g, room) {
  const alive = g.order.filter((pid) => !g.folded.includes(pid));
  const evals = alive.map((pid) => ({
    id: pid,
    name: room.players[pid]?.name || "",
    res: evalBest7([...g.hands[pid], ...g.community]),
  }));
  evals.sort((a, b) => b.res.score - a.res.score);
  const topScore = evals[0].res.score;
  const topWinners = evals.filter((e) => e.res.score === topScore);
  const share = Math.floor(g.pot / topWinners.length);
  topWinners.forEach((w) => { g.stacks[w.id] += share; });
  g.winners = topWinners.map((w) => ({ id: w.id, name: w.name, handName: w.res.name, won: share }));
  g.phase = "showdown";
}

const ONUW_ROLE_NAMES = {
  wolf: "狼人",
  seer: "预言家",
  robber: "强盗",
  troublemaker: "捣蛋鬼",
  insomniac: "失眠者",
  villager: "村民",
};

function buildOnuwDeck(n) {
  // 总牌数 = n + 3（桌面中央留 3 张底牌）
  const base = ["wolf", "wolf", "seer", "robber", "troublemaker", "insomniac"];
  while (base.length < n + 3) base.push("villager");
  return shuffle(base.slice(0, n + 3));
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

  if (gameType === "wits" || gameType === "crown") return extraGames.startExtraGame(room, players, gameType, options);

  if (gameType === "werewolf") {
    if (n < 4 || n > 10) throw new Error("狼人杀需要 4~10 名真人玩家加入房间（推荐 6~8 人）");
    const shuffled = buildWerewolfRoles(n, options);
    const roles = {};
    players.forEach((p, i) => { roles[p.id] = shuffled[i]; });

    room.activeGame = {
      id: crypto.randomBytes(4).toString("hex"),
      type: "werewolf",
      version: 1,
      day: 1,
      phase: "deal", // deal | night_wolf | night_guard | night_seer | night_witch | day_speak | day_vote | day_reveal | hunter_shoot | ended
      roles,
      aliveIds: players.map((p) => p.id),
      readyIds: [],
      witchHealUsed: false,
      witchPoisonUsed: false,
      lastGuardTarget: null,
      seerChecks: {}, // { targetId: 'wolf' | 'good' }
      nightActions: { wolfVotes: {}, wolfTarget: null, guardTarget: null, seerTarget: null, witchHeal: false, witchPoison: null },
      lastNightDeaths: [],
      speakStartId: null,
      dayVotes: {},
      lastVoteReveal: null,
      pendingHunterId: null,
      hunterNextPhase: null,
      winner: null,
      winReason: "",
    };
    return room.activeGame;
  }

  if (gameType === "undercover") {
    if (n < 3) throw new Error("谁是卧底至少需要 3 名真人玩家加入房间");
    const prev = room.lastUndercover || {};

    // 每局开局自动打乱座位顺序（确保发言顺序每局新鲜）
    if (options.shuffleSeats !== false && n >= 2) {
      const seatNums = shuffle(players.map((_, i) => i + 1));
      players.forEach((p, i) => {
        if (room.players[p.id]) room.players[p.id].seat = seatNums[i];
        p.seat = seatNums[i];
      });
      players.sort((a, b) => (a.seat || 99) - (b.seat || 99));
    }

    // 避免连续两局抽到同一组词
    const pairPool = UNDERCOVER_PAIRS.filter((pr) => `${pr[0]}|${pr[1]}` !== prev.pairKey);
    const pair = (pairPool.length ? pairPool : UNDERCOVER_PAIRS)[Math.floor(Math.random() * (pairPool.length || UNDERCOVER_PAIRS.length))];
    const [civWord, spyWord] = Math.random() < 0.5 ? pair : [pair[1], pair[0]];
    const spyCount = Math.min(Math.max(1, Number(options.spyCount) || (n >= 7 ? 2 : 1)), Math.floor((n - 1) / 2));
    const blankCount = options.includeBlank && n >= 5 ? 1 : 0;

    const rolesPool = [
      ...Array(spyCount).fill("spy"),
      ...Array(blankCount).fill("blank"),
      ...Array(n - spyCount - blankCount).fill("civ"),
    ];
    // 强制避免连续两局卧底完全是同一个人
    const prevSpyKey = Array.isArray(prev.spyIds) ? [...prev.spyIds].sort().join(",") : "";
    let shuffledRoles = shuffle(rolesPool);
    for (let attempt = 0; attempt < 16; attempt++) {
      const curSpies = players.filter((_, i) => shuffledRoles[i] === "spy").map((p) => p.id).sort().join(",");
      if (!prevSpyKey || curSpies !== prevSpyKey) break;
      shuffledRoles = shuffle(rolesPool);
    }

    const roles = {};
    const words = {};
    players.forEach((p, i) => {
      roles[p.id] = shuffledRoles[i];
      words[p.id] = shuffledRoles[i] === "civ" ? civWord : shuffledRoles[i] === "spy" ? spyWord : "（你是白板）";
    });

    // 首发发言人避免连续两局是同一个人
    const startCands = players.filter((p) => p.id !== prev.startPlayerId);
    const startPl = (startCands.length ? startCands : players)[Math.floor(Math.random() * (startCands.length || players.length))];
    room.lastUndercover = {
      spyIds: players.filter((p) => roles[p.id] === "spy").map((p) => p.id),
      startPlayerId: startPl.id,
      pairKey: `${pair[0]}|${pair[1]}`,
    };

    if (room.activeGame?.type === "undercover" && room.activeGame.phase === "ended" && !options.force && Date.now() < (room.activeGame.canRestartAt || 0)) {
      const waitSec = Math.ceil((room.activeGame.canRestartAt - Date.now()) / 1000);
      throw new Error(`结算展示中，请等待 ${waitSec} 秒后再开下一局`);
    }
    room.activeGame = {
      id: crypto.randomBytes(4).toString("hex"),
      type: "undercover",
      version: 1,
      round: 1,
      phase: "deal", // deal | speak | vote | spy_guess | reveal | ended
      phaseEndsAt: Date.now() + 30000,
      civWord,
      spyWord,
      roles,
      words,
      aliveIds: players.map((p) => p.id),
      readyIds: [],
      startPlayerId: startPl.id,
      votes: {},
      lastEliminated: null,
      pendingSpyId: null,
      winner: null,
      winReason: "",
      endedAt: null,
      canRestartAt: null,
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

  if (gameType === "onuw") {
    if (n < 3 || n > 8) throw new Error("一夜终极狼人（极速版）需要 3~8 名真人玩家");
    const deck = buildOnuwDeck(n);
    const initialRoles = {};
    const finalRoles = {};
    players.forEach((p, i) => {
      initialRoles[p.id] = deck[i];
      finalRoles[p.id] = deck[i];
    });
    const centerCards = deck.slice(n, n + 3);
    room.activeGame = {
      id: crypto.randomBytes(4).toString("hex"),
      type: "onuw",
      version: 1,
      phase: "night", // night | discuss | vote | ended
      order: players.map((p) => p.id),
      initialRoles,
      finalRoles,
      centerCards,
      actedIds: [],
      privateLogs: {}, // { pid: string[] }
      votes: {},
      eliminatedIds: [],
      winner: null,
      winReason: "",
    };
    return room.activeGame;
  }

  if (gameType === "holdem") {
    if (n < 2 || n > 8) throw new Error("德州扑克需要 2~8 名真人玩家加入房间");
    const buyIn = Math.max(100, Number(options.buyIn) || 1000);
    const stacks = {};
    players.forEach((p) => { stacks[p.id] = buyIn; });
    const g = {
      id: crypto.randomBytes(4).toString("hex"),
      type: "holdem",
      version: 1,
      handNo: 1,
      buyIn,
      sb: 10,
      bb: 20,
      order: players.map((p) => p.id),
      dealerIdx: 0,
      stacks,
      deck: [],
      community: [],
      hands: {},
      bets: {},
      folded: [],
      acted: [],
      pot: 0,
      currentBet: 0,
      turnIdx: 0,
      phase: "preflop",
      winners: [],
      lastLog: "",
    };
    dealHoldemHand(g, room);
    room.activeGame = g;
    return g;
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

  if (g.type === "wits" || g.type === "crown") return extraGames.handleExtraAction(room, g, actor, payload);

  // ---------- 狼人杀 ----------
  if (g.type === "werewolf") {
    if (action === "ready" && g.phase === "deal") {
      if (!g.readyIds.includes(actor.id)) g.readyIds.push(actor.id);
      if (g.readyIds.length >= g.aliveIds.length) {
        g.phase = nextWerewolfNightPhase(g, null);
      }
    } else if (action === "force_night" && g.phase === "deal") {
      g.phase = nextWerewolfNightPhase(g, null);
    } else if (action === "wolf_kill" && g.phase === "night_wolf") {
      if (g.roles[actor.id] !== "wolf" || !g.aliveIds.includes(actor.id)) throw new Error("只有存活狼人可以刀人");
      const tid = payload.targetId;
      if (!g.aliveIds.includes(tid)) throw new Error("请选择存活目标");
      g.nightActions.wolfVotes[actor.id] = tid;
      if (payload.confirm) {
        g.nightActions.wolfTarget = tid;
        const nxt = nextWerewolfNightPhase(g, "night_wolf");
        if (nxt === "day_resolve") resolveWerewolfNight(room, g);
        else g.phase = nxt;
      }
    } else if (action === "guard_protect" && g.phase === "night_guard") {
      if (g.roles[actor.id] !== "guard" || !g.aliveIds.includes(actor.id)) throw new Error("只有存活守卫可以守护");
      const tid = payload.targetId || null;
      if (tid && tid === g.lastGuardTarget) throw new Error("不能连续两晚守护同一名玩家");
      g.nightActions.guardTarget = tid;
      const nxt = nextWerewolfNightPhase(g, "night_guard");
      if (nxt === "day_resolve") resolveWerewolfNight(room, g);
      else g.phase = nxt;
    } else if (action === "seer_check" && g.phase === "night_seer") {
      if (g.roles[actor.id] !== "seer" || !g.aliveIds.includes(actor.id)) throw new Error("只有存活预言家可以验牌");
      const tid = payload.targetId;
      if (!g.aliveIds.includes(tid) || tid === actor.id) throw new Error("请选择其他存活玩家");
      g.nightActions.seerTarget = tid;
      g.seerChecks[tid] = g.roles[tid] === "wolf" ? "wolf" : "good";
    } else if (action === "seer_done" && g.phase === "night_seer") {
      const nxt = nextWerewolfNightPhase(g, "night_seer");
      if (nxt === "day_resolve") resolveWerewolfNight(room, g);
      else g.phase = nxt;
    } else if (action === "witch_act" && g.phase === "night_witch") {
      if (g.roles[actor.id] !== "witch" || !g.aliveIds.includes(actor.id)) throw new Error("只有存活女巫可以用药");
      const { mode, targetId } = payload; // 'heal' | 'poison' | 'skip'
      if (mode === "heal") {
        if (g.witchHealUsed) throw new Error("解药已用完");
        if (!g.nightActions.wolfTarget) throw new Error("今晚无人被刀");
        if (g.nightActions.wolfTarget === actor.id && g.day > 1) throw new Error("规则设定：女巫仅第一晚可自救");
        g.witchHealUsed = true;
        g.nightActions.witchHeal = true;
      } else if (mode === "poison") {
        if (g.witchPoisonUsed) throw new Error("毒药已用完");
        if (!g.aliveIds.includes(targetId)) throw new Error("请选择有效的存活玩家");
        g.witchPoisonUsed = true;
        g.nightActions.witchPoison = targetId;
      }
      resolveWerewolfNight(room, g);
    } else if (action === "to_vote" && g.phase === "day_speak") {
      g.phase = "day_vote";
      g.dayVotes = {};
    } else if (action === "vote" && g.phase === "day_vote") {
      if (!g.aliveIds.includes(actor.id)) throw new Error("你已出局，无法投票");
      const tid = payload.targetId;
      if (tid !== "skip" && !g.aliveIds.includes(tid)) throw new Error("请选择有效目标");
      g.dayVotes[actor.id] = tid;
      if (Object.keys(g.dayVotes).length >= g.aliveIds.length) {
        resolveWerewolfDayVote(room, g);
      }
    } else if (action === "force_reveal" && g.phase === "day_vote") {
      resolveWerewolfDayVote(room, g);
    } else if (action === "next_night" && g.phase === "day_reveal") {
      g.day += 1;
      g.nightActions = { wolfVotes: {}, wolfTarget: null, guardTarget: null, seerTarget: null, witchHeal: false, witchPoison: null };
      g.phase = nextWerewolfNightPhase(g, null);
    } else if (action === "hunter_shoot" && g.phase === "hunter_shoot") {
      if (actor.id !== g.pendingHunterId && actor.id !== room.hostPlayerId) throw new Error("只有触发技能的猎人可以开枪");
      const tid = payload.targetId;
      if (tid && tid !== "skip" && g.aliveIds.includes(tid)) {
        g.aliveIds = g.aliveIds.filter((id) => id !== tid);
        g.lastVoteReveal = { ...(g.lastVoteReveal || {}), hunterShotName: room.players[tid]?.name || "" };
      }
      g.pendingHunterId = null;
      const win = checkWerewolfWinner(g);
      if (win) {
        g.phase = "ended";
        g.winner = win.winner;
        g.winReason = win.reason;
      } else if (g.hunterNextPhase === "next_night") {
        g.day += 1;
        g.nightActions = { wolfVotes: {}, wolfTarget: null, guardTarget: null, seerTarget: null, witchHeal: false, witchPoison: null };
        g.phase = nextWerewolfNightPhase(g, null);
      } else {
        g.speakStartId = g.aliveIds.length ? g.aliveIds[Math.floor(Math.random() * g.aliveIds.length)] : null;
        g.phase = "day_speak";
      }
    }
    g.version += 1;
    return g;
  }

  // ---------- 谁是卧底 ----------
  if (g.type === "undercover") {
    tickUndercoverTimers(room, g);
    if (action === "ready" && g.phase === "deal") {
      if (!g.readyIds.includes(actor.id)) g.readyIds.push(actor.id);
      if (g.readyIds.length >= g.aliveIds.length) {
        g.phase = "speak";
        g.phaseEndsAt = null;
      }
    } else if (action === "to_vote" && g.phase === "speak") {
      g.phase = "vote";
      g.votes = {};
      g.phaseEndsAt = Date.now() + 20000;
    } else if (action === "force_speak" && g.phase === "deal") {
      g.phase = "speak";
      g.phaseEndsAt = null;
    } else if (action === "vote" && g.phase === "vote") {
      if (!g.aliveIds.includes(actor.id)) throw new Error("你已出局，无法投票");
      const targetId = payload.targetId;
      if (targetId !== "skip" && (!g.aliveIds.includes(targetId) || targetId === actor.id)) {
        throw new Error("请选择有效的其他存活玩家");
      }
      g.votes[actor.id] = targetId;
      if (Object.keys(g.votes).length >= g.aliveIds.length) {
        resolveUndercoverVote(room, g);
      }
    } else if (action === "force_reveal" && g.phase === "vote") {
      resolveUndercoverVote(room, g);
    } else if (action === "blank_guess" && g.phase === "speak") {
      if (!g.aliveIds.includes(actor.id) || g.roles[actor.id] !== "blank") {
        throw new Error("只有存活的白板可以在发言阶段自爆猜词");
      }
      const guess = String(payload.guess || "").trim().toLowerCase();
      if (!guess) throw new Error("请输入你猜测的平民词");
      if (guess === String(g.civWord || "").trim().toLowerCase()) {
        g.phase = "ended";
        g.winner = "blank";
        g.winReason = `💥 白板 ${actor.name} 自爆精准猜中平民词「${g.civWord}」，逆天翻盘获胜！`;
        g.phaseEndsAt = null;
        g.endedAt = Date.now();
        g.canRestartAt = g.endedAt + 10000;
      } else {
        g.aliveIds = g.aliveIds.filter((id) => id !== actor.id);
        g.lastEliminated = { id: actor.id, name: actor.name, role: "blank", reason: `自爆猜「${payload.guess}」失败出局` };
        finalizeUndercoverAfterElim(g);
      }
    } else if (action === "spy_guess" && g.phase === "spy_guess") {
      if (actor.id !== g.pendingSpyId && actor.id !== room.hostPlayerId) {
        throw new Error("只有被投出的卧底可以进行临终自爆");
      }
      if (payload.giveUp) {
        g.pendingSpyId = null;
        finalizeUndercoverAfterElim(g);
      } else {
        const guess = String(payload.guess || "").trim().toLowerCase();
        if (!guess) throw new Error("请输入你猜测的平民词");
        g.pendingSpyId = null;
        if (guess === String(g.civWord || "").trim().toLowerCase()) {
          const sp = room.players[actor.id];
          g.phase = "ended";
          g.winner = "spy";
          g.winReason = `💥 卧底 ${sp?.name || ""} 临终自爆猜中平民词「${g.civWord}」，绝地翻盘获胜！`;
          g.phaseEndsAt = null;
          g.endedAt = Date.now();
          g.canRestartAt = g.endedAt + 10000;
        } else {
          if (g.lastEliminated) g.lastEliminated.reason = `临终自爆猜「${payload.guess}」失败`;
          finalizeUndercoverAfterElim(g);
        }
      }
    } else if (action === "next_round" && g.phase === "reveal") {
      g.round += 1;
      const aliveCands = g.aliveIds.filter((id) => id !== g.startPlayerId);
      const pool = aliveCands.length ? aliveCands : g.aliveIds;
      if (pool.length) g.startPlayerId = pool[Math.floor(Math.random() * pool.length)];
      g.phase = "speak";
      g.phaseEndsAt = null;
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

  // ---------- 一夜终极狼人（极速狼人杀） ----------
  if (g.type === "onuw") {
    if (action === "night_act" && g.phase === "night") {
      if (g.actedIds.includes(actor.id)) return g;
      const myInit = g.initialRoles[actor.id];
      const logs = [];
      if (myInit === "wolf") {
        const mates = g.order.filter((id) => id !== actor.id && g.initialRoles[id] === "wolf");
        if (mates.length) {
          logs.push(`你的狼队友：${mates.map((id) => `${room.players[id]?.seat}号${room.players[id]?.name}`).join("、")}`);
        } else if (payload.centerIdx !== undefined) {
          const ci = Math.max(0, Math.min(2, Number(payload.centerIdx) || 0));
          logs.push(`你是独狼！偷看中央第 ${ci + 1} 张底牌：${ONUW_ROLE_NAMES[g.centerCards[ci]]}`);
        } else {
          logs.push("你是场上唯一狼人！");
        }
      } else if (myInit === "seer") {
        if (payload.mode === "center") {
          const i1 = Math.max(0, Math.min(2, Number(payload.c1 ?? 0)));
          const i2 = Math.max(0, Math.min(2, Number(payload.c2 ?? 1)));
          logs.push(`查验中央牌：第${i1 + 1}张【${ONUW_ROLE_NAMES[g.centerCards[i1]]}】、第${i2 + 1}张【${ONUW_ROLE_NAMES[g.centerCards[i2]]}】`);
        } else if (payload.targetId && g.finalRoles[payload.targetId]) {
          const tp = room.players[payload.targetId];
          logs.push(`查验 ${tp?.seat}号${tp?.name}：当前身份为【${ONUW_ROLE_NAMES[g.finalRoles[payload.targetId]]}】`);
        }
      } else if (myInit === "robber") {
        const tid = payload.targetId;
        if (tid && tid !== actor.id && g.finalRoles[tid]) {
          const tmp = g.finalRoles[actor.id];
          g.finalRoles[actor.id] = g.finalRoles[tid];
          g.finalRoles[tid] = tmp;
          const tp = room.players[tid];
          logs.push(`你与 ${tp?.seat}号${tp?.name} 互换了底牌，你的新身份是【${ONUW_ROLE_NAMES[g.finalRoles[actor.id]]}】`);
        } else {
          logs.push("你选择不交换底牌。");
        }
      } else if (myInit === "troublemaker") {
        const t1 = payload.target1;
        const t2 = payload.target2;
        if (t1 && t2 && t1 !== t2 && t1 !== actor.id && t2 !== actor.id && g.finalRoles[t1] && g.finalRoles[t2]) {
          const tmp = g.finalRoles[t1];
          g.finalRoles[t1] = g.finalRoles[t2];
          g.finalRoles[t2] = tmp;
          logs.push(`你秘密互换了 ${room.players[t1]?.seat}号 与 ${room.players[t2]?.seat}号 的底牌！`);
        } else {
          logs.push("你选择不捣乱。");
        }
      } else if (myInit === "insomniac") {
        logs.push(`天亮前你醒来查看底牌：你的最终身份是【${ONUW_ROLE_NAMES[g.finalRoles[actor.id]]}】`);
      } else {
        logs.push("你是村民，安心等待天亮讨论！");
      }
      g.privateLogs[actor.id] = logs;
      g.actedIds.push(actor.id);
      if (g.actedIds.length >= g.order.length) {
        g.phase = "discuss";
      }
    } else if (action === "to_discuss" && g.phase === "night") {
      g.phase = "discuss";
    } else if (action === "to_vote" && g.phase === "discuss") {
      g.phase = "vote";
      g.votes = {};
    } else if (action === "vote" && g.phase === "vote") {
      const tid = payload.targetId;
      if (!g.order.includes(tid) || tid === actor.id) throw new Error("请投票给其他玩家");
      g.votes[actor.id] = tid;
      if (Object.keys(g.votes).length >= g.order.length) {
        resolveOnuwVote(room, g);
      }
    } else if (action === "force_reveal" && g.phase === "vote") {
      resolveOnuwVote(room, g);
    }
    g.version += 1;
    return g;
  }

  // ---------- 德州扑克 ----------
  if (g.type === "onuw") {
    const ended = g.phase === "ended";
    const myInit = viewer ? g.initialRoles[viewer] : null;
    const wolfMates = myInit === "wolf" ? g.order.filter((id) => id !== viewer && g.initialRoles[id] === "wolf") : [];
    return {
      id: g.id, type: g.type, version: g.version, phase: g.phase,
      players,
      actedIds: g.actedIds,
      myInitialRole: myInit,
      myInitialRoleName: myInit ? ONUW_ROLE_NAMES[myInit] : null,
      wolfMates,
      myLogs: viewer ? (g.privateLogs[viewer] || []) : [],
      votedIds: Object.keys(g.votes),
      myVote: viewer ? (g.votes[viewer] || null) : null,
      eliminatedIds: g.eliminatedIds,
      winner: g.winner,
      winReason: g.winReason,
      revealAll: ended ? {
        initialRoles: g.initialRoles,
        finalRoles: g.finalRoles,
        centerCards: g.centerCards,
        roleNames: ONUW_ROLE_NAMES,
        votes: g.votes,
      } : null,
    };
  }

  if (g.type === "holdem") {
    if (action === "next_hand" && g.phase === "showdown") {
      g.handNo += 1;
      g.dealerIdx = (g.dealerIdx + 1) % g.order.length;
      dealHoldemHand(g, room);
      g.version += 1;
      return g;
    }
    if (g.phase === "showdown") return g;
    const curId = g.order[g.turnIdx];
    if (actor.id !== curId) throw new Error("还没轮到你行动");

    const toCall = Math.max(0, g.currentBet - (g.bets[actor.id] || 0));
    if (action === "fold") {
      g.folded.push(actor.id);
      g.lastLog = `${actor.name} 弃牌`;
    } else if (action === "call") {
      const pay = Math.min(g.stacks[actor.id], toCall);
      g.stacks[actor.id] -= pay;
      g.bets[actor.id] += pay;
      g.pot += pay;
      if (!g.acted.includes(actor.id)) g.acted.push(actor.id);
      g.lastLog = pay === 0 ? `${actor.name} 过牌` : `${actor.name} 跟注 ${pay}`;
    } else if (action === "raise") {
      const extra = Math.max(g.bb, Number(payload.amount) || g.bb * 2);
      const totalNeed = toCall + extra;
      const pay = Math.min(g.stacks[actor.id], totalNeed);
      g.stacks[actor.id] -= pay;
      g.bets[actor.id] += pay;
      g.pot += pay;
      if (g.bets[actor.id] > g.currentBet) {
        g.currentBet = g.bets[actor.id];
        g.acted = [actor.id];
      } else if (!g.acted.includes(actor.id)) {
        g.acted.push(actor.id);
      }
      g.lastLog = `${actor.name} 加注至 ${g.bets[actor.id]}`;
    } else if (action === "allin") {
      const pay = g.stacks[actor.id];
      g.stacks[actor.id] = 0;
      g.bets[actor.id] += pay;
      g.pot += pay;
      if (g.bets[actor.id] > g.currentBet) {
        g.currentBet = g.bets[actor.id];
        g.acted = [actor.id];
      } else if (!g.acted.includes(actor.id)) {
        g.acted.push(actor.id);
      }
      g.lastLog = `${actor.name} All-In (${pay})！`;
    }
    advanceHoldemTurn(g, room);
    g.version += 1;
    return g;
  }

  return g;
}

function resolveOnuwVote(room, g) {
  const counts = {};
  Object.values(g.votes).forEach((tid) => { counts[tid] = (counts[tid] || 0) + 1; });
  const maxV = Math.max(0, ...Object.values(counts));
  const eliminated = maxV >= 2 ? Object.entries(counts).filter(([, c]) => c === maxV).map(([id]) => id) : [];
  g.eliminatedIds = eliminated;
  const anyWolfInPlayers = g.order.some((id) => g.finalRoles[id] === "wolf");
  const wolfDead = eliminated.some((id) => g.finalRoles[id] === "wolf");

  if (!anyWolfInPlayers) {
    if (eliminated.length === 0) {
      g.winner = "good";
      g.winReason = "全场无狼且全员平票无人出局，好人阵营获胜！";
    } else {
      g.winner = "wolf";
      g.winReason = "全场其实没有狼人，但大家冤枉投出了好人，失败！";
    }
  } else if (wolfDead) {
    g.winner = "good";
    g.winReason = "精准投出狼人！好人阵营极速获胜！";
  } else {
    g.winner = "wolf";
    g.winReason = "狼人成功躲过放逐！狼人阵营获胜！";
  }
  g.phase = "ended";
}

function resolveWerewolfDayVote(room, g) {
  const counts = {};
  Object.values(g.dayVotes).forEach((tid) => {
    if (tid && tid !== "skip") counts[tid] = (counts[tid] || 0) + 1;
  });
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  let eliminatedId = null;
  let isTie = false;
  if (sorted.length >= 2 && sorted[0][1] === sorted[1][1]) {
    isTie = true;
  } else if (sorted.length >= 1) {
    eliminatedId = sorted[0][0];
  }
  if (eliminatedId) {
    g.aliveIds = g.aliveIds.filter((id) => id !== eliminatedId);
  }
  g.lastVoteReveal = {
    counts,
    isTie,
    eliminatedId,
    eliminatedName: eliminatedId ? (room.players[eliminatedId]?.name || "") : null,
  };
  const win = checkWerewolfWinner(g);
  if (win) {
    g.phase = "ended";
    g.winner = win.winner;
    g.winReason = win.reason;
    return;
  }
  if (eliminatedId && g.roles[eliminatedId] === "hunter") {
    g.pendingHunterId = eliminatedId;
    g.hunterNextPhase = "next_night";
    g.phase = "hunter_shoot";
    return;
  }
  g.phase = "day_reveal";
}

function finalizeUndercoverAfterElim(g) {
  const aliveSpies = g.aliveIds.filter((id) => g.roles[id] === "spy").length;
  const aliveBlanks = g.aliveIds.filter((id) => g.roles[id] === "blank").length;
  const aliveCivs = g.aliveIds.filter((id) => g.roles[id] === "civ").length;

  g.phaseEndsAt = null;
  if (aliveSpies === 0 && aliveBlanks === 0) {
    g.phase = "ended";
    g.winner = "civ";
    g.winReason = "所有卧底与白板已被清除，平民阵营获胜！";
    g.endedAt = Date.now();
    g.canRestartAt = g.endedAt + 10000;
  } else if (g.aliveIds.length <= 2 || aliveCivs <= aliveSpies) {
    g.phase = "ended";
    g.winner = aliveSpies > 0 ? "spy" : "blank";
    g.winReason = aliveSpies > 0 ? "卧底成功潜伏至最后，卧底阵营获胜！" : "白板笑到最后，白板逆袭获胜！";
    g.endedAt = Date.now();
    g.canRestartAt = g.endedAt + 10000;
  } else {
    g.phase = "reveal";
  }
}

function tickUndercoverTimers(room, g) {
  if (!g || g.type !== "undercover" || !g.phaseEndsAt) return false;
  if (Date.now() < g.phaseEndsAt) return false;
  if (g.phase === "deal") {
    g.phase = "speak";
    g.phaseEndsAt = null;
    g.version += 1;
    return true;
  }
  if (g.phase === "vote") {
    resolveUndercoverVote(room, g);
    g.version += 1;
    return true;
  }
  if (g.phase === "spy_guess") {
    g.pendingSpyId = null;
    finalizeUndercoverAfterElim(g);
    g.version += 1;
    return true;
  }
  return false;
}

function resolveUndercoverVote(room, g) {
  const counts = {};
  Object.values(g.votes).forEach((tid) => {
    if (tid && tid !== "skip") counts[tid] = (counts[tid] || 0) + 1;
  });
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const isTie = sorted.length >= 2 && sorted[0][1] === sorted[1][1];
  const eliminatedId = (!isTie && sorted.length) ? sorted[0][0] : null;
  if (eliminatedId) {
    g.aliveIds = g.aliveIds.filter((id) => id !== eliminatedId);
    g.lastEliminated = {
      id: eliminatedId,
      name: room.players[eliminatedId]?.name || "",
      role: g.roles[eliminatedId],
      votes: counts,
    };
    // 卧底被投出局时触发 15 秒临终自爆猜平民词机会！
    if (g.roles[eliminatedId] === "spy") {
      g.pendingSpyId = eliminatedId;
      g.phase = "spy_guess";
      g.phaseEndsAt = Date.now() + 15000;
      return;
    }
  } else {
    g.lastEliminated = { id: null, name: isTie ? "平票平安轮" : "全员弃票", role: null, votes: counts };
  }
  finalizeUndercoverAfterElim(g);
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

  if (g.type === "wits" || g.type === "crown") return extraGames.serializeExtraGame(room, g, players, viewer, isScreen);

  if (g.type === "werewolf") {
    const ended = g.phase === "ended";
    const myRole = viewer ? g.roles[viewer] : null;
    const wolfTeammates = myRole === "wolf"
      ? Object.entries(g.roles).filter(([pid, r]) => r === "wolf" && pid !== viewer).map(([pid]) => pid)
      : [];
    const witchVictimId = (myRole === "witch" && g.phase === "night_witch" && !g.witchHealUsed)
      ? g.nightActions.wolfTarget
      : null;
    return {
      id: g.id, type: g.type, version: g.version, day: g.day, phase: g.phase,
      players,
      aliveIds: g.aliveIds,
      readyIds: g.readyIds,
      myRole,
      myRoleName: myRole ? WW_ROLE_NAMES[myRole] : null,
      wolfTeammates,
      wolfVotes: myRole === "wolf" ? g.nightActions.wolfVotes : {},
      lastGuardTarget: myRole === "guard" ? g.lastGuardTarget : null,
      seerChecks: myRole === "seer" ? g.seerChecks : {},
      seerCheckedThisNight: myRole === "seer" ? g.nightActions.seerTarget : null,
      witchHealUsed: myRole === "witch" ? g.witchHealUsed : false,
      witchPoisonUsed: myRole === "witch" ? g.witchPoisonUsed : false,
      witchVictimId,
      canWitchSelfSave: g.day === 1,
      lastNightDeaths: g.lastNightDeaths,
      speakStartId: g.speakStartId,
      votedIds: Object.keys(g.dayVotes),
      myVote: viewer ? (g.dayVotes[viewer] || null) : null,
      lastVoteReveal: g.lastVoteReveal,
      pendingHunterId: g.pendingHunterId,
      winner: g.winner,
      winReason: g.winReason,
      revealAll: ended ? { roles: g.roles, roleNames: WW_ROLE_NAMES } : null,
    };
  }

  if (g.type === "undercover") {
    tickUndercoverTimers(room, g);
    const ended = g.phase === "ended";
    return {
      id: g.id, type: g.type, version: g.version, round: g.round, phase: g.phase,
      phaseEndsAt: g.phaseEndsAt || null,
      serverNow: Date.now(),
      players,
      aliveIds: g.aliveIds,
      readyIds: g.readyIds,
      startPlayerId: g.startPlayerId,
      votedIds: Object.keys(g.votes),
      myVote: viewer ? (g.votes[viewer] || null) : null,
      myWord: viewer ? (g.words[viewer] || null) : null,
      myRole: viewer && ended ? g.roles[viewer] : (viewer && g.roles[viewer] === "blank" ? "blank" : null),
      lastEliminated: g.lastEliminated,
      pendingSpyId: g.pendingSpyId || null,
      winner: g.winner,
      winReason: g.winReason || "",
      canRestartAt: g.canRestartAt || null,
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

  if (g.type === "onuw") {
    const ended = g.phase === "ended";
    const myInit = viewer ? g.initialRoles[viewer] : null;
    const wolfMates = myInit === "wolf" ? g.order.filter((id) => id !== viewer && g.initialRoles[id] === "wolf") : [];
    return {
      id: g.id, type: g.type, version: g.version, phase: g.phase,
      players,
      actedIds: g.actedIds,
      myInitialRole: myInit,
      myInitialRoleName: myInit ? ONUW_ROLE_NAMES[myInit] : null,
      wolfMates,
      myLogs: viewer ? (g.privateLogs[viewer] || []) : [],
      votedIds: Object.keys(g.votes),
      myVote: viewer ? (g.votes[viewer] || null) : null,
      eliminatedIds: g.eliminatedIds,
      winner: g.winner,
      winReason: g.winReason,
      revealAll: ended ? {
        initialRoles: g.initialRoles,
        finalRoles: g.finalRoles,
        centerCards: g.centerCards,
        roleNames: ONUW_ROLE_NAMES,
        votes: g.votes,
      } : null,
    };
  }

  if (g.type === "holdem") {
    const showdown = g.phase === "showdown";
    const curId = showdown ? null : g.order[g.turnIdx];
    return {
      id: g.id, type: g.type, version: g.version, handNo: g.handNo, phase: g.phase,
      players,
      buyIn: g.buyIn,
      sb: g.sb,
      bb: g.bb,
      dealerId: g.order[g.dealerIdx],
      currentTurnId: curId,
      pot: g.pot,
      currentBet: g.currentBet,
      community: g.community,
      stacks: g.stacks,
      bets: g.bets,
      folded: g.folded,
      myCards: viewer ? (g.hands[viewer] || []) : [],
      toCall: viewer ? Math.max(0, g.currentBet - (g.bets[viewer] || 0)) : 0,
      lastLog: g.lastLog,
      winners: g.winners,
      revealHands: showdown ? g.hands : null,
    };
  }

  return null;
}

module.exports = {
  startGame,
  handleGameAction,
  serializeGameForViewer,
};
