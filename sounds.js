const loaded = {};

function load(path) {
  if (!loaded[path]) {
    loaded[path] = new Audio(path);
    loaded[path].preload = "auto";
  }
  return loaded[path];
}

const players = {};

function playFile(path, onFail, volume = 1) {
  if (!path || !document.getElementById("sound").checked) return;
  if (load(path).error) return;
  players[path] ??= { next: 0, list: [0, 1, 2, 3].map(() => new Audio(path)) };
  const pool = players[path];
  const audio = pool.list[pool.next++ % pool.list.length];
  audio.currentTime = 0;
  audio.volume = volume;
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

const WARN_SOUND = "sound/deadshot_warning.mp3";
const WARN_VOLUME = 0.3;

const RESULT_TYPES = ["mp3", "wav", "ogg", "m4a"];
const resultPaths = (name) => RESULT_TYPES.map((type) => `sound/${name}.${type}`);
const findResult = (name) => resultPaths(name).find((path) => !load(path).error);

const RESULT_DELAY = 600;

function playResult(name) {
  const path = findResult(name);
  if (!path || !document.getElementById("sound").checked) return;
  setTimeout(() => {
    const audio = load(path);
    audio.currentTime = 0;
    audio.play().catch((error) => console.warn(`Couldn't play ${path}: ${error.message}`));
  }, RESULT_DELAY);
}

const screamPath = (name) => `sound/${name.toLowerCase()}_scream.mp3`;

const sounds = {
  scream: (ball) => playFile(screamPath(ball.name)),
  start: () => playFile("sound/start.mp3"),
  hit: playHit,
  parry: (a, b) => (load("sound/parry.mp3").error ? playHit(a, b) : playFile("sound/parry.mp3")),
  block: (a, b) => (load("sound/block.mp3").error ? playHit(b, a) : playFile("sound/block.mp3")),
  shot: (path) => playFile(path),
  reload: (path) => playFile(path),
  warn: () => playFile(WARN_SOUND, null, WARN_VOLUME),
  strike: (a, b) => (load(a.strikeSound).error ? playHit(a, b) : playFile(a.strikeSound)),
  win: () => playResult("win"),
  lose: () => playResult("lose"),
};

["sound/start.mp3", "sound/hit.mp3", "sound/parry.mp3", "sound/block.mp3", WARN_SOUND].forEach(load);
["boss", "horse", "slam", "sword_drop"].forEach((name) => load(`sound/${name}.mp3`));
["win", "lose"].flatMap(resultPaths).forEach(load);
FIGHTERS.forEach((fighter) => {
  load(screamPath(fighter.name));
  (fighter.hitSounds || []).forEach(load);
  if (fighter.shotSound) load(fighter.shotSound);
  if (fighter.reloadSound) load(fighter.reloadSound);
  if (fighter.kickSound) load(fighter.kickSound);
  if (fighter.swingSound) load(fighter.swingSound);
  if (fighter.cleaveSound) load(fighter.cleaveSound);
  if (fighter.strikeSound) load(fighter.strikeSound);
});
