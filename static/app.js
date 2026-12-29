const $ = (id) => document.getElementById(id);

const ICONS = {
  mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>',
  stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>',
};

const TEXT = {
  looking: "Photo dekh rahe hain…",
  nothingSeen: "Photo mein kuch saaf nahi dikha. Cheezein khud likh dijiye.",
  badPhoto: "Ye photo khul nahi paayi. JPEG ya PNG chuniye.",
  photoFailed: "Photo padhi nahi ja saki. Cheezein khud likh dijiye.",
  noQuestion: "Pehle apna sawaal boliye ya likhiye.",
  noReply: "Pehle apne shabdon mein samjhaiye.",
  thinking: "Aapki misaal soch rahe hain…",
  rethinking: "Aasaan shabdon mein nayi misaal soch rahe hain…",
  checking: "Aapka jawaab dekh rahe hain…",
  voicing: "Awaaz taiyaar ho rahi hai…",
  pressPlay: "Sunne ke liye play dabaiye.",
  hearing: "Aapki baat likh rahe hain…",
  silent: "Kuch sunaai nahi diya. Phir se boliye.",
  noRecording: "Yahan recording nahi ho sakti. Likhkar bataiye.",
  micBlocked: "Mic ki permission nahi mili. Browser mein mic on kijiye, ya likhkar bataiye.",
  failed: "Kuch gadbad hui. Phir se koshish kijiye.",
};

const VERDICTS = {
  understood: "Bahut badhiya, aap samajh gaye!",
  partly: "Aap sahi raaste par hain",
  not_yet: "Ek baar aur koshish karte hain",
};

// An expected problem whose message is already written for the learner.
class Notice extends Error {}

function say(where, message = "", kind = "", detail = "") {
  $(where).className = `status ${kind}`;
  $(where).replaceChildren();
  if (!message) return;
  const main = document.createElement("strong");
  main.textContent = message;
  $(where).append(main);
  if (detail) {
    const small = document.createElement("span");
    small.lang = "en";
    small.textContent = detail;
    $(where).append(small);
  }
}

// Other errors keep the server's exact message underneath.
function sayError(where, err, fallback = TEXT.failed) {
  if (err instanceof Notice) say(where, err.message, "bad");
  else say(where, fallback, "bad", err.message);
}

let locked = false;

function lock(on) {
  locked = on;
  document.querySelectorAll("[data-lock]").forEach((el) => (el.disabled = on));
}

async function post(url, body) {
  const isBlob = body instanceof Blob;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": isBlob ? body.type : "application/json" },
    body: isBlob ? body : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.detail === "string" ? data.detail : `Request failed: ${res.status}`);
  }
  return data;
}

// ---- Audio player ----

function setupPlayer(id) {
  const root = $(id);
  const audio = new Audio();
  const button = document.createElement("button");
  const seek = document.createElement("input");
  const time = document.createElement("output");
  button.type = "button";
  Object.assign(seek, { type: "range", min: 0, max: 100, step: 0.1, value: 0 });
  seek.setAttribute("aria-label", "Awaaz mein aage peeche jaiye");
  root.append(button, seek, time);

  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  function draw() {
    const total = Number.isFinite(audio.duration) ? audio.duration : 0;
    seek.value = total ? (audio.currentTime / total) * 100 : 0;
    time.textContent = `${clock(audio.currentTime)} / ${clock(total)}`;
    button.innerHTML = audio.paused ? ICONS.play : ICONS.pause;
    button.setAttribute("aria-label", audio.paused ? "Suniye" : "Rokiye");
  }
  for (const name of ["play", "pause", "ended", "timeupdate", "loadedmetadata", "seeked"]) audio.addEventListener(name, draw);
  seek.addEventListener("input", () => {
    if (Number.isFinite(audio.duration)) audio.currentTime = (seek.value / 100) * audio.duration;
  });
  button.addEventListener("click", () => {
    if (!audio.paused) return audio.pause();
    stopAudio();
    audio.play().catch(() => {});
  });
  draw();
  return { root, audio };
}

const answerPlayer = setupPlayer("answerPlayer");
const feedbackPlayer = setupPlayer("feedbackPlayer");

function stopAudio() {
  answerPlayer.audio.pause();
  feedbackPlayer.audio.pause();
}

async function speak(text, player, where) {
  say(where, TEXT.voicing, "busy");
  const { audio, mime } = await post("/api/speak", { text });
  player.audio.src = `data:${mime};base64,${audio}`;
  player.root.hidden = false;
  say(where);
  // Browsers may block autoplay; the play button stays available.
  player.audio.play().catch(() => say(where, TEXT.pressPlay));
}

function reveal(id) {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  $(id).scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
}

// ---- Photo and the things in it ----

const MAX_THINGS = 12;
let things = [];

function drawThings() {
  $("tags").replaceChildren(...things.map((name, i) => {
    const tag = document.createElement("li");
    const remove = document.createElement("button");
    tag.append(name);
    remove.type = "button";
    remove.textContent = "×";
    remove.dataset.lock = "";
    remove.disabled = locked;
    remove.setAttribute("aria-label", `${name} hataiye`);
    remove.addEventListener("click", () => {
      things.splice(i, 1);
      drawThings();
      $("newThing").focus();
    });
    tag.append(remove);
    return tag;
  }));
}

function addThings(text) {
  for (const part of text.split(/[,\n]/)) {
    const name = part.trim().slice(0, 60);
    if (name && !things.includes(name) && things.length < MAX_THINGS) things.push(name);
  }
  drawThings();
}

function addTyped() {
  addThings($("newThing").value);
  $("newThing").value = "";
}

$("addThing").addEventListener("click", addTyped);
$("newThing").addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.isComposing) return;
  event.preventDefault();
  addTyped();
});

// Shrinking in the browser saves tokens and also drops location data stored in the photo.
async function shrink(file, maxSide = 768) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no image"))), "image/jpeg", 0.8));
}

let previewUrl = null;

async function usePhoto(file) {
  if (!file || locked) return;
  lock(true);
  try {
    const small = await shrink(file).catch(() => {
      throw new Notice(TEXT.badPhoto);
    });
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(small);
    $("preview").src = previewUrl;
    $("preview").hidden = $("change").hidden = false;
    $("dropText").hidden = true;
    $("drop").classList.add("has");
    things = [];
    drawThings();
    say("photoStatus", TEXT.looking, "busy");
    const { objects } = await post("/api/objects", small);
    addThings(objects);
    say("photoStatus", things.length ? "" : TEXT.nothingSeen);
  } catch (err) {
    sayError("photoStatus", err, TEXT.photoFailed);
  } finally {
    if (previewUrl) $("things").hidden = false;
    $("photo").value = ""; // lets the same photo be chosen again
    lock(false);
  }
}

$("photo").addEventListener("change", () => usePhoto($("photo").files[0]));
for (const name of ["dragover", "dragleave", "drop"]) {
  $("drop").addEventListener(name, (event) => {
    event.preventDefault();
    $("drop").classList.toggle("over", name === "dragover" && !locked);
    if (name === "drop") usePhoto(event.dataTransfer.files[0]);
  });
}

// ---- Microphone ----

const MAX_RECORD_SECONDS = 28; // Saaras accepts up to 30 seconds per request

// Turns a button into a record/stop toggle that fills a text box and submits its form.
function setupMic({ button, idleText, box, form, where }) {
  let recorder = null;

  function label(icon, text, pressed) {
    $(button).innerHTML = ICONS[icon];
    $(button).append(text);
    $(button).setAttribute("aria-pressed", String(pressed));
  }

  function idle() {
    recorder = null;
    label("mic", idleText, false);
    lock(false);
  }

  label("mic", idleText, false);

  $(button).addEventListener("click", async () => {
    if (recorder) {
      if (recorder.state === "recording") recorder.stop();
      return;
    }
    if (!navigator.mediaDevices || !window.MediaRecorder) return say(where, TEXT.noRecording, "bad");
    lock(true);
    stopAudio();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      idle();
      return say(where, TEXT.micBlocked, "bad");
    }

    let timer;
    try {
      const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"]
        .find((t) => MediaRecorder.isTypeSupported(t));
      const chunks = [];
      recorder = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 32000 });
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = async () => {
        clearInterval(timer);
        stream.getTracks().forEach((track) => track.stop());
        $(button).disabled = true;
        try {
          say(where, TEXT.hearing, "busy");
          const { text } = await post("/api/transcribe", new Blob(chunks, { type: recorder.mimeType }));
          if (!text) throw new Notice(TEXT.silent);
          $(box).value = text.slice(0, $(box).maxLength);
          idle();
          $(form).requestSubmit();
        } catch (err) {
          idle();
          sayError(where, err);
        }
      };
      recorder.start();
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      idle();
      return say(where, TEXT.noRecording, "bad");
    }

    let left = MAX_RECORD_SECONDS;
    const count = () => say(where, `Boliye… ${left} second baaki`);
    label("stop", "Ho gaya", true);
    $(button).disabled = false;
    count();
    timer = setInterval(() => {
      left -= 1;
      if (left <= 0) recorder.stop();
      else count();
    }, 1000);
  });
}

setupMic({ button: "mic", idleText: "Bolkar puchiye", box: "question", form: "form", where: "status" });
setupMic({ button: "replyMic", idleText: "Bolkar samjhaiye", box: "reply", form: "replyForm", where: "replyStatus" });

// ---- Lesson ----

document.querySelectorAll("[data-q]").forEach((idea) =>
  idea.addEventListener("click", () => {
    $("question").value = idea.dataset.q;
    $("ask").focus();
  }));

// The page shows Hinglish. The server and the voice get the original Hindi.
let lesson = null;
let explained = []; // every explanation of this question, so a retry repeats none of them
const MAX_PREVIOUS = 5; // the server accepts no more than this
let nextTry = null; // the next explanation, written while the learner listens to this one

function writeAgain() {
  return post("/api/explain", { question: lesson.question, previous: explained.slice(-MAX_PREVIOUS) });
}

// A retry takes about 25 seconds to write. Starting early costs tokens even if it is never used, but saves the wait.
function prepareNext() {
  nextTry = writeAgain();
  nextTry.catch(() => {}); // if this fails, the click tries once more and shows any error
}

$("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (locked) return;
  const question = $("question").value.trim();
  if (!question) return say("status", TEXT.noQuestion, "bad");
  addTyped();

  lock(true);
  stopAudio();
  $("answer").hidden = $("feedback").hidden = answerPlayer.root.hidden = true;
  $("reply").value = "";
  say("replyStatus");
  say("againStatus");
  try {
    say("status", TEXT.thinking, "busy");
    const { text, hinglish } = await post("/api/explain", { question, objects: things.join(", ") });
    lesson = { question, explanation: text };
    explained = [text];
    prepareNext();
    $("answerText").textContent = hinglish;
    $("answer").hidden = false;
    reveal("answer");
    await speak(text, answerPlayer, "status");
  } catch (err) {
    sayError("status", err);
  } finally {
    lock(false);
  }
});

// Same question, new example. The old answer stays on screen until the new one is ready.
$("again").addEventListener("click", async () => {
  if (locked || !lesson) return;
  lock(true);
  stopAudio();
  try {
    say("againStatus", TEXT.rethinking, "busy");
    const { text, hinglish } = await (nextTry ? nextTry.catch(writeAgain) : writeAgain());
    lesson = { question: lesson.question, explanation: text }; // the explain-back check now uses this one
    explained.push(text);
    prepareNext();
    $("answerText").textContent = hinglish;
    $("feedback").hidden = answerPlayer.root.hidden = true;
    $("reply").value = "";
    say("status");
    say("replyStatus");
    reveal("answer");
    await speak(text, answerPlayer, "againStatus");
  } catch (err) {
    sayError("againStatus", err);
  } finally {
    lock(false);
  }
});

$("replyForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (locked) return;
  const reply = $("reply").value.trim();
  if (!reply) return say("replyStatus", TEXT.noReply, "bad");

  lock(true);
  stopAudio();
  $("feedback").hidden = feedbackPlayer.root.hidden = true;
  try {
    say("replyStatus", TEXT.checking, "busy");
    const { verdict, feedback, hinglish } = await post("/api/check", { ...lesson, reply });
    $("feedback").dataset.verdict = verdict;
    $("verdict").textContent = VERDICTS[verdict];
    $("feedbackText").textContent = hinglish;
    $("feedback").hidden = false;
    await speak(feedback, feedbackPlayer, "replyStatus");
  } catch (err) {
    sayError("replyStatus", err);
  } finally {
    lock(false);
  }
});
