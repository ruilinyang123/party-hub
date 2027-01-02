// Party Hub v2.4.0 — 《神算大富翁 (wits)》 & 《皇冠大盗 (crown)》服务端权威状态机
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const QUESTIONS_PATHS = [
  path.join(__dirname, "wits-questions.json"),
  path.resolve(__dirname, "../../hub/data/wits-questions.json"),
];
let WITS_QUESTIONS = [];
for (const qp of QUESTIONS_PATHS) {
  try {
    if (fs.existsSync(qp)) {
      WITS_QUESTIONS = JSON.parse(fs.readFileSync(qp, "utf-8"));
      if (Array.isArray(WITS_QUESTIONS) && WITS_QUESTIONS.length) break;
    }
  } catch {}
}
if (!WITS_QUESTIONS.length) {
  WITS_QUESTIONS = [
    { id: "q01", question: "北京故宫现存古建筑房间总数是多少间？", answer: 8707, unit: "间", precision: 0, min: 0, max: 100000, category: "中国历史", referenceGuesses: [5000, 9999], explanation: "实测共 8707 间。", source: "故宫博物院" },
  ];
}

const WITS_MULTS = {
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
};

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function toFixedInt(val, precision) {
  const p = Math.max(0, Number(precision) || 0);
  const scale = Math.pow(10, p);
  return Math.round(Number(val) * scale);
}

function buildWitsBuckets(g) {
  const q = g.currentQuestion;
  const p = q.precision || 0;
  const map = new Map(); // fixedInt -> { value, fixedInt, guesserIds, isRef }
  for (const [pid, num] of Object.entries(g.guesses)) {
    const fi = toFixedInt(num, p);
    if (!map.has(fi)) map.set(fi, { value: num, fixedInt: fi, guesserIds: [], isRef: false });
    map.get(fi).guesserIds.push(pid);
  }
  // 2~3 人局自动加入预置参考估值（不领答题奖，可押注）
  if (g.order.length <= 3 && Array.isArray(q.referenceGuesses)) {
    q.referenceGuesses.slice(0, 2).forEach((rv) => {
      const fi = toFixedInt(rv, p);
      if (!map.has(fi)) map.set(fi, { value: rv, fixedInt: fi, guesserIds: [], isRef: true });
    });
  }
  const sorted = [...map.values()].sort((a, b) => a.fixedInt - b.fixedInt);
  const mults = WITS_MULTS[Math.min(10, Math.max(1, sorted.length))] || WITS_MULTS[10];
  return sorted.map((b, idx) => ({
    id: `b_${idx}`,
    value: b.value,
    fixedInt: b.fixedInt,
    guesserIds: b.guesserIds,
    isRef: b.isRef,
    mult: mults[idx] || 2,
  }));
}

function dealWitsRound(g) {
  // 保底补给：余额不足 5 时补至 5
  const refills = {};
  for (const pid of g.order) {
    if (g.balances[pid] < 5) {
      refills[pid] = 5 - g.balances[pid];
      g.balances[pid] = 5;
    }
  }
  const q = g.questionQueue[g.qPtr % g.questionQueue.length];
  g.qPtr += 1;
  g.currentQuestion = q;
  g.guesses = {};
  g.buckets = [];
  g.bets = {}; // { pid: { locked: true, stakes: { bucketId: amount } } }
  g.lastSettlement = null;
  g.refills = refills;
  g.phase = "guess";
  g.phaseEndsAt = Date.now() + 30000;
}

function finalizeWitsGuesses(g) {
  const humanCount = Object.keys(g.guesses).length;
  if (humanCount === 0) {
    // 全员弃答：本轮作废换题
    dealWitsRound(g);
    return;
  }
  g.buckets = buildWitsBuckets(g);
  if (g.buckets.length <= 1) {
    // 仅一档：跳过投入，直接结算答题奖励
    settleWitsRound(g);
    return;
  }
  g.phase = "discuss";
  g.phaseEndsAt = Date.now() + 30000;
}

function settleWitsRound(g) {
  if (g.lastSettlement) return; // 幂等防重复结算
  const q = g.currentQuestion;
  const p = q.precision || 0;
  const ansInt = toFixedInt(q.answer, p);
  let minErr = Infinity;
  for (const b of g.buckets) {
    const err = Math.abs(b.fixedInt - ansInt);
    if (err < minErr) minErr = err;
  }
  const winBucketIds = new Set(g.buckets.filter((b) => Math.abs(b.fixedInt - ansInt) === minErr).map((b) => b.id));
  const closestHumans = new Set();
  g.buckets.forEach((b) => {
    if (winBucketIds.has(b.id)) b.guesserIds.forEach((pid) => closestHumans.add(pid));
  });

  const deltas = {};
  const breakdown = {};
  for (const pid of g.order) {
    const betObj = g.bets[pid]?.stakes || {};
    let spent = 0;
    let returned = 0;
    for (const [bid, amt] of Object.entries(betObj)) {
      spent += amt;
      if (winBucketIds.has(bid)) {
        const b = g.buckets.find((x) => x.id === bid);
        returned += amt * (b ? b.mult : 2);
      }
    }
    const reward = closestHumans.has(pid) ? g.guessReward : 0;
    const net = -spent + returned + reward;
    g.balances[pid] += net;
    deltas[pid] = net;
    breakdown[pid] = { spent, returned, reward, net, balance: g.balances[pid] };
  }

  g.lastSettlement = {
    answer: q.answer,
    unit: q.unit,
    explanation: q.explanation,
    source: q.source,
    winBucketIds: [...winBucketIds],
    closestHumans: [...closestHumans],
    deltas,
    breakdown,
  };
  g.phase = "reveal";
  g.phaseEndsAt = null;
}

function tickWits(g) {
  if (!g || g.type !== "wits" || !g.phaseEndsAt || Date.now() < g.phaseEndsAt) return false;
  if (g.phase === "guess") {
    finalizeWitsGuesses(g);
    g.version += 1;
    return true;
  }
  if (g.phase === "discuss") {
    g.phase = "bet";
    g.phaseEndsAt = Date.now() + 20000;
    g.version += 1;
    return true;
  }
  if (g.phase === "bet") {
    settleWitsRound(g);
    g.version += 1;
    return true;
  }
  return false;
}

// ==================== 皇冠大盗（Crown Thief，4~8人） ====================
const CROWN_ACCOMPLICE_CAP = { 4: 0, 5: 1, 6: 1, 7: 2, 8: 2 };

function buildCrownSetup(order) {
  const n = order.length;
  const cap = CROWN_ACCOMPLICE_CAP[n] ?? 1;
  const thiefId = order[Math.floor(Math.random() * n)];
  let dice = {};
  for (let tries = 0; tries < 60; tries++) {
    dice = {};
    order.forEach((pid) => { dice[pid] = Math.floor(Math.random() * 6) + 1; });
    const thiefDie = dice[thiefId];
    const coCount = order.filter((pid) => pid !== thiefId && dice[pid] === thiefDie).length;
    if (coCount <= cap) break;
  }
  const thiefDie = dice[thiefId];
  const accomplices = order.filter((pid) => pid !== thiefId && dice[pid] === thiefDie);
  const byHour = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
  order.forEach((pid) => { byHour[dice[pid]].push(pid); });
  return { thiefId, thiefDie, dice, accomplices, byHour };
}

function resolveCrownVote(room, g) {
  const counts = {};
  Object.values(g.votes).forEach((tid) => {
    if (tid && tid !== "skip") counts[tid] = (counts[tid] || 0) + 1;
  });
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const maxV = sorted.length ? sorted[0][1] : 0;
  const topIds = maxV > 0 ? sorted.filter(([, c]) => c === maxV).map(([id]) => id) : [];

  if (topIds.length === 1) {
    const accused = topIds[0];
    g.accusedId = accused;
    g.winner = accused === g.thiefId ? "guards" : "thief";
    g.winReason = accused === g.thiefId
      ? `🎉 精准揪出真正皇冠大盗 ${room.players[accused]?.name || ""}！守卫阵营获胜！`
      : `😈 冤枉了 ${room.players[accused]?.name || ""}！真正大盗 ${room.players[g.thiefId]?.name || ""} 逃之夭夭！`;
    g.phase = "ended";
    g.phaseEndsAt = null;
    return;
  }

  // 首次平票（且最高票 > 0）→ 追加 30 秒复投；再次平票或全弃权 → 大盗胜
  if (topIds.length > 1 && !g.isRevote) {
    g.isRevote = true;
    g.revoteCandidates = topIds;
    g.revoteCounts = counts;
    g.votes = {};
    g.phase = "revote";
    g.phaseEndsAt = Date.now() + 30000;
    return;
  }

  g.accusedId = null;
  g.winner = "thief";
  g.winReason = maxV === 0 ? "全员弃权无人指认，皇冠大盗安全脱身！" : "复投再次平票！皇冠大盗趁乱逃脱获胜！";
  g.phase = "ended";
  g.phaseEndsAt = null;
}

function tickCrown(room, g) {
  if (!g || g.type !== "crown" || !g.phaseEndsAt || Date.now() < g.phaseEndsAt) return false;
  if (g.phase === "night") {
    g.phase = "discuss";
    g.phaseEndsAt = Date.now() + 120000;
    g.version += 1;
    return true;
  }
  if (g.phase === "vote" || g.phase === "revote") {
    resolveCrownVote(room, g);
    g.version += 1;
    return true;
  }
  return false;
}

// ==================== 统一导出接口 ====================
function startExtraGame(room, players, gameType, options = {}) {
  const n = players.length;
  const order = players.map((p) => p.id);

  if (gameType === "wits") {
    if (n < 2 || n > 10) throw new Error("神算大富翁需要 2~10 名真人玩家");
    const rounds = [3, 5, 7, 10].includes(Number(options.rounds)) ? Number(options.rounds) : 5;
    const initialScore = [50, 100, 200].includes(Number(options.initialScore)) ? Number(options.initialScore) : 100;
    const maxBet = [10, 20, 30].includes(Number(options.maxBet)) ? Number(options.maxBet) : 20;
    const guessReward = options.guessReward === 0 ? 0 : 10;
    const balances = {};
    order.forEach((pid) => { balances[pid] = initialScore; });
    const g = {
      id: crypto.randomBytes(4).toString("hex"),
      type: "wits",
      version: 1,
      round: 1,
      totalRounds: rounds,
      initialScore,
      maxBet,
      guessReward,
      order,
      balances,
      questionQueue: shuffle(WITS_QUESTIONS),
      qPtr: 0,
      currentQuestion: null,
      guesses: {},
      buckets: [],
      bets: {},
      refills: {},
      lastSettlement: null,
      phase: "guess",
      phaseEndsAt: null,
      winnerIds: [],
    };
    dealWitsRound(g);
    room.activeGame = g;
    return g;
  }

  if (gameType === "crown") {
    if (n < 4 || n > 8) throw new Error("皇冠大盗需要 4~8 名真人玩家");
    const setup = buildCrownSetup(order);
    const g = {
      id: crypto.randomBytes(4).toString("hex"),
      type: "crown",
      version: 1,
      phase: "night", // night | discuss | vote | revote | ended
      phaseEndsAt: Date.now() + 30000,
      order,
      thiefId: setup.thiefId,
      thiefDie: setup.thiefDie,
      dice: setup.dice,
      accomplices: setup.accomplices,
      byHour: setup.byHour,
      inspections: {}, // { pid: { targetId, die } }
      readyIds: [],
      votes: {},
      isRevote: false,
      revoteCandidates: [],
      revoteCounts: null,
      accusedId: null,
      winner: null,
      winReason: "",
    };
    room.activeGame = g;
    return g;
  }
  return null;
}

function handleExtraAction(room, g, actor, payload = {}) {
  const action = payload.action;

  if (g.type === "wits") {
    tickWits(g);
    if (action === "submit_guess" && g.phase === "guess") {
      if (g.guesses[actor.id] !== undefined) throw new Error("你已提交过数字，不可修改");
      const num = Number(payload.value);
      const q = g.currentQuestion;
      if (!Number.isFinite(num)) throw new Error("请输入有效数字");
      if (num < q.min || num > q.max) throw new Error(`请输入 ${q.min} ~ ${q.max} 范围内的数字`);
      const p = q.precision || 0;
      const scale = Math.pow(10, p);
      g.guesses[actor.id] = Math.round(num * scale) / scale;
      if (Object.keys(g.guesses).length >= g.order.length) {
        finalizeWitsGuesses(g);
      }
    } else if (action === "force_discuss" && g.phase === "guess") {
      finalizeWitsGuesses(g);
    } else if (action === "to_bet" && g.phase === "discuss") {
      g.phase = "bet";
      g.phaseEndsAt = Date.now() + 20000;
    } else if (action === "extend_discuss" && g.phase === "discuss") {
      g.phaseEndsAt = Math.max(Date.now(), g.phaseEndsAt || Date.now()) + 15000;
    } else if (action === "submit_bet" && g.phase === "bet") {
      if (g.bets[actor.id]?.locked) throw new Error("你已锁定本轮押注");
      const rawStakes = payload.stakes || {};
      const clean = {};
      let total = 0;
      const validIds = new Set(g.buckets.map((b) => b.id));
      for (const [bid, amtRaw] of Object.entries(rawStakes)) {
        const amt = Number(amtRaw);
        if (!amt) continue;
        if (!validIds.has(bid)) throw new Error("无效档位");
        if (!Number.isInteger(amt) || amt <= 0 || amt % 5 !== 0) throw new Error("筹码必须是 5 的正整数倍");
        clean[bid] = amt;
        total += amt;
      }
      if (Object.keys(clean).length > 2) throw new Error("最多只能押注 2 个不同档位");
      const limit = Math.min(g.maxBet, g.balances[actor.id]);
      if (total > limit) throw new Error(`本轮最多投入 ${limit} 积分`);
      g.bets[actor.id] = { locked: true, stakes: clean };
      if (Object.keys(g.bets).length >= g.order.length) {
        settleWitsRound(g);
      }
    } else if (action === "force_reveal" && g.phase === "bet") {
      settleWitsRound(g);
    } else if (action === "void_round" && g.phase === "reveal") {
      // 题目争议：完整回滚本轮积分变化并换题
      if (g.lastSettlement?.deltas) {
        for (const [pid, delta] of Object.entries(g.lastSettlement.deltas)) {
          g.balances[pid] -= delta;
        }
      }
      dealWitsRound(g);
    } else if (action === "next_round" && g.phase === "reveal") {
      if (g.round >= g.totalRounds) {
        const maxBal = Math.max(...g.order.map((pid) => g.balances[pid]));
        g.winnerIds = g.order.filter((pid) => g.balances[pid] === maxBal);
        g.phase = "ended";
      } else {
        g.round += 1;
        dealWitsRound(g);
      }
    }
    g.version += 1;
    return g;
  }

  if (g.type === "crown") {
    tickCrown(room, g);
    if (action === "inspect" && g.phase === "night") {
      const myHour = g.dice[actor.id];
      const isSoloGuard = actor.id !== g.thiefId && g.byHour[myHour].length === 1;
      if (!isSoloGuard) throw new Error("只有独自醒来的普通守卫才能查验骰点");
      if (g.inspections[actor.id]) throw new Error("每局只能查验 1 次");
      const tid = payload.targetId;
      if (!g.order.includes(tid) || tid === actor.id) throw new Error("请选择其他玩家查验");
      g.inspections[actor.id] = { targetId: tid, die: g.dice[tid] };
    } else if (action === "ready_night" && g.phase === "night") {
      if (!g.readyIds.includes(actor.id)) g.readyIds.push(actor.id);
      if (g.readyIds.length >= g.order.length) {
        g.phase = "discuss";
        g.phaseEndsAt = Date.now() + 120000;
      }
    } else if (action === "to_discuss" && g.phase === "night") {
      g.phase = "discuss";
      g.phaseEndsAt = Date.now() + 120000;
    } else if (action === "extend_discuss" && g.phase === "discuss") {
      g.phaseEndsAt = Math.max(Date.now(), g.phaseEndsAt || Date.now()) + 30000;
    } else if (action === "to_vote" && g.phase === "discuss") {
      g.phase = "vote";
      g.votes = {};
      g.phaseEndsAt = Date.now() + 20000;
    } else if (action === "vote" && (g.phase === "vote" || g.phase === "revote")) {
      const tid = payload.targetId;
      if (tid !== "skip") {
        if (!g.order.includes(tid) || tid === actor.id) throw new Error("不能投给自己");
        if (g.phase === "revote" && !g.revoteCandidates.includes(tid)) throw new Error("复投只能从平票候选中选择");
      }
      g.votes[actor.id] = tid;
      if (Object.keys(g.votes).length >= g.order.length) {
        resolveCrownVote(room, g);
      }
    } else if (action === "force_reveal" && (g.phase === "vote" || g.phase === "revote")) {
      resolveCrownVote(room, g);
    }
    g.version += 1;
    return g;
  }

  return g;
}

function serializeExtraGame(room, g, players, viewer, isScreen) {
  if (g.type === "wits") {
    tickWits(g);
    const revealed = g.phase === "reveal" || g.phase === "ended";
    const q = g.currentQuestion;
    return {
      id: g.id, type: "wits", version: g.version, phase: g.phase,
      phaseEndsAt: g.phaseEndsAt || null, serverNow: Date.now(),
      round: g.round, totalRounds: g.totalRounds,
      maxBet: g.maxBet, guessReward: g.guessReward,
      players,
      balances: g.balances,
      refills: g.refills,
      question: q ? {
        id: q.id, question: q.question, unit: q.unit, precision: q.precision,
        min: q.min, max: q.max, category: q.category,
      } : null,
      guessedIds: Object.keys(g.guesses),
      myGuess: viewer && g.guesses[viewer] !== undefined ? g.guesses[viewer] : null,
      buckets: g.phase === "guess" ? [] : g.buckets.map((b) => ({
        id: b.id, value: b.value, mult: b.mult, isRef: b.isRef,
        guesserIds: revealed ? b.guesserIds : [],
        count: b.guesserIds.length,
      })),
      betLockedIds: Object.keys(g.bets),
      myBet: viewer && g.bets[viewer] ? g.bets[viewer] : null,
      lastSettlement: revealed ? g.lastSettlement : null,
      winnerIds: g.phase === "ended" ? g.winnerIds : [],
    };
  }

  if (g.type === "crown") {
    tickCrown(room, g);
    const ended = g.phase === "ended";
    let myPrivate = null;
    if (viewer && g.dice[viewer]) {
      const myHour = g.dice[viewer];
      const isThief = viewer === g.thiefId;
      const isAcc = g.accomplices.includes(viewer);
      const coWakers = g.byHour[myHour].filter((id) => id !== viewer);
      const canInspect = !isThief && g.byHour[myHour].length === 1;
      myPrivate = {
        die: myHour,
        role: isThief ? "thief" : isAcc ? "accomplice" : "guard",
        roleName: isThief ? "👑 皇冠大盗" : isAcc ? "🤝 大盗共犯" : "🛡️ 皇宫守卫",
        crownPresent: isThief ? false : myHour < g.thiefDie,
        coWakers,
        thiefKnownId: (isThief || isAcc) ? g.thiefId : null,
        canInspect,
        inspection: g.inspections[viewer] || null,
      };
    }
    const timeline = ended ? [1, 2, 3, 4, 5, 6].map((h) => ({
      hour: h,
      wakers: g.byHour[h],
      stoleHere: h === g.thiefDie,
      crownPresentBefore: h < g.thiefDie,
    })) : null;

    return {
      id: g.id, type: "crown", version: g.version, phase: g.phase,
      phaseEndsAt: g.phaseEndsAt || null, serverNow: Date.now(),
      players,
      readyIds: g.readyIds,
      votedIds: Object.keys(g.votes),
      myVote: viewer ? (g.votes[viewer] || null) : null,
      isRevote: g.isRevote,
      revoteCandidates: g.revoteCandidates,
      revoteCounts: g.revoteCounts,
      myPrivate,
      accusedId: g.accusedId,
      winner: g.winner,
      winReason: g.winReason,
      revealAll: ended ? {
        thiefId: g.thiefId,
        thiefDie: g.thiefDie,
        accomplices: g.accomplices,
        dice: g.dice,
        inspections: g.inspections,
        votes: g.votes,
        timeline,
      } : null,
    };
  }
  return null;
}

module.exports = { startExtraGame, handleExtraAction, serializeExtraGame };
