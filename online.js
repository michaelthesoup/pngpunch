const ONLINE_ARENA = 900;
const ONLINE_BANNED = ["Gorilla"];
const COUNTDOWN_TICKS = 180;
const REQUEUE_MS = 6000;
const CONNECT_MS = 12000;
const SILENCE_MS = 8000;
const PEER_SETTINGS = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };
const NET_SOUNDS = ["start", "scream", "hit", "parry", "block", "shot", "strike", "reload", "warn"];
const INPUT_KEYS = ["KeyW", "KeyA", "KeyS", "KeyD", "Space"];

let net = null;
let db = null;
let myId = null;
let writes = Promise.resolve();

const isGuest = () => Boolean(net) && net.role === "guest" && net.playing;
const onlineBusy = () => Boolean(net);
const localCursor = () => (pointer ? cursorPosition() : null);
const note = (text) => { message.textContent = text; };

function emit(kind, value) {
  if (net && net.role === "host" && net.playing) net.out[kind].push(value);
}

for (const name of NET_SOUNDS) {
  const play = sounds[name];
  sounds[name] = (...args) => {
    emit("sounds", [name, args.map((arg) => (arg && typeof arg === "object" ? { ball: balls.indexOf(arg) } : arg))]);
    play(...args);
  };
}

function send(data) {
  if (net?.channel?.readyState === "open") net.channel.send(JSON.stringify(data));
}

function sendToHost(data) {
  send({ type: "input", held: [...heldKeys], cursor: localCursor(), ...data });
}

async function connectFirebase() {
  if (!window.firebase || !firebaseConfig.apiKey) throw new Error("online isn't set up yet");
  if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
  db = firebase.firestore();
  const auth = firebase.auth();
  myId = (auth.currentUser || (await auth.signInAnonymously()).user).uid;
}

function onlineFighter(name) {
  return fighterNamed(ONLINE_BANNED.includes(name) || !fighterNamed(name) ? "Guy" : name);
}

function setupLobby() {
  resizeArena(ONLINE_ARENA);
  setupFight([{ fighter: fighterNamed(progress.selected), team: 0, x: ARENA / 2, y: ARENA / 2 }]);
  balls[0].isYou = true;
}

function refreshOnline() {
  if (mode !== "online") return;
  const banned = ONLINE_BANNED.includes(progress.selected);
  $("find-match").disabled = Boolean(net) || banned || !progress.playerName;
  $("find-match").textContent = banned ? `${progress.selected} isn't allowed online` : "Find opponent";
  $("leave-match").hidden = !net;
  $("leave-match").textContent = net?.started ? "Leave (counts as a loss)" : "Cancel";
}

async function findMatch() {
  if (net || mode !== "online" || !progress.playerName || ONLINE_BANNED.includes(progress.selected)) return;
  const session = net = { playing: false, started: false, out: { sounds: [], wounds: [] } };
  refresh();
  note("Looking for an opponent...");

  try {
    await connectFirebase();
    if (net !== session) return;

    const me = { uid: myId, name: progress.playerName, fighter: progress.selected };
    const waiting = db.collection("matchmaking").doc("waiting");
    const own = db.collection("matches").doc();
    const claimed = await db.runTransaction(async (tx) => {
      const found = await tx.get(waiting);
      const other = found.exists ? found.data() : null;
      if (other && other.uid !== myId) {
        const theirs = db.collection("matches").doc(other.matchId);
        const match = await tx.get(theirs);
        if (match.exists && !match.data().guest) {
          tx.delete(waiting);
          tx.update(theirs, { guest: me });
          return other.matchId;
        }
      }
      tx.set(own, { host: me, guest: null, offer: null, answer: null });
      tx.set(waiting, { uid: myId, matchId: own.id });
      return null;
    });

    session.role = claimed ? "guest" : "host";
    session.ref = claimed ? db.collection("matches").doc(claimed) : own;
    if (net !== session) return abandon(session);

    if (claimed) joinMatch(session);
    else hostMatch(session);
  } catch (error) {
    console.warn(error);
    if (net !== session) return;
    close(session);
    net = null;
    refresh();
    note(`Couldn't find a match: ${error.message}`);
  }
}

function requeue(session) {
  if (net !== session) return;
  abandon(session);
  net = null;
  findMatch();
}

function connectDeadline(session) {
  clearTimeout(session.timer);
  session.timer = setTimeout(() => requeue(session), CONNECT_MS);
}

function gathered(peer) {
  return new Promise((done) => {
    if (peer.iceGatheringState === "complete") return done();
    peer.addEventListener("icegatheringstatechange", () => {
      if (peer.iceGatheringState === "complete") done();
    });
    setTimeout(done, 3000);
  });
}

function hostMatch(session) {
  session.stop = session.ref.onSnapshot(async (snap) => {
    const match = snap.data();
    if (net !== session || !match?.guest) return;

    if (!session.peer) {
      session.guest = match.guest;
      session.host = match.host;
      note("Opponent found. Connecting...");
      connectDeadline(session);
      const peer = session.peer = new RTCPeerConnection(PEER_SETTINGS);
      useChannel(session, peer.createDataChannel("game"));
      await peer.setLocalDescription(await peer.createOffer());
      await gathered(peer);
      if (net === session) await session.ref.update({ offer: peer.localDescription.sdp });
    } else if (match.answer && !session.answered) {
      session.answered = true;
      await session.peer.setRemoteDescription({ type: "answer", sdp: match.answer });
    }
  }, (error) => console.warn(error));
}

function joinMatch(session) {
  note("Opponent found. Connecting...");
  connectDeadline(session);
  session.stop = session.ref.onSnapshot(async (snap) => {
    const match = snap.data();
    if (net !== session || !match?.offer || session.peer) return;

    const peer = session.peer = new RTCPeerConnection(PEER_SETTINGS);
    peer.ondatachannel = (event) => useChannel(session, event.channel);
    await peer.setRemoteDescription({ type: "offer", sdp: match.offer });
    await peer.setLocalDescription(await peer.createAnswer());
    await gathered(peer);
    if (net === session) await session.ref.update({ answer: peer.localDescription.sdp });
  }, (error) => console.warn(error));
}

function useChannel(session, channel) {
  session.channel = channel;
  channel.onopen = () => {
    if (net !== session || session.role !== "host") return;
    clearTimeout(session.timer);
    session.stop();
    session.ref.delete().catch(console.warn);
    const clean = ({ name, fighter }) => ({ name: String(name).slice(0, 14), fighter: onlineFighter(fighter).name });
    const host = clean(session.host), guest = clean(session.guest);
    send({ type: "start", host, guest });
    beginMatch(host, guest);
  };
  channel.onmessage = (event) => {
    if (net === session) receive(session, JSON.parse(event.data));
  };
  channel.onclose = () => {
    if (net === session) lostConnection(session);
  };
}

function beginMatch(host, guest) {
  resizeArena(ONLINE_ARENA);
  setupFight([
    { fighter: onlineFighter(host.fighter), team: 0, x: ARENA * 0.2, y: ARENA / 2 },
    { fighter: onlineFighter(guest.fighter), team: 1, x: ARENA * 0.8, y: ARENA / 2 },
  ]);
  balls[0].playerName = String(host.name).slice(0, 14);
  balls[1].playerName = String(guest.name).slice(0, 14);

  net.team = net.role === "host" ? 0 : 1;
  controlled = balls[net.team];
  controlled.isYou = true;
  if (net.role === "host") balls[1].remote = { cursor: null, clicked: false, held: new Set() };

  running = false;
  net.playing = true;
  net.countdown = COUNTDOWN_TICKS;
  net.ticks = 0;
  net.heard = performance.now();
  net.opponent = balls[1 - net.team].playerName;
  updateCamera(true);
  refresh();
  showCountdown();
}

function showCountdown() {
  note(`You vs ${net.opponent}. Get ready... ${Math.ceil(net.countdown / 60)}`);
}

function fightStarted() {
  net.started = true;
  record("start");
  note("Fight!");
  refresh();
}

function netTick() {
  if (!net?.playing || net.channel?.readyState !== "open") return;
  if (performance.now() - net.heard > SILENCE_MS) return lostConnection(net);
  net.ticks++;

  if (net.role === "host" && net.countdown > 0) {
    if (--net.countdown === 0) {
      running = true;
      sounds.start();
      fightStarted();
    } else {
      showCountdown();
    }
  }

  if (net.ticks % 2) return;
  if (net.role === "guest") sendToHost();
  else if (net.channel.bufferedAmount < 100000) sendSnapshot();
}

const plain = (ball) => Object.fromEntries(Object.entries(ball).filter(([key, value]) =>
  !/img$/i.test(key) && key !== "isYou" && key !== "playerName" && (value === null || typeof value !== "object")));

function sendSnapshot() {
  const fresh = effects.filter((effect) => !effect.sent);
  for (const effect of fresh) effect.sent = true;

  send({
    type: "state",
    running,
    countdown: net.countdown,
    shake,
    freeze,
    balls: balls.map(plain),
    grab: grab && [balls.indexOf(grab.holder), balls.indexOf(grab.victim)],
    bullets: bullets.map(({ x, y, vx, vy }) => ({ x, y, vx, vy })),
    footballs: footballs.map(({ x, y, spin }) => ({ x, y, spin })),
    thrown: thrown.map(({ type, x, y, spin, image }) => ({ type, x, y, spin, image })),
    lassos: lassos.map((rope) => ({ ...rope, owner: balls.indexOf(rope.owner), target: rope.fetch ? drops.indexOf(rope.target) : balls.indexOf(rope.target) })),
    marks: marks.map((mark) => ({ ticks: mark.ticks, owner: balls.indexOf(mark.owner), target: balls.indexOf(mark.target) })),
    drops,
    effects: fresh,
    ...net.out,
  });
  net.out = { sounds: [], wounds: [] };
}

const linked = (item) => ({ ...item, owner: balls[item.owner], target: balls[item.target] });

function applySnapshot(state) {
  state.balls.forEach((data, i) => {
    const ball = balls[i];
    Object.assign(ball, data);
    ball.gunImg = loadImage(ball.gun);
    ball.batImg = loadImage(ball.bat);
  });
  shake = state.shake;
  freeze = state.freeze;
  grab = state.grab && { holder: balls[state.grab[0]], victim: balls[state.grab[1]] };
  bullets = state.bullets;
  const football = loadImage(fighterNamed("Footballer").football);
  footballs = state.footballs.map((item) => ({ ...item, img: football }));
  thrown = state.thrown.map((item) => ({ ...item, img: loadImage(item.image) }));
  lassos = state.lassos.map((rope) => (rope.fetch ? { ...rope, owner: balls[rope.owner], target: drops[rope.target] } : linked(rope)));
  marks = state.marks.map(linked);
  drops = state.drops;
  effects.push(...state.effects);
  for (const [index, amount] of state.wounds) {
    if (balls[index]) wounds.push({ ball: balls[index], amount });
  }

  running = state.running;
  net.countdown = state.countdown;
  if (net.countdown > 0) showCountdown();
  else if (!net.started) fightStarted();

  for (const [name, args] of state.sounds) {
    if (NET_SOUNDS.includes(name)) sounds[name](...args.map((arg) => (arg && typeof arg === "object" ? balls[arg.ball] : arg)));
  }
}

function applyInput(data) {
  const ball = balls[1];
  const cursor = data.cursor;
  ball.remote.cursor = cursor && Number.isFinite(cursor.x) && Number.isFinite(cursor.y) ? cursor : null;
  ball.remote.held = new Set(data.held.filter((code) => INPUT_KEYS.includes(code)));

  if (!running) return;
  if (INPUT_KEYS.includes(data.press)) pressKey(ball, data.press);
  if (data.click && canAct(ball)) ball.remote.clicked = true;
  if (data.use) pressE(ball);
}

function receive(session, data) {
  session.heard = performance.now();

  if (data.type === "start" && session.role === "guest" && !session.playing) {
    clearTimeout(session.timer);
    session.stop();
    beginMatch(data.host, data.guest);
    return;
  }
  if (!session.playing) return;

  if (data.type === "quit") {
    if (session.started) finishMatch(session.team, "Your opponent left. ");
    else lostConnection(session);
  } else if (data.type === "input" && session.role === "host") {
    applyInput(data);
  } else if (data.type === "state" && session.role === "guest") {
    applySnapshot(data);
  } else if (data.type === "over" && session.role === "guest") {
    finishMatch(data.winner);
  }
}

function onlineResult(winner) {
  if (!net?.playing || net.role !== "host") return;
  sendSnapshot();
  send({ type: "over", winner: winner ?? null });
  finishMatch(winner ?? null);
}

function endMatch(session) {
  session.playing = false;
  running = false;
  freeze = 0;
  clearTimeout(session.timer);
  session.timer = setTimeout(() => requeue(session), REQUEUE_MS);
}

function finishMatch(winner, reason = "") {
  const session = net;
  if (!session?.playing) return;
  endMatch(session);

  let result = "none", text = "Draw.";
  if (winner === session.team) {
    result = "win";
    text = "You win!";
    sounds.win();
  } else if (winner !== null) {
    result = "loss";
    text = "You lose.";
    sounds.lose();
  }
  session.started = false;
  refresh();
  note(`${reason}${text} Next opponent soon...`);

  record(result).then((player) => {
    if (net === session && player) note(`${reason}${text} Win streak: ${player.streak}. Next opponent soon...`);
    showLeaderboard();
  });
}

function lostConnection(session) {
  if (net !== session || !session.playing) return;
  endMatch(session);
  if (session.started) record("none");
  session.started = false;
  refresh();
  note("Connection lost. Your streak didn't change. Finding someone else soon...");
}

function record(result) {
  const name = progress.playerName;
  writes = writes.then(() => {
    const doc = db.collection("players").doc(myId);
    return db.runTransaction(async (tx) => {
      const found = await tx.get(doc);
      const old = found.exists ? found.data() : { streak: 0, best: 0, pending: false };
      let streak = old.streak;
      if (result === "start" && old.pending) streak = 0;
      if (result === "win") streak++;
      if (result === "loss") streak = 0;
      const player = { name, streak, best: Math.max(old.best, streak), pending: result === "start" };
      if (!found.exists && result !== "start") return null;
      tx.set(doc, player);
      return player;
    });
  }).catch((error) => {
    console.warn("Couldn't save your streak", error);
    return null;
  });
  return writes;
}

function close(session) {
  clearTimeout(session.timer);
  session.stop?.();
  session.channel?.close();
  session.peer?.close();
}

function abandon(session) {
  close(session);
  if (session.role !== "host" || !session.ref) return;
  const waiting = db.collection("matchmaking").doc("waiting");
  db.runTransaction(async (tx) => {
    const found = await tx.get(waiting);
    if (found.exists && found.data().matchId === session.ref.id) tx.delete(waiting);
  }).catch(console.warn);
  session.ref.delete().catch(() => {});
}

function leaveOnline() {
  const session = net;
  if (!session) return;
  if (session.playing) {
    send({ type: "quit" });
    if (session.started) record("loss").then(showLeaderboard);
  }
  session.playing = false;
  net = null;
  running = false;
  setTimeout(() => abandon(session), 200);
}

async function showLeaderboard() {
  const table = $("leaderboard");
  const row = (cells, tag = "td") => {
    const line = document.createElement("tr");
    line.append(...cells.map((value) => {
      const cell = document.createElement(tag);
      cell.textContent = value;
      return cell;
    }));
    return line;
  };

  try {
    await connectFirebase();
    const found = await db.collection("players").orderBy("best", "desc").limit(10).get();
    const rows = found.docs.map((doc, i) => {
      const player = doc.data();
      return row([i + 1, player.name + (doc.id === myId ? " (you)" : ""), player.best, player.streak]);
    });
    table.replaceChildren(row(["#", "Name", "Best", "Now"], "th"), ...rows);
  } catch (error) {
    console.warn(error);
    table.replaceChildren(row([`Couldn't load: ${error.message}`]));
  }
}

$("find-match").addEventListener("click", () => {
  $("find-match").blur();
  findMatch();
});

$("leave-match").addEventListener("click", () => {
  leaveOnline();
  setMode("online");
});

window.addEventListener("pagehide", () => {
  if (!net) return;
  if (net.playing) send({ type: "quit" });
  else abandon(net);
});

try {
  const code = "setInterval(() => postMessage(0), 1000 / 60);";
  const ticker = new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })));
  ticker.onmessage = () => {
    if (document.hidden && net?.playing) tick();
  };
} catch (error) {
  console.warn("Couldn't start the background ticker", error);
}
