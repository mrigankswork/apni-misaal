const $ = (id) => document.getElementById(id);

function say(message, bad = false, where = "status") {
  $(where).textContent = message;
  $(where).classList.toggle("bad", bad);
}

function lock(on) {
  for (const id of ["photo", "ask", "mic", "check", "replyMic"]) $(id).disabled = on;
}

function stopAudio() {
  $("audio").pause();
  $("feedbackAudio").pause();
}

async function speak(text, player, where) {
  say("आवाज़ बना रहे हैं…", false, where);
  const { audio, mime } = await post("/api/speak", { text });
  $(player).src = `data:${mime};base64,${audio}`;
  $(player).hidden = false;
  say("", false, where);
  // Browsers may block autoplay; the play button stays available.
  $(player).play().catch(() => say("सुनने के लिए play दबाइए।", false, where));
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
    throw new Error(typeof data.detail === "string" ? data.detail : `Request failed (${res.status})`);
  }
  return data;
}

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

$("photo").addEventListener("change", async () => {
  const file = $("photo").files[0];
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = null;
  $("preview").hidden = true;
  $("objects").value = "";
  $("objectsField").hidden = true;
  if (!file) return say("");

  lock(true);
  try {
    let small;
    try {
      small = await shrink(file);
    } catch {
      throw new Error("यह फ़ोटो खुल नहीं पाई। JPEG या PNG फ़ोटो चुनिए।");
    }
    previewUrl = URL.createObjectURL(small);
    $("preview").src = previewUrl;
    $("preview").hidden = false;
    say("फ़ोटो देख रहे हैं…");
    const { objects } = await post("/api/objects", small);
    $("objects").value = objects;
    say(objects ? "" : "फ़ोटो में कुछ साफ़ नहीं दिखा। नीचे खुद लिख दीजिए।");
  } catch (err) {
    say(`${err.message} आप फ़ोटो की चीज़ें नीचे खुद लिख सकते हैं।`, true);
  } finally {
    $("objectsField").hidden = false;
    lock(false);
  }
});

const MAX_RECORD_SECONDS = 28; // Saaras accepts up to 30 seconds per request

// Turns a button into a record/stop toggle that fills a text box and submits its form.
function setupMic({ button, box, form, where }) {
  const idleLabel = $(button).textContent;
  let recorder = null;

  function idle() {
    recorder = null;
    $(button).textContent = idleLabel;
    $(button).setAttribute("aria-pressed", "false");
    lock(false);
  }

  $(button).addEventListener("click", async () => {
    if (recorder) {
      if (recorder.state === "recording") recorder.stop();
      return;
    }
    if (!navigator.mediaDevices || !window.MediaRecorder) {
      return say("इस browser में recording नहीं हो सकती। लिखकर बताइए।", true, where);
    }
    lock(true);
    stopAudio();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      idle();
      return say("Mic की अनुमति नहीं मिली। Browser में mic चालू कीजिए या लिखकर बताइए।", true, where);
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
          say("आपकी बात सुन रहे हैं…", false, where);
          const { text } = await post("/api/transcribe", new Blob(chunks, { type: recorder.mimeType }));
          if (!text) throw new Error("कुछ सुनाई नहीं दिया। फिर से बोलिए।");
          $(box).value = text.slice(0, $(box).maxLength);
          idle();
          $(form).requestSubmit();
        } catch (err) {
          idle();
          say(err.message, true, where);
        }
      };
      recorder.start();
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      idle();
      return say("Recording शुरू नहीं हो पाई। लिखकर बताइए।", true, where);
    }

    let left = MAX_RECORD_SECONDS;
    $(button).textContent = "रोकिए";
    $(button).setAttribute("aria-pressed", "true");
    $(button).disabled = false;
    say(`बोलिए… ${left} सेकंड`, false, where);
    timer = setInterval(() => {
      left -= 1;
      if (left <= 0) recorder.stop();
      else say(`बोलिए… ${left} सेकंड`, false, where);
    }, 1000);
  });
}

setupMic({ button: "mic", box: "question", form: "form", where: "status" });
setupMic({ button: "replyMic", box: "reply", form: "replyForm", where: "replyStatus" });

let lesson = null; // the question and explanation the learner is replying to

$("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const question = $("question").value.trim();
  if (!question) return say("पहले अपना सवाल लिखिए।", true);

  lock(true);
  stopAudio();
  $("audio").hidden = $("answer").hidden = $("feedback").hidden = true;
  $("reply").value = "";
  say("", false, "replyStatus");
  try {
    say("मिसाल सोच रहे हैं…");
    const { text } = await post("/api/explain", { question, objects: $("objects").value.trim() });
    lesson = { question, explanation: text };
    $("answerText").textContent = text;
    $("answer").hidden = false;
    await speak(text, "audio", "status");
  } catch (err) {
    say(err.message, true);
  } finally {
    lock(false);
  }
});

const VERDICTS = {
  understood: "बहुत बढ़िया, आप समझ गए!",
  partly: "आप सही रास्ते पर हैं",
  not_yet: "एक बार और कोशिश करते हैं",
};

$("replyForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const reply = $("reply").value.trim();
  if (!reply) return say("पहले अपने शब्दों में समझाइए।", true, "replyStatus");

  lock(true);
  stopAudio();
  $("feedback").hidden = $("feedbackAudio").hidden = true;
  try {
    say("आपका जवाब देख रहे हैं…", false, "replyStatus");
    const { verdict, feedback } = await post("/api/check", { ...lesson, reply });
    $("feedback").dataset.verdict = verdict;
    $("verdict").textContent = VERDICTS[verdict];
    $("feedbackText").textContent = feedback;
    $("feedback").hidden = false;
    await speak(feedback, "feedbackAudio", "replyStatus");
  } catch (err) {
    say(err.message, true, "replyStatus");
  } finally {
    lock(false);
  }
});
