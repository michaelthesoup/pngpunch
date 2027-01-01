const CLOUD_DELAY = 4000;
const USERNAME_PATTERN = /^[A-Za-z0-9_. -]{1,14}$/;
const ACCOUNT_VIEWS = {
  login: { title: "log in", button: "log in", other: "need an account? sign up", next: "signup", fields: ["email", "password"] },
  signup: { title: "create profile", button: "create profile", other: "already have an account? log in", next: "login", fields: ["username", "email", "password"] },
  username: { title: "pick a username", button: "save", other: "log out", next: null, fields: ["username"] },
};
const ACCOUNT_ERRORS = {
  "auth/email-already-in-use": "that email already has an account",
  "auth/invalid-email": "that email isn't valid",
  "auth/weak-password": "password needs at least 6 characters",
  "auth/invalid-credential": "wrong email or password",
  "auth/wrong-password": "wrong email or password",
  "auth/user-not-found": "wrong email or password",
  "auth/too-many-requests": "too many tries, wait a bit",
  "auth/network-request-failed": "couldn't reach the server",
};

let accountView = "login";
let registering = false;
let cloudTimer = 0;

const field = (name) => $(`account-${name}`);
const explain = (error) => ACCOUNT_ERRORS[error.code] || error.message;

function openAccount(view) {
  accountView = view;
  const { title, button, other, fields } = ACCOUNT_VIEWS[view];
  $("account-title").textContent = title;
  $("account-submit").textContent = button;
  $("account-switch").textContent = other;
  $("account-forgot").hidden = view !== "login";
  for (const name of ["username", "email", "password"]) {
    $(`${name}-field`).hidden = !fields.includes(name);
    field(name).required = fields.includes(name);
  }
  field("password").autocomplete = view === "signup" ? "new-password" : "current-password";
  field("password").value = "";
  $("account-error").textContent = "";
  $("account-screen").hidden = false;
  field(fields[0]).focus();
}

function closeAccount() {
  $("account-screen").hidden = true;
  field("password").value = "";
}

function showAccount() {
  $("logged-out").hidden = Boolean(account);
  $("logged-in").hidden = !account;
  $("account-name").textContent = account ? account.name : "";
}

function readSave(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch (error) {
    return null;
  }
}

function useProgress(data) {
  progress = { ...freshProgress(), ...data };
  round = progress.round;
  lineup = null;
  autoBox.checked = Boolean(progress.autoNext);
  showAccount();
  setMode(mode);
  showLeaderboard();
  submitRound();
}

function uploadSave() {
  clearTimeout(cloudTimer);
  cloudTimer = 0;
  if (!account) return Promise.resolve();
  return db.collection("pngpong_saves").doc(account.uid)
    .set({ name: account.name, data: JSON.stringify(progress), savedAt: progress.savedAt || Date.now() })
    .catch((error) => console.warn("Couldn't upload the save", error));
}

cloudSave = () => {
  if (account && !cloudTimer) cloudTimer = setTimeout(uploadSave, CLOUD_DELAY);
};

async function signIn(user) {
  const found = await db.collection("pngpong_saves").doc(user.uid).get();
  if (!found.exists) return openAccount("username");

  const cloud = found.data();
  const local = readSave(`${SAVE_KEY}:${user.uid}`);
  account = { uid: user.uid, name: cloud.name };
  closeAccount();
  useProgress(local && local.savedAt > cloud.savedAt ? local : JSON.parse(cloud.data));
}

async function claimUsername(user, name) {
  const guest = readSave(SAVE_KEY) || progress;
  const data = { ...freshProgress(), ...guest, savedAt: Date.now() };
  delete data.playerName;

  await db.runTransaction(async (tx) => {
    const taken = db.collection("pngpong_usernames").doc(name.toLowerCase());
    const found = await tx.get(taken);
    if (found.exists && found.data().uid !== user.uid) throw new Error("that username is taken");
    if (!found.exists) tx.set(taken, { uid: user.uid });
    tx.set(db.collection("pngpong_saves").doc(user.uid), { name, data: JSON.stringify(data), savedAt: data.savedAt });
  });

  account = { uid: user.uid, name };
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch (error) {
    console.warn("Couldn't clear the guest save", error);
  }
  useProgress(data);
  save();
}

async function submitAccount() {
  connectFirebase();
  const auth = firebase.auth();
  const email = field("email").value.trim();
  const password = field("password").value;
  const name = field("username").value.trim();

  if (accountView !== "login" && !USERNAME_PATTERN.test(name)) {
    throw new Error("usernames use letters, numbers, spaces, _ . and -");
  }

  if (accountView === "login") {
    await auth.signInWithEmailAndPassword(email, password);
    return;
  }

  if (accountView === "username") {
    await claimUsername(auth.currentUser, name);
    return closeAccount();
  }

  if ((await db.collection("pngpong_usernames").doc(name.toLowerCase()).get()).exists) {
    throw new Error("that username is taken");
  }
  registering = true;
  try {
    const { user } = await auth.createUserWithEmailAndPassword(email, password);
    try {
      await claimUsername(user, name);
    } catch (error) {
      await user.delete().catch(console.warn);
      throw error;
    }
    closeAccount();
  } finally {
    registering = false;
  }
}

async function logOut() {
  if (account) {
    setMode("rounds");
    await writes;
    await uploadSave();
  }
  await firebase.auth().signOut();
  closeAccount();
}

function accountChanged(user) {
  if (registering) return;
  if (user && !user.isAnonymous) {
    if (account?.uid !== user.uid) {
      signIn(user).catch((error) => {
        console.warn(error);
        message.textContent = `Couldn't load your profile: ${explain(error)}`;
      });
    }
  } else if (account) {
    account = null;
    clearTimeout(cloudTimer);
    cloudTimer = 0;
    useProgress(readSave(SAVE_KEY));
  }
}

$("account-box").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("account-submit").disabled = true;
  $("account-error").textContent = "";
  try {
    await submitAccount();
  } catch (error) {
    console.warn(error);
    $("account-error").textContent = explain(error);
  }
  $("account-submit").disabled = false;
});

$("account-switch").addEventListener("click", (event) => {
  event.preventDefault();
  const { next } = ACCOUNT_VIEWS[accountView];
  if (next) openAccount(next);
  else logOut();
});

$("account-forgot").addEventListener("click", async (event) => {
  event.preventDefault();
  const email = field("email").value.trim();
  if (!email) {
    $("account-error").textContent = "type your email first";
    return;
  }
  try {
    connectFirebase();
    await firebase.auth().sendPasswordResetEmail(email);
    $("account-error").textContent = "check your email for a reset link";
  } catch (error) {
    $("account-error").textContent = explain(error);
  }
});

$("account-close").addEventListener("click", () => {
  if (accountView === "username") logOut();
  else closeAccount();
});

$("open-login").addEventListener("click", () => openAccount("login"));
$("open-signup").addEventListener("click", () => openAccount("signup"));
$("log-out").addEventListener("click", logOut);

window.addEventListener("pagehide", () => {
  if (cloudTimer) uploadSave();
});

try {
  connectFirebase();
  firebase.auth().onAuthStateChanged(accountChanged);
} catch (error) {
  console.warn(`Accounts are off: ${error.message}`);
}
