# اتاق خبر · Newsroom

Persian RTL workspace for public-source monitoring, editorial investigation, and source-based drafting. News is the first operational module in the shared shell.

## Run on the LAN

On the host PC, install Docker with Compose and copy this project. Copy the root settings template to `.env` once. Set `NEWSROOM_BIND_IP` in that file to the host PC's LAN address, and transfer your private `apps/api/.env` separately if you want AI enabled. The backend file supplies AI settings and `NEWS_MODE`. Inside Docker the API uses the Compose database automatically.

```powershell
docker compose up -d --build --wait
```

Open `http://<host-LAN-IP>:8080/news` for the newsroom and `http://<host-LAN-IP>:8080/api/docs` for Swagger. Allow inbound TCP `8080` on the host's private network if the firewall blocks it. LAN users share the reviewer profile, so grant access only to trusted devices. Only the web port listens on the LAN. The database's loopback port supports local development.

The API applies migrations on startup. PostgreSQL keeps data in the Compose volume. To carry existing reports, bookmarks, watches and drafts to another PC, restore a PostgreSQL backup into the new database before starting the app. To reload changes to `apps/api/.env`, run `docker compose up -d --force-recreate api`.

## Develop locally

Install Node.js 22.12 or newer and start Docker. From the workspace root in PowerShell:

```powershell
npm install
Copy-Item apps/api/.env.example apps/api/.env
docker compose up -d --wait db
npm run db:generate
npm run db:migrate
npm run dev
```

Keep an existing private `apps/api/.env` when repeating setup. Open [the newsroom](http://127.0.0.1:5173/news) and [Swagger](http://127.0.0.1:3417/api/docs). Both development services bind to localhost. To use a different API port, set `PORT` in the backend env and `NEWSROOM_API_ORIGIN` in the shell that launches Vite.

The initial collection starts with the API. The News feed exposes a manual update and displays a banner when new reports can be loaded. Open **مدیریت منابع** for individual feed status. Direct RSS, public Telegram previews, Google News and Google Trends have different coverage and may change independently. Google News records carry their publisher attribution and link. Telegram previews offer a recent public window. The collector stores available text and metadata and links back to the publisher.

## Working in News

Open **اخبار روز** for a rolling newswire with Tehran date dividers. The source sidebar groups IRNA, ISNA, Tasnim, two Telegram channels and four international publishers. Click a group name to filter and its chevron to collapse. Each count shows unread reports. Hover over a source or open **وضعیت منبع** to distinguish the last successful check from the latest publication. A successful check covers only what the public feed exposes.

**تازه‌ترین** lists individual reports. **گروه‌بندی** shows up to 80 recent event groups under the same filters. Open a Telegram source for its message timeline. The four international publishers require a whole-word match for Iran, Tehran or Hormuz in the headline or summary. **ابزارهای بیشتر** keeps broader Google discovery, Trends, Intel, watches, saved searches, source groups and manual entry available separately.

Select up to twelve reports or open an item and choose **ایجاد خبر**. The news maker suggests related coverage without calling AI. Write directly or explicitly choose **تولید با هوش مصنوعی**. Minimize the window to gather more sources. Save before refreshing or leaving the browser because unsaved work lives in the open tab. **اخبار تولیدشده** is the searchable archive for editing, previewing, copying, downloading and deleting saved articles.

Existing local installs need `npm run db:migrate` and `npm run db:generate` before restarting development servers. The migration adds a computed PostgreSQL column that filters existing international coverage without deleting reports or breaking saved citations.

## AI and demo mode

Fill in `AI_BASE_URL`, `AI_API_KEY`, and `AI_MODEL` in `apps/api/.env`, then restart the API. Use the provider’s OpenAI-compatible base URL, commonly ending in `/v1`. The backend uses the Responses API and supports both JSON and server-sent events. In the default `AI_API_STYLE=auto` mode, it tries Chat Completions if the Responses endpoint is unavailable. Set `AI_API_STYLE=chat` for a Chat Completions-only provider. Generation sends the selected reports to the provider. The UI shows a configuration notice until all three settings are present.

### Writing modes

The maker starts in **استاندارد**. Choose **سریع** for a short lead and one paragraph, **تفصیلی** for supported detail and context, or **به نقل از** for a retelling in original Persian wording. The latter opens the lead with one publisher credit, for example «به نقل از ایرنا و ایسنا، …». Only the selected reports supply evidence. The editor keeps numbered links. Attributed previews, copies and downloads omit the reference numbers and source appendix. Changing the selector controls the next generation. Saving an edit keeps the article’s original mode.

For headline-only sources, the backend tries the public article description or opening paragraph. Use **افزودن متن منبع** to paste up to 6,000 characters per headline if needed. Attributed writing needs material from every credited source. Other modes require at least one report with usable text. Pasted material is sent for that generation and does not modify the collected report. Review facts, names, dates, numbers and attribution before publishing.

### Lead images and preview

Choose **تولید تصویر اصلی** when generating a draft. The article is editable while its image is prepared. The backend sends the headline, lead and a body excerpt to the text model for an English brief. It then requests a PNG via the same provider's Responses endpoint. Image generation requires the Astra image tool even when text uses Chat Completions. It can incur additional charges.

The default is **Astra + Sunburst**, high quality, with a photographic brief. Choose Sunburst or Flare for each generation in the maker or set the default under **تنظیمات**. Settings also control quality, photographic or illustration style, automatic references, live photo search, and wide or square display.

The automatic reference picker tries the selected reports’ photos and public article metadata, then related reports. Without a match it can search recent public news from GDELT and RSS feeds, including Tehran Times, Al Jazeera and CNBC for English topics. Only topic keywords from collected public headlines go to search. Availability varies. Search results supply visual context only. Check the thumbnail and source before generating, choose a different candidate, upload a JPEG, PNG or WebP up to 8 MiB, or choose **فقط شرح تصویر**. Images need at least 360 × 200 pixels in either orientation. Use images you have permission to share with the configured provider. The server resizes the reference and removes metadata. Uploads and fetched references expire from the API’s memory after 30 minutes or earlier on eviction or restart.

The provider receives a reference and a brief requesting a fresh composition. If the reference is unavailable or the provider rejects the image input format, the image controls indicate a text-only result. Check the result for misleading details. A generated photograph cannot document what actually happened. Recoverable rendering failures try the alternate model once. The displayed crop leaves the original PNG intact. The image controls let you download, remove, retry or edit the brief. An empty brief uses the latest saved article. A new image replaces the previous image and clears its caption and alternative text only after successful generation.

Use **پیش‌نمایش خبر** to read the current article including unsaved edits and citations. **ذخیره ویرایش** saves text and optional image descriptions. Each draft has one current image in PostgreSQL. Article version history tracks text. A server restart preserves completed images. An interrupted generation can be retried after its nine-minute timeout.

### Demo mode

For an offline walkthrough, run `npm run db:demo`, set `NEWS_MODE=demo`, and restart the API. The sample reports and trends are labeled and isolated from live collection. Return to `NEWS_MODE=live` for current reports. Both modes use one local reviewer profile.

The demo photograph, [North of Tehran Skyline view](https://commons.wikimedia.org/wiki/File:North_of_Tehran_Skyline_view.jpg), is by Ninara and licensed under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Its display is cropped in the reader.

## Verify

```powershell
npm run typecheck
npm test
npm run build
npm run db:demo
npm run test:e2e
```

The browser tests use installed Chrome, isolated local ports, and a test OpenAI-compatible endpoint. They exercise persisted reader actions, lineage, the world view, watch alerts, and draft generation without an external AI key.
