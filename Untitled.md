There's no website on the internet. The app runs on your own laptop: a small local server serves it, and your browser opens it from there. In Terminal on the MacBook:

cd ~/Documents/Developer/Personal_Projects/DataEngineering_Roadmap/academy
npm install        # first time only
npm run build      # again whenever the app or lessons change
npm run preview

Then open http://localhost:4173 in Chrome, Brave or Edge, and keep the Terminal window open while you study (Ctrl+C stops it).

- Use this build-and-preview mode for everyday study. It's lighter than npm run dev, and offline mode only works in it.
- npm run dev (http://localhost:5173) is the developer mode, for when you're changing the app itself.
- On the Linux laptop: install Node 20 or newer, copy the repo over, and run the same commands.

Where your data is stored

Your data is in the browser, and the browser keeps it on your laptop's disk inside its profile folder. Nothing goes to a server or the cloud, and there's no account.

┌──────────────────────────────────┬─────────────────────────────────────────┐
│               What               │             Where it lives              │
├──────────────────────────────────┼─────────────────────────────────────────┤
│ Progress: lessons done, quiz and │                                         │
│  exam scores, XP, streak, notes, │ The browser's built-in database         │
│  bookmarks, code drafts, review  │ (IndexedDB)                             │
│ cards                            │                                         │
├──────────────────────────────────┼─────────────────────────────────────────┤
│                                  │ Real PostgreSQL runs inside the browser │
│ SQL exercises in lessons         │  tab. Each exercise gets a fresh copy   │
│                                  │ of its dataset, which disappears when   │
│                                  │ you leave.                              │
├──────────────────────────────────┼─────────────────────────────────────────┤
│ SQL playground "My database"     │ Saved in IndexedDB, so tables you       │
│                                  │ create there survive reloads            │
├──────────────────────────────────┼─────────────────────────────────────────┤
│ Python exercises                 │ Run inside the tab; their files exist   │
│                                  │ only in memory                          │
├──────────────────────────────────┼─────────────────────────────────────────┤
│ Offline files (after "Make       │ The browser's cache, about 210 MB       │
│ available offline")              │                                         │
└──────────────────────────────────┴─────────────────────────────────────────┘

You can't open it as a normal file. Only that browser, at that exact address, can see it. That has three consequences:

- Each browser and each address has separate progress. Chrome and Firefox don't share it, and neither do localhost:4173 and localhost:5173. Always use the same browser and the same address.
- Clearing browsing data for localhost deletes your progress. Export it first.
- To move progress between the MacBook and the Linux laptop, go to Profile → Settings:
  - Export progress / Import progress saves and loads a JSON file. Importing merges, and the newer record wins.
  - Connect sync file (Chrome, Brave and Edge only) keeps one file up to date automatically. Put it in a folder both laptops share, such as this repo, iCloud or Syncthing.

The only time the app needs internet is the first time you use Python or view diagrams, because those download from a public code server (a CDN). "Make available offline" downloads them in advance. I'm testing that button in a browser right now and will report back when it finishes.