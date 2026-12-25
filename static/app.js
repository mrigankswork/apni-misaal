const $ = (id) => document.getElementById(id);

const ICONS = {
  mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>',
  stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>',
};

// Every message is a [Hindi, English] pair.
const TEXT = {
  looking: ["फ़ोटो देख रहे हैं…", "Looking at your photo…"],
  nothingSeen: ["फ़ोटो में कुछ साफ़ नहीं दिखा। चीज़ें खुद लिख दीजिए।", "Nothing was clear in the photo. Add the things yourself."],
  badPhoto: ["यह फ़ोटो खुल नहीं पाई। JPEG या PNG चुनिए।", "This photo could not be opened. Choose a JPEG or PNG."],
  photoFailed: ["फ़ोटो पढ़ी नहीं जा सकी। चीज़ें खुद लिख दीजिए।", "The photo could not be read. Add the things yourself."],
  noQuestion: ["पहले अपना सवाल बोलिए या लिखिए।", "Speak or type your question first."],
  noReply: ["पहले अपने शब्दों में समझाइए।", "Explain it in your own words first."],
  thinking: ["आपकी मिसाल सोच रहे हैं…", "Thinking of your example…"],
  checking: ["आपका जवाब देख रहे हैं…", "Checking your explanation…"],
  voicing: ["आवाज़ तैयार हो रही है…", "Preparing the voice…"],
  pressPlay: ["सुनने के लिए play दबाइए।", "Press play to listen."],
  hearing: ["आपकी बात लिख रहे हैं…", "Writing down what you said…"],
  silent: ["कुछ सुनाई नहीं दिया। फिर से बोलिए।", "Nothing was heard. Please try again."],
  noRecording: ["यहाँ recording नहीं हो सकती। लिखकर बताइए।", "Recording does not work here. Please type instead."],
  micBlocked: ["Mic की अनुमति नहीं मिली। Browser में mic चालू कीजिए या लिखिए।", "The mic is blocked. Allow it in your browser, or type instead."],
  failed: ["कुछ गड़बड़ हुई। फिर से कोशिश कीजिए।", "Something went wrong. Please try again."],
};

const VERDICTS = {
  understood: ["बहुत बढ़िया, आप समझ गए!", "You've got it!"],
  partly: ["आप सही रास्ते पर हैं", "You're on the right track"],
  not_yet: ["एक बार और कोशिश करते हैं", "Let's try once more"],
};

class Notice extends Error {
  constructor(pair) {
    super(pair[1]);
    this.pair = pair;
  }
}

function inEnglish(text) {
  const span = document.createElement("span");
  span.lang = "en";
  span.textContent = text;
  return span;
}

function say(where, pair, kind = "") {
  $(where).className = `status ${kind}`;
  if (!pair) return $(where).replaceChildren();
  const hindi = document.createElement("strong");
  hindi.textContent = pair[0];
  $(where).replaceChildren(hindi, inEnglish(pair[1]));
}

// Server errors keep Sarvam's exact message, shown under the Hindi line.
function sayError(where, err, fallback = TEXT.failed) {
  say(where, err instanceof Notice ? err.pair : [fallback[0], `${fallback[1]} (${err.message})`], "bad");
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
  seek.setAttribute("aria-label", "आवाज़ में आगे-पीछे जाइए / Seek");
  root.append(button, seek, time);

  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  function draw() {
    const total = Number.isFinite(audio.duration) ? audio.duration : 0;
    seek.value = total ? (audio.currentTime / total) * 100 : 0;
    time.textContent = `${clock(audio.currentTime)} / ${clock(total)}`;
    button.innerHTML = audio.paused ? ICONS.play : ICONS.pause;
    button.setAttribute("aria-label", audio.paused ? "सुनिए / Play" : "रोकिए / Pause");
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
    remove.setAttribute("aria-label", `${name}: हटाइए / Remove`);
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
  for (const part of text.split(/[,،\n]/)) {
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
    say("photoStatus", things.length ? null : TEXT.nothingSeen);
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

  function label(icon, pair, pressed) {
    $(button).innerHTML = ICONS[icon];
    const words = document.createElement("span");
    words.append(`${pair[0]} `, inEnglish(pair[1]));
    $(button).append(words);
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
    const count = () => say(where, [`बोलिए… ${left} सेकंड बाकी`, `Speak now, ${left} seconds left`]);
    label("stop", ["हो गया", "Done"], true);
    $(button).disabled = false;
    count();
    timer = setInterval(() => {
      left -= 1;
      if (left <= 0) recorder.stop();
      else count();
    }, 1000);
  });
}

setupMic({ button: "mic", idleText: ["बोलकर पूछिए", "Ask aloud"], box: "question", form: "form", where: "status" });
setupMic({ button: "replyMic", idleText: ["बोलकर समझाइए", "Say it aloud"], box: "reply", form: "replyForm", where: "replyStatus" });

// ---- Lesson ----

document.querySelectorAll("[data-q]").forEach((idea) =>
  idea.addEventListener("click", () => {
    $("question").value = idea.dataset.q;
    $("ask").focus();
  }));

let lesson = null; // the question and explanation the learner is replying to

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
  try {
    say("status", TEXT.thinking, "busy");
    const { text } = await post("/api/explain", { question, objects: things.join(", ") });
    lesson = { question, explanation: text };
    $("answerText").textContent = text;
    $("answer").hidden = false;
    reveal("answer");
    await speak(text, answerPlayer, "status");
  } catch (err) {
    sayError("status", err);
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
    const { verdict, feedback } = await post("/api/check", { ...lesson, reply });
    $("feedback").dataset.verdict = verdict;
    $("verdict").replaceChildren(VERDICTS[verdict][0], " ", inEnglish(VERDICTS[verdict][1]));
    $("feedbackText").textContent = feedback;
    $("feedback").hidden = false;
    await speak(feedback, feedbackPlayer, "replyStatus");
  } catch (err) {
    sayError("replyStatus", err);
  } finally {
    lock(false);
  }
});
