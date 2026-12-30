# Apni Misaal (अपनी मिसाल)

A voice teacher that explains new concepts in Hindi using things from your own photos.

A shopkeeper uploads a photo of the shop and asks "compound interest kya hota hai?". Apni Misaal answers aloud with an example built from items in that photo, then asks the shopkeeper to explain the idea back and tells them what they got right and what is missing.

Solo entry for the Sarvam Year-End Hackathon, Learn a New Skill track.

## Demo video

[![Watch the two-minute demo](docs/demo-poster.jpg)](docs/demo.mp4)

[Watch the demo](docs/demo.mp4) (2 minutes, with sound). The app screens, explanations and answer check are real output from the app. Waiting times are shortened, and the learner's voice is simulated. Every voice in it, including the English narrator, is Sarvam's Bulbul v4.

Shop photo: [N. Vivekananthamoorthy, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Vegetable-Shop-Thane-Mumbai-India.jpg), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Cropped, with phone numbers and QR codes blurred.

## How it works

1. Upload a photo. **Gemma 4** lists the things in it, and you can correct the list.
2. Type a question, or record it (up to 28 seconds). **Saaras** turns speech into text.
3. **Sarvam 105B** writes a short Hindi explanation around those things, ending with a question for you.
4. **Bulbul** reads it aloud. The text is shown too. If it is not clear, press "Nahi samjha, dobara samjhao" for a simpler explanation with a different everyday example. This one leaves the photo aside, so the situation really changes. The page starts writing it while you listen, so the wait is short. This uses tokens even if you never press the button.
5. You explain it back, by voice or text. **Sarvam 105B** judges whether you got the core idea, and **Bulbul** speaks the feedback. If something is missing, you get a hint and can try again.

Everything on screen is in Hinglish (Hindi in Latin letters), while the voice speaks natural Hindi. The photo is optional. If Gemma 4 is unavailable, the page shows the error and lets you type what is in the photo.

## Sarvam products used

| Product | Model ID | Job |
| --- | --- | --- |
| Saaras | `saaras:v4` | Speech to text |
| Gemma 4 on Token Factory | `gemma4` | Listing objects in the photo |
| Sarvam 105B | `sarvam-105b` | Writing the explanation, checking the learner's reply and turning both into Hinglish |
| Transliteration | n/a | Backup for the Hinglish text |
| Bulbul | `bulbul:v4-flash` | Text to speech |

All calls go through the official `sarvamai` Python SDK.

## Setup

You need Python 3.11 or newer and a [Sarvam API key](https://indus.sarvam.ai/key-management).

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Put your key in `.env`, then start the app:

```bash
uvicorn app:app --port 8000
```

Open http://localhost:8000. Browsers allow the mic only on `localhost` or HTTPS.

On an exFAT drive, create the virtual environment on your internal disk instead, for example `python3 -m venv ~/.venvs/apni-misaal`.

## Privacy

- Photos and recordings are held in memory for the request and never written to disk by this app. They are sent to Sarvam's API for processing.
- The browser shrinks photos before upload, which also removes location data.
- The API key stays on the server.

## Current limits

- Explanations and feedback come from an AI model and can contain mistakes.
- Nothing is remembered between questions or after a page reload.
- There is no login or rate limiting, so don't host it publicly with your own key as it is.

## Code

- `app.py`: FastAPI server, prompts and Sarvam calls
- `static/`: the page, in plain HTML and JavaScript
- `docs/`: the demo video and its preview image
