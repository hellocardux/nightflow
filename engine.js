const RULESET_VERSION = "it-rules-v1";
const MIN_PLAYERS = 8;
const MAX_PLAYERS = 24;
const DEFAULT_TIMER_SECONDS = 180;
const ROLE_DEFS = {
  villager: { id: "villager", name: "Villico", faction: "humans", min: 8, special: false, max: 24 },
  seer: { id: "seer", name: "Veggente", faction: "humans", min: 8, special: false, max: 1 },
  werewolf: { id: "werewolf", name: "Lupo Mannaro", faction: "wolves", min: 8, special: false, max: 3 },
  medium: { id: "medium", name: "Medium", faction: "humans", min: 9, special: true, max: 1 },
  possessed: { id: "possessed", name: "Indemoniato", faction: "humans", min: 10, special: true, max: 1 },
  bodyguard: { id: "bodyguard", name: "Guardia del corpo", faction: "humans", min: 11, special: true, max: 1 },
  mason: { id: "mason", name: "Massone", faction: "humans", min: 13, special: true, max: 2 },
  werehamster: { id: "werehamster", name: "Criceto mannaro", faction: "solo", min: 15, special: true, max: 1 },
  mythomaniac: { id: "mythomaniac", name: "Mitomane", faction: "humans", min: 16, special: true, max: 1 },
};

function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function isoNow() {
  return new Date().toISOString();
}

function clone(value) {
  if (typeof structuredClone === "function") return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

function parseNames(input) {
  return input
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function shuffle(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function formatTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mm = Math.floor(s / 60)
    .toString()
    .padStart(2, "0");
  const ss = Math.floor(s % 60)
    .toString()
    .padStart(2, "0");
  return `${mm}:${ss}`;
}

function getPlayer(game, id) {
  return game.players.find((p) => p.id === id) || null;
}

function alivePlayers(game) {
  return game.players.filter((p) => p.status === "Alive");
}

function effectiveRoleId(player) {
  if (player.roleId === "mythomaniac" && player.copiedRoleId) return player.copiedRoleId;
  return player.roleId;
}

function isWolf(player) {
  return effectiveRoleId(player) === "werewolf";
}

function clockwiseDistance(game, candidateId) {
  const total = game.players.length;
  const ben = getPlayer(game, game.benvenutoPlayerId) || game.players[0];
  const cand = getPlayer(game, candidateId);
  if (!ben || !cand) return Number.MAX_SAFE_INTEGER;
  return (cand.seatIndex - ben.seatIndex + total) % total;
}

function leftOrderFromBenvenuto(game) {
  const total = game.players.length;
  const ben = getPlayer(game, game.benvenutoPlayerId) || game.players[0];
  const from = (ben?.seatIndex ?? 0) + 1;
  return [...game.players].sort((a, b) => {
    const da = (a.seatIndex - from + total) % total;
    const db = (b.seatIndex - from + total) % total;
    return da - db;
  });
}

function recommendedComposition(n) {
  const c = {
    villager: 0,
    seer: 1,
    werewolf: n >= 16 ? 3 : 2,
    medium: 0,
    possessed: 0,
    bodyguard: 0,
    mason: 0,
    werehamster: 0,
    mythomaniac: 0,
  };
  c.villager = n - c.seer - c.werewolf;
  const add = (roleId, count = 1) => {
    if (c.villager >= count) {
      c[roleId] += count;
      c.villager -= count;
    }
  };
  if (n >= 9) add("medium");
  if (n >= 10) add("possessed");
  if (n >= 11) add("bodyguard");
  if (n >= 13) add("mason", 2);
  if (n >= 15) add("werehamster");
  if (n >= 16) add("mythomaniac");
  return c;
}

function classicComposition(n) {
  const c = {
    villager: 0,
    seer: 1,
    werewolf: n >= 16 ? 3 : 2,
    medium: 0,
    possessed: 0,
    bodyguard: 0,
    mason: 0,
    werehamster: 0,
    mythomaniac: 0,
  };
  c.villager = n - c.seer - c.werewolf;
  if (n >= 9 && c.villager > 0) {
    c.medium = 1;
    c.villager -= 1;
  }
  return c;
}

function smoothComposition(n) {
  const c = clone(recommendedComposition(n));
  let specials = c.medium + c.possessed + c.bodyguard + c.mason + c.werehamster + c.mythomaniac;
  const limit = Math.max(2, Math.floor(n / 3));
  const reductionOrder = ["mythomaniac", "werehamster", "mason"];
  for (const roleId of reductionOrder) {
    while (specials > limit && c[roleId] > 0) {
      c[roleId] -= 1;
      c.villager += 1;
      specials -= 1;
    }
  }
  if (c.mason === 1) {
    c.mason = 0;
    c.villager += 1;
  }
  return c;
}

function compositionToDeck(comp) {
  const deck = [];
  Object.entries(comp).forEach(([roleId, count]) => {
    for (let i = 0; i < count; i += 1) deck.push(roleId);
  });
  return deck;
}

function freshNight() {
  return {
    guardTargetId: "",
    seerTargetId: "",
    seerSawWolf: null,
    wolfTargetId: "",
    mitomaniacTargetId: "",
    notes: "",
    pendingDeaths: [],
    outcomeText: "",
  };
}

function freshVote1() {
  return { votes: [], lynchedId: "" };
}

function pushEvent(game, type, payload = {}) {
  game.eventLog.push({ id: uid(), type, timestamp: isoNow(), payload });
  game.updatedAt = isoNow();
}

function tally(votes) {
  const m = new Map();
  votes.forEach((v) => m.set(v.targetId, (m.get(v.targetId) || 0) + 1));
  return m;
}

function sortByVoteAndTie(game, voteMap) {
  const arr = [...voteMap.entries()].map(([id, count]) => ({ id, count, dist: clockwiseDistance(game, id) }));
  arr.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.dist - b.dist;
  });
  return arr;
}

function vote1Voters(game) {
  return leftOrderFromBenvenuto(game).filter((p) => p.status !== "Dead");
}

function vote1Targets(game) {
  return game.players.filter((p) => p.status === "Alive");
}

function announceDay(game, benvenutoId) {
  const deadNow = game.players.filter((p) => p.status === "Dead");
  deadNow.forEach((p) => {
    p.status = "Ghost";
  });
  if (benvenutoId && getPlayer(game, benvenutoId)) game.benvenutoPlayerId = benvenutoId;
  else if (deadNow[0]) game.benvenutoPlayerId = deadNow[0].id;
  game.phase = "Discussion";
}

function closeVote1(game) {
  if(game.phase!=="Vote1") throw Error("invalid");
  const voters = vote1Voters(game);
  const votesByVoter = new Map(game.current.vote1.votes.map((v) => [v.voterId, v.targetId]));
  const missingVoters = voters.filter((v) => !votesByVoter.get(v.id));
  if (missingVoters.length > 0) {
    throw new Error("missing");
  }

  const normalizedVotes = voters.map((v) => ({ voterId: v.id, targetId: votesByVoter.get(v.id) }));
  if (normalizedVotes.some(v=>getPlayer(game,v.targetId)?.status!=="Alive")) throw Error("invalid");
  game.current.vote1.votes = normalizedVotes;
  const ranked = rank(game);
  if (game.settings.votingMode === "two") {
    if (ranked.length < 2) throw Error("missing");
    game.current.vote1.final = { ids: ranked.slice(0, 2).map(p=>p.id), counts: [0, 0] };
    game.phase = "Defense";
    return;
  }
  eliminate(game, ranked[0]?.id);
}

function eliminate(game, id) {
  const victim = getPlayer(game, id);
  if (victim?.status !== "Alive") throw Error("invalid");
  game.current.vote1.lynchedId = id;
  victim.status = "Dead";
  game.phase = "Execution";
}

function finalVoters(game) {
  const excluded = game.current.vote1.final.ids;
  return alivePlayers(game).filter(p => !excluded.includes(p.id));
}

// Record anonymous totals after the simultaneous reveal. Never associate a
// final vote with an individual seat or store one in the event log.
function adjustFinal(game, index, delta) {
  if (game.phase !== "Runoff" || ![0,1].includes(index) || ![-1,1].includes(delta)) throw Error("invalid");
  const counts = game.current.vote1.final.counts;
  if (counts[index] + delta < 0 || counts[0] + counts[1] + delta > finalVoters(game).length) throw Error("invalid");
  counts[index] += delta;
}

function finalResult(game) {
  const {ids,counts} = game.current.vote1.final;
  if (counts[0]+counts[1] !== finalVoters(game).length) return null;
  return sortByVoteAndTie(game, new Map(ids.map((id,i)=>[id,counts[i]])))[0].id;
}

function closeFinal(game) {
  const id = finalResult(game);
  if (!id) throw Error("missing");
  eliminate(game, id);
}

const roles = Object.keys(ROLE_DEFS);
const presets = { recommended: recommendedComposition, classic: classicComposition, smooth: smoothComposition };
const defaults = { masterMode: false, protectedModeEnabled: false, votingMode: "two", lockTimeoutSec: 60, discussionTimerSec: DEFAULT_TIMER_SECONDS, firstNightModeratorKilledEnabled: false };
function setupOptions(count) {
  return Object.entries(presets).map(([id, fn]) => ({id, composition: fn(count)}));
}
function createPreview(names, preset = "recommended") {
  if (names.length < MIN_PLAYERS || names.length > MAX_PLAYERS || names.some(n => !n.trim())) throw Error("range");
  const deck = shuffle(compositionToDeck(presets[preset](names.length)));
  return {preset, assignments: names.map((name, seatIndex) => ({id: uid(), name, seatIndex, roleId: deck[seatIndex]}))};
}
function matchesRoster(preview,names) {
  return preview?.assignments.length === names.length && preview.assignments.every((a,i)=>a.name===names[i] && a.seatIndex===i);
}
function assignmentWarnings(list) {
  const count = id => list.filter(p=>p.roleId===id).length;
  const errors = [];
  if (list.length<8 || list.length>24 || list.some(p=>!roles.includes(p.roleId))) errors.push("range");
  if (!count("werewolf")) errors.push("needWolf");
  if (count("seer")!==1) errors.push("needSeer");
  if (count("mason")===1) errors.push("pair");
  if (roles.some(id=>count(id)>ROLE_DEFS[id].max)) errors.push("limit");
  return errors;
}
function createGameFromPreview(preview, settings={}, names=preview.assignments.map(p=>p.name)) {
  if (!matchesRoster(preview,names)) throw Error("stale");
  const errors=assignmentWarnings(preview.assignments);
  if(errors.length) throw Error(errors[0]);
  const players=preview.assignments.map(a=>({...a,copiedRoleId:null,status:"Alive",notes:""}));
  const game={
    id:uid(),title:"",createdAt:isoNow(),updatedAt:isoNow(),rulesetVersion:RULESET_VERSION,
    settings:{...defaults,...settings},phase:"Night",counters:{nightNumber:1,dayNumber:0},
    benvenutoPlayerId:players[0].id,players,
    current:{night:freshNight(),vote1:freshVote1(),lastLynchedWasWolf:null},
    outcome:null, eventLog:[],undo:null,step:0
  };
  pushEvent(game,"GameStarted",{playerCount:players.length});
  return game;
}
function active(game,role) {
  return alivePlayers(game).filter(p=>effectiveRoleId(p)===role);
}
function calls(game) {
  const turn=game.counters.nightNumber;
  const order=turn===1?["mason","seer","werewolf"]:["medium","bodyguard","seer","werewolf"];
  if(turn===2) order.push("mythomaniac");
  // Keep the call even after elimination so the table learns nothing.
  return order.filter(id=>game.players.some(p=>p.roleId===id || effectiveRoleId(p)===id));
}
const fields={bodyguard:"guardTargetId",seer:"seerTargetId",werewolf:"wolfTargetId",mythomaniac:"mitomaniacTargetId"};
function moderatorVictim(g) {
  return g.counters.nightNumber===1 && g.settings.firstNightModeratorKilledEnabled;
}
function targets(g,role) {
  if(!fields[role] || !calls(g).includes(role) || !active(g,role).length || (role==="werewolf" && moderatorVictim(g))) return [];
  return alivePlayers(g).filter(p=>role==="seer" || effectiveRoleId(p)!==role);
}
function target(g,role) {
  return targets(g,role).find(p=>p.id===g.current.night[fields[role]]);
}
function resolveNight(g) {
  const n=g.current.night;
  const guard=target(g,"bodyguard"), seen=target(g,"seer"), victim=target(g,"werewolf"), copy=target(g,"mythomaniac");
  n.pendingDeaths=[]; n.details=[]; n.outcomeText="";
  n.seerSawWolf=seen?isWolf(seen):null;
  if (moderatorVictim(g)) n.details.push("moderator");
  else if (victim?.roleId==="werehamster") n.details.push("immune");
  else if (victim && victim===guard) n.details.push("saved");
  else if (victim) {
    n.pendingDeaths.push(victim.id);
    // In this variant sighting the hamster is lethal only alongside a wolf kill.
    if(seen?.roleId==="werehamster") {
      n.pendingDeaths.push(seen.id);
      n.details.push("seenHamster");
    }
  }
  if(copy) {
    const role=effectiveRoleId(copy);
    active(g,"mythomaniac")[0].copiedRoleId=["seer","werewolf"].includes(role)?role:null;
    n.details.push(role==="seer"?"copiedSeer":role==="werewolf"?"copiedWolf":"noCopy");
  }
  for(const id of n.pendingDeaths) getPlayer(g,id).status="Dead";
  g.counters.dayNumber=g.counters.nightNumber;
  g.phase="Day";
}
function checkWin(g) {
  const wolves=active(g,"werewolf").length;
  const hamster=active(g,"werehamster").length;
  const humans=alivePlayers(g).length-wolves-hamster;
  if(wolves && wolves<humans) return;
  g.outcome={winner:hamster?"werehamster":wolves?"wolves":"humans"};
  g.phase="Ended";
}
function confirmExecution(g,ben) {
  const p=getPlayer(g,g.current.vote1.lynchedId);
  if(!p || p.status!=="Dead") throw Error("invalid");
  p.status="Ghost";
  g.benvenutoPlayerId=getPlayer(g,ben)?.id || p.id;
  g.current.lastLynchedWasWolf=isWolf(p);
  checkWin(g);
  if(g.phase==="Ended") return;
  g.counters.nightNumber++;
  g.phase="Night";
  g.current.night=freshNight();
  g.current.vote1=freshVote1();
}
function cast(g,voterId,targetId) {
  if(g.phase!=="Vote1" || !vote1Voters(g).some(v=>v.id===voterId) || !vote1Targets(g).some(p=>p.id===targetId)) throw Error("invalid");
  g.current.vote1.votes=g.current.vote1.votes.filter(v=>v.voterId!==voterId);
  g.current.vote1.votes.push({voterId,targetId});
}
function rank(g) {
  const totals=tally(g.current.vote1.votes.filter(v=>v.targetId));
  // Even a unanimous accusation must produce a second suspect.
  if (g.settings.votingMode==="two") {
    for(const p of alivePlayers(g)) if(!totals.has(p.id)) totals.set(p.id,0);
  }
  return sortByVoteAndTie(g,totals);
}
function remaining(g,now=Date.now()) {
  return g.timer?.end ? Math.max(0,Math.ceil((g.timer.end-now)/1000)) : g.timer?.left ?? g.settings.discussionTimerSec;
}
const transitions={
  Night:["NightResolved",g=>{resolveNight(g);checkWin(g)}],
  Day:["DayAnnounced",announceDay],
  Discussion:["DiscussionClosed",g=>{g.phase="Vote1"}],
  Vote1:["Vote1Closed",closeVote1],
  Defense:["DefenseClosed",g=>{g.phase="Runoff"}],
  Runoff:["RunoffClosed",closeFinal],
  Execution:["ExecutionConfirmed",confirmExecution]
};
function advance(game,ben) {
  const [event,apply]=transitions[game.phase];
  const before=clone({...game,undo:null});
  const next=clone(before);
  if(before.timer) before.timer={left:remaining(game)};
  apply(next,ben);
  next.step=0; next.timer=null;
  next.undo={snapshot:before,label:event};
  pushEvent(next,event);
  return next;
}
export {shuffle,roles,defaults,ROLE_DEFS,uid,isoNow,clone,parseNames,setupOptions,compositionToDeck,createPreview,
  matchesRoster,assignmentWarnings,createGameFromPreview,getPlayer,alivePlayers,effectiveRoleId,isWolf,active,
  fields,calls,targets,target,moderatorVictim,resolveNight,announceDay,checkWin,confirmExecution,cast,rank,
  finalVoters,adjustFinal,finalResult,vote1Voters,vote1Targets,sortByVoteAndTie,closeVote1,formatTime,remaining,advance,freshNight,freshVote1};
