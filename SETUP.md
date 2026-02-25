# JLM Dashboard — iPad Standalone Setup

## What was built

A fully static PWA (no home PC server needed).  
The iPad loads the dashboard from GitHub Pages and fetches live data via a Cloudflare Worker.

```
iPad (Safari / installed PWA)
  │
  ├─→ GitHub Pages  →  index.html, app.js, styles.css  (app shell)
  │
  └─→ Cloudflare Worker (your Worker URL)
        ├─ /bus/{stopCode}  →  curlbus.app
        ├─ /weather         →  OpenWeatherMap  (key hidden in Worker secret)
        └─ /forecast        →  OpenWeatherMap
```

---

## Step 1 — Deploy the Cloudflare Worker

1. Create a free account at https://dash.cloudflare.com
2. Go to **Workers & Pages → Create → Worker**
3. Delete the default code and paste the entire contents of `cloudflare-worker/worker.js`
4. Click **Deploy**
5. Note your Worker URL, e.g. `https://jlm-dash.yourname.workers.dev`

### Add your OpenWeatherMap API key as a secret

1. In your Worker dashboard → **Settings → Variables → Environment Variables**
2. Click **Add variable** → choose type **Secret**
3. Name: `OWM_API_KEY`
4. Value: your key from https://openweathermap.org/appid (free)
5. Click **Save and deploy**

---

## Step 2 — Set your Worker URL in config.js

Open `config.js` and replace the placeholder:

```js
workerUrl: 'https://jlm-dash.yourname.workers.dev',   // ← paste your Worker URL here
```

---

## Step 3 — Generate icons

1. Open `generate-icons.html` in a browser (double-click it)
2. Download `icon-192.png` and `icon-512.png`
3. Place both PNG files in this folder (next to `index.html`)

---

## Step 4 — Push to GitHub Pages

```bash
# One-time setup
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/jlm-dashboard.git
git push -u origin main
```

Then on GitHub:
- **Settings → Pages → Branch: main / root → Save**
- Your site will be live at `https://YOUR_USERNAME.github.io/jlm-dashboard/`

---

## Step 5 — Install on iPad

1. Open the GitHub Pages URL in **Safari** on iPad
2. Wait for the dashboard to load with live data
3. Tap the **Share** button (box with arrow) → **Add to Home Screen**
4. Tap **Add** → the app appears on your Home Screen

Launch it from the Home Screen — it opens full-screen with no browser chrome.

---

## Updating the app later

Edit files locally → `git add . && git commit -m "update" && git push`  
GitHub Pages automatically rebuilds within ~60 seconds.

---

## Changing the bus stop from the iPad

Tap the **⚙️** button (bottom-left corner) → enter a new stop code → Save.  
The setting is stored locally on the iPad and survives app restarts.

Find stop codes at: https://curlbus.app
