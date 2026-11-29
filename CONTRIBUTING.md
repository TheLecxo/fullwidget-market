# 投稿組件和主題 / Submitting a widget or a theme

[English below](#english)

## 1. 先在 FullWidget 裏做好

在 FullWidget 控制中心按「添加組件 → 新建組件」，照「開發文檔」寫好組件，在桌面上實際用過。三套主題（量被畫出來、玻璃上的字、書桌上的紙）都看一遍，拉大縮小也看一遍。

## 2. 準備給市場

- **id** 改成「你的 GitHub 帳號.組件名」，例如 `octocat.weather-bar`。只能用小寫英文、數字和 `. _ -`。發佈後不要再改 id，已安裝的人靠它收到更新。
- **name、description** 最好有繁中、簡中、英文三種：`{ "zh-TW": "…", "zh-CN": "…", "en": "…" }`。
- **version** 寫成 `1.0.0` 這樣。每次更新都要提高。
- **icon**：一個 SVG 圖標。
- **preview**（建議）：一張預覽圖，例如 `"preview.png"`；或者每個主題、語言各一張：`"preview/{theme}.{lang}.webp"`。市場和控制中心的組件庫都會顯示它。
- **category**：`time`、`weather`、`system`、`productivity`、`info` 或 `media`。
- **size.grow**：寫 `1`，用戶把組件拉大時內容會跟着變大。
- **permissions**：只要真的用到的。

## 3. 開 pull request

1. Fork 這個儲存庫。
2. 把組件資料夾放到 `widgets/你的GitHub帳號.組件名/`（資料夾名稱要和 id 一樣）。
3. 開 pull request，照範本填好：它做甚麼、為甚麼需要那些權限。

自動檢查會在 pull request 下面列出結果。❌ 的要修好；⚠ 是給審核的人看的提醒，例如組件要連到任何網站，或要打開電腦上的程式。

## 規則

- 一個組件最多 5 MB、300 個檔案。只能放網頁用的檔案：HTML、CSS、JS、圖片、字體、聲音。`.exe`、`.dll`、`.bat`、`.ps1` 等會被拒絕。
- 不要從網上載入程式碼（`<script src="https://…">`）。要用的函式庫請放進組件資料夾，審核的人才看得到它做什麼。
- 不要收集用戶的資料，也不要把用戶的資料送到別的地方，除非這就是組件的用途，而且說明裏寫清楚了。
- 更新別人的組件之前，先在 issue 裏和作者商量。
- 你要有權發佈組件裏的所有內容（程式碼、圖片、字體、聲音）。可以在組件資料夾放一個 `LICENSE` 檔案說明授權。

- `plugins/` 只放 FullWidget 官方插件，不接受投稿。你的組件可以用它們：在 `permissions` 聲明 `plugin:fullwidget.<名稱>`（例如 `plugin:fullwidget.perf`），並在組件裏告訴沒裝插件的人去「FullWidget 市場 → 插件」（1.x 是「添加組件 → 線上 → 官方插件」）安裝。`shell.run` 和其他 `plugin:` 權限只給用戶自己寫的組件，市場不收。

在自己電腦上先檢查：`node scripts/check.mjs`（需要 Node.js 20 以上）。

## 投稿主題（FullWidget 2.0 起）

主題換掉所有組件的外觀。放在 `themes/你的GitHub帳號.主題名/`（資料夾名稱要和 id 一樣）：

- `theme.json`：`id`、`name`、`description`（最好有繁中、簡中、英文）、`version`、`author`，`appearance` 放顏色和形狀（`background`、`backgroundOpacity`、`textColor`、`accentColor`、`radius`、`padding`、`fontFamily`、`style`、`shadow`）。
- `base`：在哪一套內建主題的基礎上改（`instrument`、`type`、`paper`）。組件為那套主題做的專屬設計照樣有，例如「書桌上的紙」倒數日的印章；`data-theme` 也照樣是那套。不寫 `base` 就是一套獨立的主題，組件顯示基本的樣子。
- `theme.css`（可以沒有）：會放進每個組件頁面，排在基礎主題的 CSS 後面。要針對單個組件就寫 `:root[data-widget="fullwidget.clock"] .time { … }`。
- 字體和圖片放在主題資料夾裏，用相對路徑：`url(fonts/xxx.woff2)`。

主題的規則：

- 最多 10 MB、200 個檔案；只放 CSS、字體、圖片和說明文字。
- 不能連到外面的網址（`https://…`、`//…`、外面的 `@import`）：主題的 CSS 在每個組件頁面裏，連出去等於每次打開都通知某個伺服器。
- 帶了字體，就要附上字體的授權檔（例如 `fonts/OFL.txt`），而且授權要允許你再發佈。
- 用 `content:` 放文字（例如把組件的字換掉）會標出來給審核的人看。
- 預覽圖不用自己做：市場建置時會用真的時鐘和倒數日在這個主題下畫一張。

## 投稿桌面方案（FullWidget 2.0 起）

桌面方案是一整套桌面：哪些組件、放在哪裏、怎麼設定、用哪套主題，還可以附桌布。別人在控制中心按「看看」，先看到放在自己螢幕上的樣子，再一鍵套用。

1. 在 FullWidget 裏排好桌面，控制中心「我的組件 → 桌面方案… → 匯出這個桌面」，存成 .fwdesk。匯出時列出的設定，標了「個人」的（城市、RSS 網址、倒數日的名稱……）不要勾。
2. 把 .fwdesk 解壓（它是 zip），放到 `desks/你的GitHub帳號.方案名/`（資料夾名稱要和 id 一樣）：`desk.json`、`preview.png`，有桌布的話還有 `wallpaper.jpg` 之類。`themes/`、`widgets/` 這些子資料夾不要放進來。
3. 在 `desk.json` 最前面加上 `"id": "你的GitHub帳號.方案名"` 和 `"version": "1.0.0"`，以後每次更新提高版本。

桌面方案的規則：

- 只用內建組件和這個市場裏的組件（`"from": "builtin"` 或 `"market"`）。自己寫的組件要先投稿到 `widgets/`；方案不能附帶組件。
- 主題要是內建的或這個市場裏的。自己的主題先投稿到 `themes/`。
- 不能帶個人設定的值：組件的 `widget.json` 裏標了 `"private": true` 的設定（和資料夾類的設定），在方案裏一律不能有。
- 附桌布要有權分享：`wallpaper.shared` 是 `true`，`wallpaper.source` 寫來源網址，`wallpaper.credit` 寫作者或授權（例如 CC BY 4.0、自己拍的）。沒有權分享的圖，刪掉圖片檔和 `wallpaper.file`，只留 `source` 讓別人自己去下載。
- 連桌布最多 20 MB；`preview.png` 一定要有（匯出時 FullWidget 就畫好了，畫的是組件在桌布上，不是截螢幕）。
- 組件的自訂 CSS 一樣不能連到外面的網址。

---

## English

1. **Build it in FullWidget first.** Control Center → Add widgets → New widget, follow the developer guide, and use it on your desktop. Look at it in all three themes, and at small and large sizes.
2. **Get it ready.**
   - Change the **id** to `<your-github-name>.<widget>`, e.g. `octocat.weather-bar` (lowercase letters, digits and `. _ -`; never change it after publishing).
   - Give **name** and **description** in `zh-TW`, `zh-CN` and `en` if you can.
   - Use a **version** like `1.0.0` and raise it with every update.
   - Add an SVG **icon**, a **preview** picture, a **category**, and `"grow": 1` in **size**.
   - Ask only for the **permissions** you use.
3. **Open a pull request.** Fork, put the widget in `widgets/<your-github-name>.<widget>/` (the folder named after the id), and open a pull request with the template filled in.

The automatic check lists its findings on the pull request: fix every ❌; ⚠ notes are for the reviewer.

**Rules:**
- At most 5 MB and 300 files, web files only (HTML, CSS, JS, pictures, fonts, sounds).
- No code loaded from the web; bundle your libraries.
- Don't collect or send away people's data unless that is plainly what the widget is for.
- Talk to the author in an issue before changing someone else's widget.
- You must have the right to publish everything in it; add a `LICENSE` file if you like.

- `plugins/` holds FullWidget's official plugins only and takes no submissions. Your widget may use them: declare `plugin:fullwidget.<name>` (e.g. `plugin:fullwidget.perf`) and tell people without the plugin to get it under FullWidget Market → Plugins (in 1.x: Add widgets → Online → Official plugins). `shell.run` and other `plugin:` permissions are for people's own widgets and aren't accepted.

Check locally with `node scripts/check.mjs` (Node.js 20+).

**Themes (FullWidget 2.0 and later)** change how every widget looks. Put one in `themes/<your-github-name>.<theme>/` (the folder named after the id):
- `theme.json`: `id`, `name`, `description`, `version`, `author`, and `appearance` for colours and shapes (`background`, `backgroundOpacity`, `textColor`, `accentColor`, `radius`, `padding`, `fontFamily`, `style`, `shadow`).
- `base`: the built-in theme it's made from (`instrument`, `type` or `paper`). The touches widgets have for that theme still apply (Paper's seal on the countdown, say), and `data-theme` still names it. Without `base` the theme stands alone and widgets show their plain look.
- `theme.css` (optional) goes into every widget page, after the base theme's. Aim at one widget with `:root[data-widget="fullwidget.clock"] .time { … }`.
- Fonts and pictures go in the theme's folder, with relative paths: `url(fonts/x.woff2)`.

Theme rules: at most 10 MB and 200 files, CSS, fonts, pictures and text only; nothing from outside addresses (`https://…`, `//…`, an outside `@import`), as a theme's CSS is in every widget page; fonts come with their licence file (e.g. `fonts/OFL.txt`), which must let you share them; text put in with `content:` is pointed out to the reviewer. You don't make the preview picture: the market's build draws the real clock and countdown in your theme.

**Desks (FullWidget 2.0 and later)** are whole desktops: which widgets, where, set up how, with which theme, maybe a wallpaper. People press Look in the Control Center, see it on their own screen, then apply it in one go.
1. Arrange your desktop in FullWidget, then My widgets → Desks… → Export this desktop, and save a .fwdesk. Leave the settings marked Personal (a city, a feed's address, a countdown's name…) unticked.
2. Unzip the .fwdesk (it's a zip) into `desks/<your-github-name>.<desk>/` (the folder named after the id): `desk.json`, `preview.png`, and the wallpaper if there is one. Leave out any `themes/` or `widgets/` folder.
3. Add `"id": "<your-github-name>.<desk>"` and `"version": "1.0.0"` at the top of `desk.json`, and raise the version with every update.

Desk rules: built-in widgets and this market's only (`"from": "builtin"` or `"market"`), so submit a widget of your own to `widgets/` first, and a desk carries none; the theme is built in or on this market; no values of settings that are someone's own (`"private": true` in the widget's `widget.json`, and folder settings); a wallpaper you may share, with `wallpaper.shared: true`, its source in `wallpaper.source` and its author or licence in `wallpaper.credit` (a picture you may not share: drop the file and `wallpaper.file`, keep the `source`); 20 MB at most with the wallpaper; `preview.png` is required (FullWidget draws it when exporting: the widgets on the wallpaper, never a screenshot); a widget's own CSS can't reach outside addresses either.
