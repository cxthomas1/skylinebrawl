# Put Skyline Brawl online

The game is a static site: plain files, no server code, no database. Cloudflare hosts it for free on its Workers
"static assets" service. (Cloudflare recommends Workers over Pages for new projects. Pages also works, see the end.)

You need a free Cloudflare account: https://dash.cloudflare.com/sign-up

Pick **one** route. Route A is easier and updates itself.

## Route A: connect GitHub

Do this once. After that, every push to your main branch updates the site.

1. Push this project to GitHub.
2. Open https://dash.cloudflare.com and go to **Workers & Pages**.
3. Press **Create application**, then choose to import a repository. Sign in to GitHub and allow access to `skylinebrawl`.
4. Fill in the form:

   | Field | Value |
   |---|---|
   | Project name | `skylinebrawl` (must match `name` in `wrangler.jsonc`) |
   | Production branch | `main` |
   | Build command | `npm run build` |
   | Deploy command | `npx wrangler deploy` |

   If there is no "output folder" field, that is fine. `wrangler.jsonc` already says it is `dist`.
5. Press **Deploy** and wait a minute or two.
6. Your link appears at the top. It looks like `https://skylinebrawl.<your-name>.workers.dev`.

Cloudflare renames buttons now and then. If a label is different, pick the closest one; the values above stay the same.

## Route B: from your computer

Needs Node 22.19 or newer.

1. Run `npm install` once.
2. Run `npx wrangler login`. A browser window opens. Press **Allow**.
3. Run `npm run deploy`. It builds the game, uploads it and prints your link.

The first time, it may ask you to choose a `workers.dev` name. Pick anything; it becomes part of the link.
To update the site later, run `npm run deploy` again.

## Share it

Send people the link. There is nothing to install and no account to make.

- **Phone**: open the link and turn the phone sideways.
- **Add it to the home screen** for full screen and offline play. iPhone: Share, then **Add to Home Screen**.
  Android: menu, then **Install app** or **Add to Home screen**.
- Friends play on one screen: up to four, on keyboards and gamepads. A gamepad works on a phone too. There is no online play.

Players get a new version the next time they load the page. Nobody has to clear a cache.

## Your own domain

1. Add your domain to Cloudflare first (its nameservers must point to Cloudflare).
2. In **Workers & Pages**, open `skylinebrawl`, then **Settings**, then **Domains & Routes**.
3. Add a **Custom domain**, for example `play.example.com`. Cloudflare sets up the DNS record and HTTPS.

## If something goes wrong

| Problem | Fix |
|---|---|
| Build fails with a TypeScript error | Run `npm run build` on your computer. It shows the same error. |
| "assets.directory does not exist" | The build command is missing. Set it to `npm run build`. |
| The name does not match | Use `skylinebrawl` in the dashboard, or change `name` in `wrangler.jsonc`. |
| Wrangler says Node is too old | Install the current Node from https://nodejs.org |

## Other places it runs

- **Cloudflare Pages**: create a Pages project from the repository. Build command `npm run build`, output folder `dist`.
- **Any web host**, in any folder: run `npm run build` and upload what is inside `dist`.
- **No host at all**: run `npm run build:single` and send someone `dist/skyline-brawl.html`. It opens with a double click.
