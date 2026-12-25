# Apni Misaal (अपनी मिसाल)

A voice teacher that explains new concepts in Hindi using things from your own photos.

A shopkeeper uploads a photo of the shop and asks "compound interest kya hota hai?". Apni Misaal answers aloud with an example built from items in that photo, then asks the shopkeeper to explain the idea back.

Solo entry for the Sarvam Year-End Hackathon, Learn a New Skill track.

## How it works

1. Upload a photo. **Gemma 4** lists the things in it, and you can correct the list.
2. Type a question, or record it (up to 28 seconds). **Saaras** turns speech into text.
3. **Sarvam 105B** writes a short Hindi explanation around those things, ending with a question for you.
4. **Bulbul** reads it aloud. The text is shown too.

The photo is optional. If Gemma 4 is unavailable, the page shows the error and lets you type what is in the photo.

## Sarvam products used

| Product | Model ID | Job |
| --- | --- | --- |
| Saaras | `saaras:v4` | Speech to text |
| Gemma 4 on Token Factory | `gemma4` | Listing objects in the photo |
| Sarvam 105B | `sarvam-105b` | Writing the explanation |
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

- The app doesn't check the learner's explanation yet; it only asks for it.
- Explanations are written by an AI model and can contain mistakes.
- There is no login or rate limiting, so don't host it publicly with your own key as it is.

## Code

- `app.py`: FastAPI server, prompts and Sarvam calls
- `static/`: the page, in plain HTML and JavaScript
