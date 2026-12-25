const $ = (id) => document.getElementById(id);

function say(message, bad = false) {
  $("status").textContent = message;
  $("status").classList.toggle("bad", bad);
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

  $("photo").disabled = $("ask").disabled = $("mic").disabled = true;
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
    $("photo").disabled = $("ask").disabled = $("mic").disabled = false;
  }
});

const MAX_RECORD_SECONDS = 28; // Saaras accepts up to 30 seconds per request
let recorder = null;

function micIdle() {
  recorder = null;
  $("mic").textContent = "बोलकर पूछिए";
  $("mic").setAttribute("aria-pressed", "false");
  $("mic").disabled = $("ask").disabled = $("photo").disabled = false;
}

$("mic").addEventListener("click", async () => {
  if (recorder) {
    if (recorder.state === "recording") recorder.stop();
    return;
  }
  if (!navigator.mediaDevices || !window.MediaRecorder) {
    return say("इस browser में recording नहीं हो सकती। सवाल लिख दीजिए।", true);
  }
  $("mic").disabled = $("ask").disabled = $("photo").disabled = true;
  $("audio").pause();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    micIdle();
    return say("Mic की अनुमति नहीं मिली। Browser में mic चालू कीजिए या सवाल लिख दीजिए।", true);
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
      $("mic").disabled = true;
      try {
        say("आपका सवाल सुन रहे हैं…");
        const { text } = await post("/api/transcribe", new Blob(chunks, { type: recorder.mimeType }));
        if (!text) throw new Error("कुछ सुनाई नहीं दिया। फिर से बोलिए।");
        $("question").value = text;
        micIdle();
        $("form").requestSubmit();
      } catch (err) {
        micIdle();
        say(err.message, true);
      }
    };
    recorder.start();
  } catch {
    stream.getTracks().forEach((track) => track.stop());
    micIdle();
    return say("Recording शुरू नहीं हो पाई। सवाल लिख दीजिए।", true);
  }

  let left = MAX_RECORD_SECONDS;
  $("mic").textContent = "रोकिए";
  $("mic").setAttribute("aria-pressed", "true");
  $("mic").disabled = false;
  say(`बोलिए… ${left} सेकंड`);
  timer = setInterval(() => {
    left -= 1;
    if (left <= 0) recorder.stop();
    else say(`बोलिए… ${left} सेकंड`);
  }, 1000);
});

$("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const question = $("question").value.trim();
  if (!question) return say("पहले अपना सवाल लिखिए।", true);

  $("ask").disabled = $("mic").disabled = $("photo").disabled = true;
  $("audio").pause();
  $("audio").hidden = true;
  $("answer").hidden = true;
  try {
    say("मिसाल सोच रहे हैं…");
    const { text } = await post("/api/explain", { question, objects: $("objects").value.trim() });
    $("answerText").textContent = text;
    $("answer").hidden = false;

    say("आवाज़ बना रहे हैं…");
    const { audio, mime } = await post("/api/speak", { text });
    $("audio").src = `data:${mime};base64,${audio}`;
    $("audio").hidden = false;
    say("");
    // Browsers may block autoplay; the play button stays available.
    $("audio").play().catch(() => say("सुनने के लिए play दबाइए।"));
  } catch (err) {
    say(err.message, true);
  } finally {
    $("ask").disabled = $("mic").disabled = $("photo").disabled = false;
  }
});
