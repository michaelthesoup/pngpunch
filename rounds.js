const SHOP = [
  { name: "Guy", price: 0 },
  { name: "Thug", price: 30 },
  { name: "Boxer", price: 100 },
  { name: "Wrestler", price: 250 },
  { name: "Gunman", price: 500 },
  { name: "Footballer", price: 650 },
  { name: "Cowboy", price: 800 },
  { name: "Knight", price: 900 },
  { name: "Gorilla", price: 5000 },
];

const ENEMIES = {
  Guy:      { fighter: "Guy",      health: 0.75, damage: 0.75, coins: 10, cost: 1,   from: 4 },
  BatGuy:   { fighter: "Guy",      health: 0.75, damage: 0.45, coins: 15, cost: 1.5, from: 4, bat: true },
  Thug:     { fighter: "Thug",     health: 0.55, damage: 0.45, coins: 20, cost: 2,   from: 5 },
  Wrestler: { fighter: "Wrestler", health: 0.8,  damage: 0.75, coins: 40, cost: 3.5, from: 6 },
  Boxer:    { fighter: "Boxer",    health: 0.85, damage: 0.75, coins: 50, cost: 3.5, from: 7 },
  Gunman:   { fighter: "Gunman",   health: 0.8,  damage: 0.65, coins: 60, cost: 4,   from: 8 },
  Footballer: { fighter: "Footballer", health: 0.8, damage: 0.65, coins: 60, cost: 4, from: 8 },
  Cowboy:   { fighter: "Cowboy",   health: 0.8,  damage: 0.6,  coins: 75, cost: 5,   from: 10 },
  Knight:   { fighter: "Knight",   health: 0.8,  damage: 0.55, coins: 70, cost: 4.5, from: 9 },
};
const MAX_ENEMIES = 4;
const MAX_ENEMY_LEVEL = 10;
const HEALTH_PER_LEVEL = 0.08;
const DAMAGE_PER_LEVEL = 0.06;

function enemiesForRound(n) {
  if (n === 1) return ["Guy"];
  if (n === 2) return ["BatGuy"];
  if (n === 3) return ["Guy", "Guy"];

  let budget = 2.5 + (n - 4) * 0.7;
  const picked = [];
  while (picked.length < MAX_ENEMIES) {
    const choices = Object.keys(ENEMIES).filter(
      (key) => ENEMIES[key].from <= n && ENEMIES[key].cost <= budget
    );
    if (!choices.length) break;
    const choice = choices[Math.floor(Math.random() * choices.length)];
    picked.push(choice);
    budget -= ENEMIES[choice].cost;
  }
  return picked;
}

const MAX_LEVEL = 99;
const POINTS_PER_LEVEL = 3;
const XP_PER_HIT = 1;
const xpForNextLevel = (level) => 5 + level * 5;

const SKILLS = {
  health:    { label: "Health",    perPoint: 5,    text: "+5 health" },
  attack:    { label: "Attack",    perPoint: 0.04, text: "+4% damage" },
  dexterity: { label: "Dexterity", perPoint: 0.4,  text: "+0.4 dexterity, better dash back chance" },
};

const SAVE_KEY = "ball-battle-save-2";
let progress = { coins: 0, owned: ["Guy"], selected: "Guy", best: 0, round: 1, skills: {}, playerName: "" };
try {
  progress = { ...progress, ...JSON.parse(localStorage.getItem(SAVE_KEY)) };
} catch (error) {
  console.warn("Couldn't read the save", error);
}

function save() {
  progress.round = round;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
  } catch (error) {
    console.warn("Couldn't save", error);
  }
}

function skillsFor(name) {
  progress.skills[name] ??= { level: 1, xp: 0, points: 0, health: 0, attack: 0, dexterity: 0 };
  return progress.skills[name];
}

function onHit(attacker) {
  if (mode !== "rounds" || attacker !== balls[0]) return;
  const skills = skillsFor(progress.selected);
  if (skills.level >= MAX_LEVEL) return;

  skills.xp += XP_PER_HIT;
  if (skills.xp >= xpForNextLevel(skills.level)) {
    skills.xp = 0;
    skills.level++;
    skills.points += POINTS_PER_LEVEL;
    attacker.level = skills.level;
    addShout("LEVEL UP!", attacker);
  }
  save();
  buildSkills();
}

function buildSkills() {
  const skills = skillsFor(progress.selected);
  const maxed = skills.level >= MAX_LEVEL;
  $("skill-title").textContent = `${progress.selected}: level ${skills.level}`;
  $("skill-xp").textContent = maxed ? "Max level" : `XP: ${skills.xp} / ${xpForNextLevel(skills.level)}`;
  const chance = refundChance(levelledFighter(progress.selected).dexterity);
  $("skill-dashes").textContent = `Dash back chance: ${Math.round(chance * 100)}%`;
  $("skill-points").textContent = `Skill points: ${skills.points}`;

  skillRows ??= Object.entries(SKILLS).map(([key, skill]) => {
    const row = document.createElement("li");
    const label = document.createElement("span");
    const makeButton = (text, change) => {
      const button = document.createElement("button");
      button.textContent = text;
      button.title = skill.text;
      button.addEventListener("click", () => {
        const current = skillsFor(progress.selected);
        current.points -= change;
        current[key] += change;
        save();
        if (running) applySkills();
        else setMode(mode);
        buildSkills();
        button.blur();
      });
      return button;
    };
    const minus = makeButton("-", -1);
    const plus = makeButton("+", 1);
    row.append(label, minus, " ", plus);
    $("skill-list").append(row);
    return { key, skill, label, minus, plus };
  });

  for (const { key, skill, label, minus, plus } of skillRows) {
    label.textContent = `${skill.label}: ${skills[key]} `;
    minus.disabled = skills[key] < 1;
    plus.disabled = skills.points < 1;
  }
}

let skillRows = null;

function applySkills() {
  const player = balls[0];
  const fighter = levelledFighter(progress.selected);
  const gained = fighter.health - player.maxHealth;
  player.maxHealth = fighter.health;
  player.health = Math.max(1, Math.min(fighter.health, player.health + gained));
  for (const key of ["damage", "dexterity", "attackBoost", "batDamage", "swordDamage", "bulletDamage", "burstDamage", "ballDamage"]) {
    if (fighter[key]) player[key] = fighter[key];
  }
  if (fighter.sword) player.batDamage = fighter.swordDamage;
  if (player.holding) equip(player, player.holding);
}

function levelledFighter(name) {
  const base = fighterNamed(name);
  const skills = skillsFor(name);
  const boost = 1 + skills.attack * SKILLS.attack.perPoint;
  const fighter = {
    ...base,
    health: base.health + skills.health * SKILLS.health.perPoint,
    damage: base.damage * boost,
    dexterity: base.dexterity + skills.dexterity * SKILLS.dexterity.perPoint,
    attackBoost: boost,
    level: skills.level,
  };
  for (const key of ["batDamage", "swordDamage", "bulletDamage", "burstDamage", "ballDamage"]) {
    if (base[key]) fighter[key] = base[key] * boost;
  }
  return fighter;
}

let mode = "rounds";
let round = progress.round;

const fighterNamed = (name) => FIGHTERS.find((fighter) => fighter.name === name);
const slider = $("arena-size");

let lineup = null;

function enemyFighter(name) {
  const scale = ENEMIES[name];
  const level = 1 + Math.floor(Math.random() ** 2 * Math.min(MAX_ENEMY_LEVEL, round));
  const toughness = 1 + (level - 1) * HEALTH_PER_LEVEL;
  const strength = 1 + (level - 1) * DAMAGE_PER_LEVEL;
  let base = fighterNamed(scale.fighter);
  if (scale.bat) {
    const thug = fighterNamed("Thug");
    base = { ...base, bat: thug.bat, batDamage: thug.batDamage };
  }
  const enemy = {
    ...base,
    level,
    attackBoost: scale.damage * strength,
    health: Math.round(base.health * scale.health * toughness),
    armor: base.armor && Math.round(base.armor * scale.health * toughness),
    damage: base.damage * scale.damage * strength,
    coins: scale.coins,
  };
  for (const key of ["batDamage", "swordDamage", "bulletDamage", "burstDamage", "ballDamage"]) {
    if (base[key]) enemy[key] = base[key] * scale.damage * strength;
  }
  return enemy;
}

function setupRound() {
  resizeArena(ROUND_ARENA);
  setupFight([{ fighter: levelledFighter(progress.selected), team: 0, x: ARENA / 2, y: ARENA / 2 }]);
  const player = balls[0];
  player.isYou = true;
  player.health = player.lastHealth = Math.max(1, Math.round(player.maxHealth * (progress.health ?? 1)));
}

const MAX_OPPONENTS = 10;
const foePicker = $("pick-foe");
const countBox = $("foe-count");

function fillPickers() {
  const chosenFoe = foePicker.value || "Guy";
  foePicker.replaceChildren(...FIGHTERS.map((fighter) => new Option(fighter.name, fighter.name)));
  foePicker.value = chosenFoe;
}

function setupSandbox() {
  const count = Math.max(1, Math.min(MAX_OPPONENTS, Math.round(Number(countBox.value)) || 1));
  countBox.value = count;
  const entries = [{ fighter: levelledFighter(progress.selected), team: 0, x: ARENA * 0.15, y: ARENA / 2 }];

  for (let i = 0; i < count; i++) {
    const column = Math.floor(i / 5);
    const inColumn = Math.min(5, count - column * 5);
    entries.push({
      fighter: fighterNamed(foePicker.value),
      team: 1,
      x: ARENA * (0.85 - column * 0.2),
      y: (ARENA * ((i % 5) + 1)) / (inColumn + 1),
    });
  }
  setupFight(entries);
  balls[0].isYou = true;
}

function onKill(ball) {
  if (mode !== "rounds" || ball.team !== 1) return;
  progress.coins += ball.coins;
  effects.push({ type: "number", text: `+${ball.coins} coins`, x: ball.x, y: ball.y, age: 0, life: 70, big: false });
  save();
  refresh();
}

function onFightEnd(winningTeam) {
  if (mode === "sandbox") {
    message.textContent = winningTeam === 0
      ? `K.O.! ${displayName(balls[0])} wins!`
      : "You were knocked out!";
  } else {
    lineup = null;
    message.textContent = `You were knocked out on round ${round}. Your coins are safe.`;
    round = 1;
    progress.health = 1;
  }
  save();
  refresh();
}

let editingName = false;

function displayName(ball) {
  if (ball.playerName) return ball.playerName;
  return ball.isYou && progress.playerName ? progress.playerName : ball.name;
}

$("name-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("name-input").value.trim();
  if (!name) return;
  progress.playerName = name;
  editingName = false;
  save();
  refresh();
});

$("change-name").addEventListener("click", () => {
  editingName = true;
  $("name-input").value = progress.playerName;
  refresh();
});

let shownStats = "";

let shownCondition = "";

function updateCondition(ball) {
  const share = ball.health / ball.maxHealth;
  $("health-text").textContent = `Health ${ball.health} / ${ball.maxHealth}`;
  $("health-fill").style.width = `${share * 100}%`;
  $("armor-bar").hidden = !ball.maxArmor;
  if (ball.maxArmor) $("armor-fill").style.width = `${(ball.armor / ball.maxArmor) * 100}%`;

  const items = [ball.health <= 0 ? "Dead" : share < DRIP_BELOW ? "Critical" : share < 0.7 ? "Hurt" : "Healthy"];
  if (ball.bleeding) items.push(`Bleeding ${ball.bleeding}x`);
  if (ball.bludgeoned) items.push(`Bludgeoned ${ball.bludgeoned}x`);

  const text = items.join();
  if (text === shownCondition) return;
  shownCondition = text;
  $("condition").replaceChildren(...items.map((item) => {
    const line = document.createElement("li");
    line.textContent = item;
    return line;
  }));
}

function updateStats() {
  const ball = controlled || balls.find((b) => b.isYou) || balls[0];
  if (!ball) return;
  const tidy = (number) => Math.round(number * 10) / 10;

  const rows = [
    ...(ball.maxArmor ? [["Shield", `${ball.armor} / ${ball.maxArmor}`]] : []),
    ["Dashes", `${ball.charges} / ${ball.dashes}`],
    ["Punch", ball.noPunch ? "None" : tidy(ball.damage)],
    ["Dexterity", tidy(ball.dexterity)],
    ["Speed", ball.speed],
    ["Knockback", ball.knockback],
  ];
  if (ball.bat) rows.push([ball.sword ? "Sword" : "Bat", tidy(ball.batDamage)]);
  if (ball.gun) rows.push(["Bullet", tidy(ball.bulletDamage)], ["Ammo", `${ball.ammo} / ${ball.reserve}`]);
  if (ball.football) rows.push(["Football", tidy(ball.ballDamage)]);
  rows.push(["Combo", ball.combo]);

  updateCondition(ball);

  const portrait = $("portrait");
  if (portrait.getAttribute("src") !== ball.image) {
    portrait.classList.remove("missing");
    portrait.src = ball.image;
  }

  const text = JSON.stringify(rows);
  if (text === shownStats) return;
  shownStats = text;

  $("stats").replaceChildren(...rows.map(([label, value]) => {
    const line = document.createElement("tr");
    const heading = document.createElement("th");
    const cell = document.createElement("td");
    heading.textContent = label;
    cell.textContent = value;
    line.append(heading, cell);
    return line;
  }));
}

function buildShop() {
  const list = $("shop-list");
  list.innerHTML = "";
  const next = SHOP.find((item) => !progress.owned.includes(item.name));

  for (const item of SHOP) {
    const fighter = fighterNamed(item.name);
    const owned = progress.owned.includes(item.name);
    const row = document.createElement("li");

    const picture = document.createElement("img");
    picture.src = fighter.image;
    picture.alt = "";
    picture.onerror = () => picture.classList.add("missing");
    if (!owned) picture.classList.add("locked");

    const name = document.createElement("div");
    name.textContent = owned || item === next ? item.name : "???";

    const button = document.createElement("button");
    if (owned) {
      const chosen = progress.selected === item.name;
      button.textContent = chosen ? "Selected" : "Select";
      button.disabled = chosen || (running && !resting) || onlineBusy();
    } else {
      button.textContent = `Buy: ${item.price} coins`;
      button.disabled = item !== next || progress.coins < item.price;
    }
    button.addEventListener("click", () => {
      if (!owned) {
        progress.coins -= item.price;
        progress.owned.push(item.name);
      }
      const free = !running && !onlineBusy();
      if (free || resting) progress.selected = item.name;
      save();
      if (free) setMode(mode);
      else if (resting) swapPlayer();
      refresh();
    });

    const level = document.createElement("div");
    if (owned) level.textContent = `Level ${skillsFor(item.name).level}`;

    row.append(picture, name, level, button);
    list.append(row);
  }
}

function refresh() {
  const rounds = mode === "rounds";
  const online = mode === "online";
  $("sandbox-controls").hidden = mode !== "sandbox";
  $("round-info").hidden = !rounds;
  $("online-controls").hidden = !online;
  $("skills").hidden = online;
  $("mode-rounds").disabled = rounds;
  $("mode-sandbox").disabled = mode === "sandbox";
  $("mode-online").disabled = online;
  $("status").textContent = `Round ${round} | Coins: ${progress.coins} | Best: ${progress.best}`;
  $("start").hidden = online;
  $("start").textContent = rounds ? `Start round ${round}` : "Start";
  $("start").disabled = rounds && ((running && !resting) || !progress.playerName);
  $("auto-label").hidden = !rounds;
  const naming = !progress.playerName || editingName;
  $("name-form").hidden = !naming;
  $("change-name").hidden = naming;
  $("change-name").disabled = running && !resting;
  $("stop").hidden = online || rounds || !running;
  cheatsAllowed(!online);
  buildShop();
  buildSkills();
  refreshOnline();
}

function setMode(newMode) {
  if (mode === "online" && newMode !== "online") leaveOnline();
  mode = newMode;
  running = false;
  if (mode === "rounds") {
    setupRound();
    message.textContent = "Press Start round.";
  } else if (mode === "online") {
    setupLobby();
    message.textContent = "Press Find opponent.";
  } else {
    resizeArena(Number(slider.value));
    fillPickers();
    setupSandbox();
    message.textContent = "Pick your opponents and press Start.";
  }
  refresh();
  if (mode === "online") showLeaderboard();
}

function startFight() {
  $("start").blur();
  if (mode === "rounds") {
    if (!resting) setupRound();
    running = true;
    sendWave();
  } else {
    setupSandbox();
    running = true;
    message.textContent = "Fight!";
    sounds.start();
  }
  refresh();
}

$("start").addEventListener("click", startFight);

$("stop").addEventListener("click", () => setMode(mode));

const autoBox = $("auto-next");
autoBox.checked = Boolean(progress.autoNext);
autoBox.addEventListener("change", () => {
  progress.autoNext = autoBox.checked;
  save();
  if (resting) breakTimer = autoBox.checked ? BREAK_TICKS : 0;
  autoBox.blur();
});

function onDash() {
  if (round === 1) tutorialDone = true;
}

function onParry() {
  if (round === 2) tutorialDone = true;
}

$("mode-rounds").addEventListener("click", () => setMode("rounds"));
$("mode-sandbox").addEventListener("click", () => setMode("sandbox"));
$("mode-online").addEventListener("click", () => setMode("online"));

$("reset-save").addEventListener("click", () => {
  if (!confirm("Erase your coins and unlocked characters?")) return;
  progress = { coins: 0, owned: ["Guy"], selected: "Guy", best: 0, round: 1, skills: {},
               playerName: progress.playerName };
  round = 1;
  lineup = null;
  save();
  setMode("rounds");
});

foePicker.addEventListener("change", () => {
  foePicker.blur();
  setMode("sandbox");
});
countBox.addEventListener("change", () => setMode("sandbox"));

slider.addEventListener("input", () => {
  $("arena-label").textContent = slider.value;
  setMode("sandbox");
});

setMode("rounds");
requestAnimationFrame(loop);
