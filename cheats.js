const cheatForm = $("cheat-form");
const cheatNote = $("cheat-note");

const cheatsEnabled = location.protocol === "file:" || ["localhost", "127.0.0.1"].includes(location.hostname) ||
  new URLSearchParams(location.search).has("cheats");

function cheatsAllowed(allowed) {
  cheatForm.hidden = !(allowed && cheatsEnabled);
}

cheatsAllowed(true);

const CHEATS = {
  coins(amount) {
    progress.coins = Math.max(0, progress.coins + amount);
    return `Coins: ${progress.coins}`;
  },
  level(amount) {
    const skills = skillsFor(progress.selected);
    skills.level = Math.max(1, Math.min(MAX_LEVEL, amount));
    skills.xp = 0;
    const total = (skills.level - 1) * POINTS_PER_LEVEL;
    if (skills.health + skills.attack + skills.dexterity > total) {
      skills.health = skills.attack = skills.dexterity = 0;
    }
    skills.points = total - skills.health - skills.attack - skills.dexterity;
    return `${progress.selected} is level ${skills.level}`;
  },
  points(amount) {
    const skills = skillsFor(progress.selected);
    skills.points = Math.max(0, skills.points + amount);
    return `Skill points: ${skills.points}`;
  },
  round(amount) {
    round = Math.max(1, amount);
    return `Now on round ${round}`;
  },
  unlock() {
    progress.owned = SHOP.map((item) => item.name);
    return "All characters unlocked";
  },
};

cheatForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const [command, value] = $("cheat-input").value.trim().toLowerCase().split(/\s+/);
  const amount = Math.round(Number(value));

  if (command === "win" || command === "lose") {
    const path = findResult(command);
    if (!path) {
      cheatNote.textContent = `Couldn't load sound/${command}.mp3`;
      return;
    }
    const audio = load(path);
    audio.currentTime = 0;
    audio.play()
      .then(() => { cheatNote.textContent = `Playing ${path}, ${audio.duration.toFixed(1)} seconds long`; })
      .catch((error) => { cheatNote.textContent = `${path} failed: ${error.message}`; });
    return;
  }

  if (!Object.hasOwn(CHEATS, command) || (command !== "unlock" && !Number.isFinite(amount))) {
    cheatNote.textContent = "Unknown command";
    return;
  }
  const result = CHEATS[command](amount);
  progress.cheated = true;
  save();
  setMode(mode);
  cheatNote.textContent = result;
  $("cheat-input").value = "";
  $("cheat-input").blur();
});
