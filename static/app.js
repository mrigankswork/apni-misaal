const $ = (id) => document.getElementById(id);

function say(message, bad = false) {
  $("status").textContent = message;
  $("status").classList.toggle("bad", bad);
}

async function post(url, body) {
  const isForm = body instanceof FormData;
  const res = await fetch(url, {
    method: "POST",
    headers: isForm ? {} : { "Content-Type": "application/json" },
    body: isForm ? body : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.detail === "string" ? data.detail : `Request failed (${res.status})`);
  }
  return data;
}

$("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const question = $("question").value.trim();
  if (!question) return say("पहले अपना सवाल लिखिए।", true);

  $("ask").disabled = true;
  $("audio").pause();
  $("audio").hidden = true;
  $("answer").hidden = true;
  try {
    say("मिसाल सोच रहे हैं…");
    const { text } = await post("/api/explain", { question });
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
    $("ask").disabled = false;
  }
});
