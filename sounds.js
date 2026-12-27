const loaded = {};

function load(path) {
  if (!loaded[path]) {
    loaded[path] = new Audio(path);
    loaded[path].preload = "auto";
  }
  return loaded[path];
}

const players = {};

function playFile(path, onFail) {
  if (!path || !document.getElementById("sound").checked) return;
  if (load(path).error) return;
  players[path] ??= { next: 0, list: [0, 1, 2, 3].map(() => new Audio(path)) };
  const pool = players[path];
  const audio = pool.list[pool.next++ % pool.list.length];
  audio.currentTime = 0;
  audio.play().catch(() => {
    console.warn("Couldn't play " + path);
    if (onFail) onFail();
  });
}

function working(fighter) {
  return (fighter.hitSounds || []).filter((path) => !load(path).error);
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];

function playHit(winner, loser) {
  let choices = working(winner);
  if (!choices.length) choices = working(loser);
  if (!choices.length && !load("sound/hit.mp3").error) choices = ["sound/hit.mp3"];
  const spares = FIGHTERS.flatMap(working);
  if (!choices.length) choices = spares;
  playFile(pick(choices), () => playFile(pick(spares)));
}

const sounds = {
  start: () => playFile("sound/start.mp3"),
  hit: playHit,
  parry: (a, b) => (load("sound/parry.mp3").error ? playHit(a, b) : playFile("sound/parry.mp3")),
  block: (a, b) => (load("sound/block.mp3").error ? playHit(b, a) : playFile("sound/block.mp3")),
  shot: (path) => playFile(path),
  win: () => {
    playFile("sound/start.mp3");
    playFile("sound/win.mp3");
  },
};

["sound/start.mp3", "sound/hit.mp3", "sound/parry.mp3", "sound/block.mp3", "sound/win.mp3"].forEach(load);
FIGHTERS.forEach((fighter) => {
  (fighter.hitSounds || []).forEach(load);
  if (fighter.shotSound) load(fighter.shotSound);
  if (fighter.kickSound) load(fighter.kickSound);
});
