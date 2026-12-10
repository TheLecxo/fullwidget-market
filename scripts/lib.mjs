// Shared by check.mjs and build.mjs. Plain Node (20+), no packages: nothing to install, nothing
// third-party running in the market's CI.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

export const ROOT = path.resolve(import.meta.dirname, "..");
export const WIDGETS = path.join(ROOT, "widgets");
/** Official plugins (FullWidget's own, never submitted): plugins/<id>/ with plugin.json. */
export const PLUGINS = path.join(ROOT, "plugins");

export const CATEGORIES = ["time", "weather", "system", "productivity", "info", "media"];
const SIMPLE_PERMISSIONS = ["system", "notify", "audio", "media", "shell.open", "shell.launch"];
const ID = /^[a-z0-9][a-z0-9._-]{1,63}$/;
const VERSION = /^\d+\.\d+\.\d+([-+][0-9A-Za-z.-]+)?$/;
const HOST = /^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)*(:\d+)?$/;
// a widget is HTML, CSS, JS, pictures, fonts and sounds; anything that runs outside the page is refused
const REFUSED = new Set([".exe", ".dll", ".com", ".bat", ".cmd", ".ps1", ".psm1", ".vbs", ".vbe", ".wsf", ".wsh", ".hta",
  ".msi", ".msp", ".scr", ".cpl", ".sys", ".jar", ".sh", ".lnk", ".url", ".reg", ".inf", ".so", ".dylib", ".appref-ms"]);
export const LIMITS = { bytes: 5 * 1024 * 1024, files: 300 };

/** widget.json may have // comments and trailing commas, as FullWidget allows. */
export function parseJsonc(text) {
  text = text.replace(/^﻿/, ""); // a byte-order mark, as Notepad sometimes saves
  let out = "", i = 0, inStr = false;
  while (i < text.length) {
    const c = text[i], n = text[i + 1];
    if (inStr) {
      out += c;
      if (c === "\\") { out += n ?? ""; i += 2; continue; }
      if (c === '"') inStr = false;
      i++;
    } else if (c === '"') { inStr = true; out += c; i++; }
    else if (c === "/" && n === "/") { while (i < text.length && text[i] !== "\n") i++; }
    else if (c === "/" && n === "*") { i += 2; while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++; i += 2; }
    else { out += c; i++; }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}

/** Every file of a widget, as paths relative to its folder with "/". Hidden ones are left out. */
export function listFiles(dir) {
  const out = [];
  (function walk(d, rel) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith(".") || e.name === "node_modules") continue;
      const p = path.join(d, e.name), r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isSymbolicLink()) out.push({ rel: r, link: true });
      else if (e.isDirectory()) walk(p, r);
      else out.push({ rel: r, bytes: fs.statSync(p).size });
    }
  })(dir, "");
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

/** "1.10.0" vs "1.9.2", by numbers. */
export function compareVersions(a, b) {
  const p = (v) => String(v).split(/[-+]/)[0].split(".").map((x) => parseInt(x, 10) || 0);
  const x = p(a), y = p(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

const pick = (v) => (v && typeof v === "object" ? v["zh-TW"] || v.en || v["zh-CN"] || Object.values(v)[0] : v);

/**
 * Reviews one widget folder. Returns { id, manifest, files, errors, warnings }.
 * Errors stop it from being published; warnings are for the person reviewing the pull request.
 */
export function checkWidget(folder, { published } = {}) {
  const dir = path.join(WIDGETS, folder);
  const errors = [], warnings = [];
  const r = { folder, id: folder, manifest: null, files: [], errors, warnings };
  const file = path.join(dir, "widget.json");
  if (!fs.existsSync(file)) { errors.push("沒有 widget.json / widget.json is missing"); return r; }
  let m;
  try { m = parseJsonc(fs.readFileSync(file, "utf8")); }
  catch (e) { errors.push(`widget.json 格式有誤 / is not valid JSON: ${e.message}`); return r; }
  r.manifest = m;

  // who it is
  if (typeof m.id !== "string" || !ID.test(m.id)) errors.push(`id「${m.id}」不合規則：小寫英文、數字和 . _ -，2–64 個字元 / bad id`);
  else {
    if (m.id !== folder) errors.push(`資料夾名稱要和 id 一樣：widgets/${m.id}/ / the folder must be named after the id`);
    for (const prefix of ["fullwidget.", "deskwidgets."]) // deskwidgets.: the built-in ids before the rename
      if (m.id.startsWith(prefix)) errors.push(`${prefix} 開頭的 id 留給內建組件 / ids starting with ${prefix} are reserved`);
    if (m.id.startsWith("user.")) errors.push("user. 開頭的 id 是本機自己寫的組件用的，請改成「你的 GitHub 帳號.組件名」 / user. is for local widgets; use <github-name>.<widget>");
    if (!m.id.includes(".")) errors.push("id 要寫成「你的 GitHub 帳號.組件名」，例如 octocat.clock / the id must look like <github-name>.<widget>");
  }
  if (!pick(m.name)) errors.push("缺少 name / name is missing");
  if (!pick(m.description)) warnings.push("沒有 description，組件庫的卡片上會是空白 / no description");
  if (typeof m.version !== "string" || !VERSION.test(m.version)) errors.push(`version「${m.version}」要像 1.0.0 / version must look like 1.0.0`);
  if (!m.author) warnings.push("沒有 author / no author");
  if (m.category != null && !CATEGORIES.includes(m.category)) warnings.push(`category「${m.category}」不是 ${CATEGORIES.join("、")} 之一，會放在「其他」`);

  // what it may do
  const perms = Array.isArray(m.permissions) ? m.permissions : m.permissions == null ? [] : null;
  if (!perms) errors.push("permissions 要是一個陣列 / permissions must be an array");
  for (const p of perms || []) {
    if (typeof p !== "string") { errors.push(`看不懂的權限 ${JSON.stringify(p)}`); continue; }
    if (SIMPLE_PERMISSIONS.includes(p)) continue;
    if (p.startsWith("network:")) {
      const h = p.slice(8);
      if (h === "*") warnings.push("⚠ network:*：可以連到任何網站 / may reach any website");
      else if (!HOST.test(h)) errors.push(`權限 ${p} 的網址看不懂 / bad host in ${p}`);
      continue;
    }
    if (p.startsWith("plugin:")) {
      // only the official plugins in this market; a plugin of your own stays on your PC
      const id = p.slice(7);
      if (!id.startsWith("fullwidget.") || !fs.existsSync(path.join(PLUGINS, id, "plugin.json")))
        errors.push(`${p}：市場上的組件只能用這裏的官方插件（plugins/ 裏的 fullwidget.*）/ market widgets may only use the official plugins in plugins/`);
      else warnings.push(`需要官方插件 ${id} / needs the official plugin ${id}`);
      continue;
    }
    if (p === "shell.run") { errors.push("shell.run 只給用戶自己寫的組件，市場不收 / shell.run is only for widgets people write for themselves"); continue; }
    errors.push(`FullWidget 不認識的權限「${p}」/ unknown permission`);
  }
  if ((perms || []).includes("shell.launch")) warnings.push("⚠ shell.launch：可以打開電腦上的程式和檔案 / may open programs and files");

  // its files
  if (!fs.existsSync(dir)) return r;
  const files = r.files = listFiles(dir);
  const total = files.reduce((s, f) => s + (f.bytes || 0), 0);
  if (files.length > LIMITS.files) errors.push(`檔案太多（${files.length} 個，最多 ${LIMITS.files}）/ too many files`);
  if (total > LIMITS.bytes) errors.push(`太大（${(total / 1048576).toFixed(1)} MB，最多 5 MB）/ too large`);
  for (const f of files) {
    if (f.link) errors.push(`${f.rel}：不能用捷徑或符號連結 / links are not allowed`);
    const ext = path.extname(f.rel).toLowerCase();
    if (REFUSED.has(ext)) errors.push(`${f.rel}：組件裏不能放 ${ext} 檔案 / ${ext} files are not allowed`);
  }
  const entry = m.entry || "index.html";
  if (!files.some((f) => f.rel === entry)) errors.push(`找不到頁面 ${entry} / entry page not found`);
  if (m.icon && !files.some((f) => f.rel === m.icon)) errors.push(`找不到圖標 ${m.icon} / icon not found`);
  if (!m.icon) warnings.push("沒有 icon，會顯示名稱的第一個字 / no icon");
  if (m.preview) {
    const re = new RegExp("^" + m.preview.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{theme\}/g, "[a-z]+").replace(/\{lang\}/g, "[A-Za-z-]+") + "$");
    if (!files.some((f) => re.test(f.rel))) warnings.push(`preview 指向的圖片一張都沒有 / no picture matches ${m.preview}`);
  } else warnings.push("沒有 preview 預覽圖，市場上只會顯示圖標 / no preview picture");
  if (!m.size || m.size.grow == null) warnings.push("size 裏沒有 grow，拉大時內容不會跟着變大（見開發文檔）/ no size.grow");

  // things a reviewer should look at
  for (const f of files.filter((x) => /\.(html?|js|mjs)$/i.test(x.rel))) {
    const text = fs.readFileSync(path.join(dir, f.rel), "utf8");
    if (/<script[^>]+src\s*=\s*["']?https?:/i.test(text)) warnings.push(`⚠ ${f.rel}：從網上載入程式碼，審核時看不到它做什麼 / loads code from the web`);
    if (/\beval\s*\(|new\s+Function\s*\(/.test(text)) warnings.push(`⚠ ${f.rel}：用了 eval / new Function`);
  }

  // an update must come with a higher version
  if (published && m.version && published !== m.version && compareVersions(m.version, published) <= 0)
    errors.push(`版本要比市場上的 ${published} 新 / the version must be higher than ${published}`);
  if (published && published === m.version) r.unchangedVersion = true;
  return r;
}

// a plugin is source code that FullWidget runs: scripts and text, nothing prebuilt
const PLUGIN_FILES = new Set([".json", ".md", ".txt", ".ps1", ".psm1", ".cs", ".py", ".js", ".mjs"]);

/** Reviews one official plugin folder: { id, manifest, files, errors, warnings }. */
export function checkPlugin(folder, { published } = {}) {
  const dir = path.join(PLUGINS, folder);
  const errors = [], warnings = [];
  const r = { folder, id: folder, manifest: null, files: [], errors, warnings };
  if (!folder.startsWith("fullwidget.") || !ID.test(folder)) errors.push("官方插件的資料夾要叫 fullwidget.<名稱> / official plugins are named fullwidget.<name>");
  const file = path.join(dir, "plugin.json");
  if (!fs.existsSync(file)) { errors.push("沒有 plugin.json / plugin.json is missing"); return r; }
  let m;
  try { m = parseJsonc(fs.readFileSync(file, "utf8")); }
  catch (e) { errors.push(`plugin.json 格式有誤 / is not valid JSON: ${e.message}`); return r; }
  r.manifest = m;
  if (!pick(m.name)) errors.push("缺少 name / name is missing");
  if (!pick(m.description)) warnings.push("沒有 description / no description");
  if (typeof m.version !== "string" || !VERSION.test(m.version)) errors.push(`version「${m.version}」要像 1.0.0 / version must look like 1.0.0`);
  if (typeof m.run !== "string" || !m.run.trim()) errors.push("缺少 run：怎樣啟動它 / run is missing");
  const files = r.files = listFiles(dir);
  for (const f of files) {
    if (f.link) errors.push(`${f.rel}：不能用捷徑或符號連結 / links are not allowed`);
    if (!PLUGIN_FILES.has(path.extname(f.rel).toLowerCase())) errors.push(`${f.rel}：插件只放原始碼和文字檔 / plugins hold source and text only`);
  }
  if (files.reduce((s, f) => s + (f.bytes || 0), 0) > 1024 * 1024) errors.push("太大（最多 1 MB）/ too large");
  if (published && m.version && published !== m.version && compareVersions(m.version, published) <= 0)
    errors.push(`版本要比市場上的 ${published} 新 / the version must be higher than ${published}`);
  if (published && published === m.version) r.unchangedVersion = true;
  return r;
}

// ── themes (FullWidget 2.0): themes/<id>/ with theme.json, theme.css, fonts and pictures ──

export const THEMES = path.join(ROOT, "themes");
/** The built-in themes: a theme may build on one of them ("base"), never take their ids. */
export const BUILTIN_THEMES = ["instrument", "type", "paper"];
const THEME_FILES = new Set([".json", ".css", ".woff2", ".woff", ".ttf", ".otf", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".txt", ".md", ""]);
const FONT = /\.(woff2?|ttf|otf)$/i;
const LICENSE = /(^|\/)(licen[cs]e|ofl|copying)[^/]*$/i;
const APPEARANCE = { style: "string", background: "string", backgroundOpacity: "number", textColor: "string", accentColor: "string",
  fontFamily: "string", fontScale: "number", radius: "number", shadow: "boolean", padding: "number", opacity: "number" };
export const THEME_LIMITS = { bytes: 10 * 1024 * 1024, files: 200 };

/** CSS without its comments, so a URL in a comment isn't taken for one. */
const uncomment = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");

/**
 * Reviews one theme folder: { id, manifest, files, errors, warnings }, like checkWidget.
 * A theme only changes how widgets look, and its CSS lands in every widget page: so it mustn't
 * reach the network (each page would tell some server it's open), fonts come with their licence,
 * and CSS that replaces text is pointed out to the reviewer.
 */
export function checkTheme(folder, { published } = {}) {
  const dir = path.join(THEMES, folder);
  const errors = [], warnings = [];
  const r = { folder, id: folder, manifest: null, files: [], errors, warnings };
  const file = path.join(dir, "theme.json");
  if (!fs.existsSync(file)) { errors.push("沒有 theme.json / theme.json is missing"); return r; }
  let m;
  try { m = parseJsonc(fs.readFileSync(file, "utf8")); }
  catch (e) { errors.push(`theme.json 格式有誤 / is not valid JSON: ${e.message}`); return r; }
  r.manifest = m;

  if (typeof m.id !== "string" || !ID.test(m.id)) errors.push(`id「${m.id}」不合規則：小寫英文、數字和 . _ -，2–64 個字元 / bad id`);
  else {
    if (m.id !== folder) errors.push(`資料夾名稱要和 id 一樣：themes/${m.id}/ / the folder must be named after the id`);
    if (BUILTIN_THEMES.includes(m.id)) errors.push(`${m.id} 是內建主題的 id / ${m.id} is a built-in theme's id`);
    for (const prefix of ["fullwidget.", "deskwidgets.", "user.", "my."])
      if (m.id.startsWith(prefix)) errors.push(`${prefix} 開頭的 id 不能用，請改成「你的 GitHub 帳號.主題名」 / ids starting with ${prefix} are reserved`);
    if (!m.id.includes(".")) errors.push("id 要寫成「你的 GitHub 帳號.主題名」，例如 octocat.sakura / the id must look like <github-name>.<theme>");
  }
  if (!pick(m.name)) errors.push("缺少 name / name is missing");
  if (!pick(m.description)) warnings.push("沒有 description / no description");
  if (typeof m.version !== "string" || !VERSION.test(m.version)) errors.push(`version「${m.version}」要像 1.0.0 / version must look like 1.0.0`);
  if (!m.author) warnings.push("沒有 author / no author");
  if (m.base != null && !BUILTIN_THEMES.includes(m.base))
    errors.push(`base「${m.base}」要是內建主題之一：${BUILTIN_THEMES.join("、")}；獨立的主題不寫 base / base must be a built-in theme`);
  if (m.base == null) warnings.push("沒有 base：獨立主題，組件為內建主題做的專屬設計不會套用 / stands alone: widgets show their plain look");
  if (m.appearance != null && (typeof m.appearance !== "object" || Array.isArray(m.appearance))) errors.push("appearance 要是一個物件 / appearance must be an object");
  for (const [k, v] of Object.entries(m.appearance && typeof m.appearance === "object" ? m.appearance : {})) {
    if (!(k in APPEARANCE)) warnings.push(`appearance 裏的「${k}」FullWidget 不認得，會被忽略 / unknown appearance key`);
    else if (typeof v !== APPEARANCE[k]) errors.push(`appearance.${k} 要是 ${APPEARANCE[k]} / appearance.${k} must be a ${APPEARANCE[k]}`);
  }

  if (!fs.existsSync(dir)) return r;
  const files = r.files = listFiles(dir);
  const total = files.reduce((s, f) => s + (f.bytes || 0), 0);
  if (files.length > THEME_LIMITS.files) errors.push(`檔案太多（${files.length} 個，最多 ${THEME_LIMITS.files}）/ too many files`);
  if (total > THEME_LIMITS.bytes) errors.push(`太大（${(total / 1048576).toFixed(1)} MB，最多 10 MB）/ too large`);
  for (const f of files) {
    if (f.link) errors.push(`${f.rel}：不能用捷徑或符號連結 / links are not allowed`);
    if (!THEME_FILES.has(path.extname(f.rel).toLowerCase())) errors.push(`${f.rel}：主題裏只放 CSS、字體、圖片和說明 / a theme holds CSS, fonts, pictures and text only`);
  }
  if (files.some((f) => FONT.test(f.rel)) && !files.some((f) => LICENSE.test(f.rel)))
    errors.push("帶了字體就要附上它的授權檔（例如 fonts/OFL.txt）/ fonts must come with their licence file");

  const css = files.filter((f) => /\.css$/i.test(f.rel));
  if (!files.some((f) => f.rel === "theme.css")) warnings.push("沒有 theme.css，只換顏色和形狀 / no theme.css: only colours and shapes change");
  for (const f of css) {
    // data: addresses go first, as an SVG inside one may hold url(#…) of its own
    const text = uncomment(fs.readFileSync(path.join(dir, f.rel), "utf8"))
      .replace(/url\(\s*(["'])data:[\s\S]*?\1\s*\)/gi, "url()").replace(/url\(\s*data:[^)]*\)/gi, "url()");
    const at = path.posix.dirname(f.rel);
    // nothing from the network: url(), @import and image-set() only point at the theme's own files
    for (const hit of text.matchAll(/(?:url\(\s*(['"]?)\s*([^'")]*?)\s*\1\s*\)|@import\s+(?:url\(\s*)?['"]([^'"]+)['"])/gi)) {
      const ref = hit[2] ?? hit[3];
      if (!ref || ref.startsWith("data:") || ref.startsWith("#")) continue;
      if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(ref)) { errors.push(`${f.rel}：不能連到外面的網址 ${ref}，字體和圖片要放在主題裏 / no outside addresses`); continue; }
      const target = path.posix.normalize(path.posix.join(at, ref.split(/[?#]/)[0]));
      if (target.startsWith("..") || target.startsWith("/")) errors.push(`${f.rel}：${ref} 指到主題外面 / points outside the theme`);
      else if (!files.some((x) => x.rel === target)) errors.push(`${f.rel}：找不到 ${ref} / ${ref} not found`);
    }
    // text put in with content: can change what a widget says; a reviewer looks at it
    for (const [, value] of text.matchAll(/content\s*:\s*([^;}]+)/gi)) {
      const v = value.trim();
      if (!/^(""|''|none|normal)(\s*!important)?$/i.test(v)) warnings.push(`⚠ ${f.rel}：content: ${v.slice(0, 40)}，看看有沒有改掉組件的文字 / check it doesn't replace a widget's text`);
    }
    if (/expression\s*\(|behavior\s*:|-moz-binding/i.test(text)) errors.push(`${f.rel}：不能用 expression / behavior / -moz-binding`);
  }

  if (published && m.version && published !== m.version && compareVersions(m.version, published) <= 0)
    errors.push(`版本要比市場上的 ${published} 新 / the version must be higher than ${published}`);
  if (published && published === m.version) r.unchangedVersion = true;
  return r;
}

export function themeFolders() {
  return fs.existsSync(THEMES) ? fs.readdirSync(THEMES, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => e.name).sort() : [];
}

// ── desks (FullWidget 2.0): desks/<id>/ with desk.json, preview.png and maybe its wallpaper ──

export const DESKS = path.join(ROOT, "desks");
/** A desk on the market, its wallpaper included. */
export const DESK_LIMITS = { bytes: 20 * 1024 * 1024, widgets: 100 };
const DESK_FILE = /^(desk\.json|preview\.png|wallpaper\.(jpg|jpeg|png|webp))$/i;
const LINK = /^https?:\/\/\S+$/i;
/**
 * The built-in widgets' settings that are someone's own, for when FullWidget's source isn't at
 * hand (the check reads them from its widgets/ folder when it is, with --fullwidget).
 */
const BUILTIN_PRIVATE = {
  "fullwidget.weather": ["city"], "fullwidget.forecast": ["city"], "fullwidget.airquality": ["city"], "fullwidget.sunmoon": ["city"],
  "fullwidget.countdown": ["title", "date"], "fullwidget.rss": ["url"], "fullwidget.network": ["target"],
  "fullwidget.infocard": ["template"], "fullwidget.photoframe": ["folder"],
};

/** FullWidget's built-in widgets (id → widget.json) from its source folder, or null without one. */
export function builtinWidgets(fullwidget) {
  const dir = fullwidget && path.join(fullwidget, "widgets");
  if (!dir || !fs.existsSync(dir)) return null;
  const all = new Map();
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, e.name, "widget.json");
    if (!e.isDirectory() || !fs.existsSync(file)) continue;
    try { const m = parseJsonc(fs.readFileSync(file, "utf8")); all.set(m.id, m); } catch { /* not ours to judge */ }
  }
  return all;
}

/** Settings that are someone's own: "private" in widget.json, and any folder or file. */
const isPrivate = (s) => s && (s.private === true || s.type === "folder" || s.type === "file");

/**
 * Reviews one desk folder: { id, desk, files, errors, warnings }, like checkWidget.
 * A desk on the market uses only built-in widgets and the market's own, carries no widget or
 * theme of its own, holds no value of a setting that is someone's own, and has a wallpaper only
 * with where it comes from and a say-so that it may be shared.
 */
export function checkDesk(folder, { published, fullwidget } = {}) {
  const dir = path.join(DESKS, folder);
  const errors = [], warnings = [];
  const r = { folder, id: folder, desk: null, files: [], errors, warnings };
  const file = path.join(dir, "desk.json");
  if (!fs.existsSync(file)) { errors.push("沒有 desk.json / desk.json is missing"); return r; }
  let d;
  try { d = parseJsonc(fs.readFileSync(file, "utf8")); }
  catch (e) { errors.push(`desk.json 格式有誤 / is not valid JSON: ${e.message}`); return r; }
  r.desk = d;

  if (typeof d.id !== "string" || !ID.test(d.id)) errors.push(`id「${d.id}」不合規則：小寫英文、數字和 . _ -，2–64 個字元 / bad id`);
  else {
    if (d.id !== folder) errors.push(`資料夾名稱要和 id 一樣：desks/${d.id}/ / the folder must be named after the id`);
    for (const prefix of ["fullwidget.", "deskwidgets.", "user.", "my."])
      if (d.id.startsWith(prefix)) errors.push(`${prefix} 開頭的 id 不能用，請改成「你的 GitHub 帳號.方案名」 / ids starting with ${prefix} are reserved`);
    if (!d.id.includes(".")) errors.push("id 要寫成「你的 GitHub 帳號.方案名」，例如 octocat.study / the id must look like <github-name>.<desk>");
  }
  if (typeof d.version !== "string" || !VERSION.test(d.version)) errors.push(`version「${d.version}」要像 1.0.0 / version must look like 1.0.0`);
  if (d.format != null && d.format !== 1) errors.push(`format ${d.format}：這個市場只收 format 1 / only format 1`);
  if (!pick(d.name)) errors.push("缺少 name / name is missing");
  if (!pick(d.description)) warnings.push("沒有 description / no description");
  if (!d.author) warnings.push("沒有 author / no author");
  if (!d.screen || !(d.screen.width > 0) || !(d.screen.height > 0)) errors.push("缺少 screen（做方案的螢幕）/ screen is missing");

  // its widgets: built in, or from this market; no setting that is someone's own
  const builtins = builtinWidgets(fullwidget);
  if (!builtins) warnings.push("沒有 FullWidget 的原始碼（--fullwidget），內建組件只按已知的個人設定檢查 / without FullWidget's source, built-in widgets are checked against a known list");
  const market = new Map(widgetFolders().map((f) => { try { return parseJsonc(fs.readFileSync(path.join(WIDGETS, f, "widget.json"), "utf8")); } catch { return null; } })
    .filter(Boolean).map((m) => [m.id, m]));
  const widgets = Array.isArray(d.widgets) ? d.widgets : [];
  if (!widgets.length) errors.push("widgets 是空的 / no widgets");
  if (widgets.length > DESK_LIMITS.widgets) errors.push(`組件太多（${widgets.length} 個，最多 ${DESK_LIMITS.widgets}）/ too many widgets`);
  r.widgetIds = [...new Set(widgets.map((w) => w && w.widget).filter(Boolean))];
  for (const [i, w] of widgets.entries()) {
    const at = `widgets[${i}]${w && w.widget ? `（${w.widget}）` : ""}`;
    if (!w || typeof w.widget !== "string" || !ID.test(w.widget)) { errors.push(`${at}：沒有合規則的 widget id / no valid widget id`); continue; }
    let spec = null;
    if (w.from === "file") { errors.push(`${at}：上市場的方案不能附帶組件，組件要先投稿到 widgets/ / a desk on the market can't carry widgets`); continue; }
    if (w.widget.startsWith("fullwidget.")) {
      if (w.from && w.from !== "builtin") errors.push(`${at}：from 要是 builtin / from must be builtin`);
      if (builtins && !builtins.has(w.widget)) errors.push(`${at}：FullWidget 沒有這個內建組件 / no such built-in widget`);
      spec = builtins ? builtins.get(w.widget) : null;
    } else {
      if (w.from !== "market") errors.push(`${at}：from 要是 market / from must be market`);
      if (!market.has(w.widget)) errors.push(`${at}：市場裏沒有這個組件，要先投稿到 widgets/ / not in this market`);
      spec = market.get(w.widget) || null;
    }
    for (const key of Object.keys(w.settings && typeof w.settings === "object" ? w.settings : {})) {
      const s = spec && Array.isArray(spec.settings) ? spec.settings.find((x) => x && x.key === key) : null;
      const own = spec ? isPrivate(s) : (BUILTIN_PRIVATE[w.widget] || []).includes(key);
      if (own) errors.push(`${at}：設定「${key}」是個人的（例如城市、網址），上市場的方案不能帶它的值 / "${key}" is someone's own and can't be in a desk on the market`);
      else if (spec && !s) warnings.push(`${at}：組件沒有「${key}」這個設定，會被略過 / the widget has no setting "${key}"`);
    }
    if (typeof w.css === "string" && /(url\(\s*['"]?\s*(?:[a-z][a-z0-9+.-]*:|\/\/)(?!data:)|@import)/i.test(uncomment(w.css).replace(/url\(\s*(["'])data:[\s\S]*?\1\s*\)/gi, "url()").replace(/url\(\s*data:[^)]*\)/gi, "url()")))
      errors.push(`${at}：css 不能連到外面的網址 / css can't reach outside addresses`);
    if (w.theme != null && !BUILTIN_THEMES.includes(w.theme) && !themeFolders().includes(w.theme))
      errors.push(`${at}：主題「${w.theme}」要是內建的或市場上的 / its theme must be built in or on the market`);
  }
  const theme = d.theme && d.theme.id;
  if (theme && !BUILTIN_THEMES.includes(theme) && !themeFolders().includes(theme))
    errors.push(`主題「${theme}」要是內建的或市場上的；自己的主題先投稿到 themes/ / the theme must be built in or on the market`);

  // its files: its picture, maybe its wallpaper, nothing else
  if (!fs.existsSync(dir)) return r;
  const files = r.files = listFiles(dir);
  const total = files.reduce((s, f) => s + (f.bytes || 0), 0);
  for (const f of files) {
    if (f.link) errors.push(`${f.rel}：不能用捷徑或符號連結 / links are not allowed`);
    else if (!DESK_FILE.test(f.rel)) errors.push(`${f.rel}：方案的資料夾只放 desk.json、preview.png 和桌布 / a desk folder holds desk.json, preview.png and its wallpaper only`);
  }
  if (total > DESK_LIMITS.bytes) errors.push(`太大（${(total / 1048576).toFixed(1)} MB，連桌布最多 20 MB）/ too large`);
  if (!files.some((f) => f.rel === "preview.png")) errors.push("沒有 preview.png：用 FullWidget 匯出的檔案裏就有 / preview.png is missing");
  const pictures = files.filter((f) => /^wallpaper\./i.test(f.rel));
  const w = d.wallpaper;
  if (pictures.length > 1) errors.push("只能有一張桌布 / one wallpaper only");
  if (pictures.length && (!w || w.file !== pictures[0].rel)) errors.push(`desk.json 的 wallpaper.file 要寫 ${pictures[0].rel} / wallpaper.file must name it`);
  if (w && w.file && !pictures.some((f) => f.rel === w.file)) errors.push(`找不到桌布 ${w.file} / wallpaper ${w.file} not found`);
  if (w && w.file) {
    if (w.shared !== true) errors.push("附上桌布要聲明有權分享（wallpaper.shared: true）/ a wallpaper needs the say-so that it may be shared");
    if (!LINK.test(w.source || "")) errors.push("桌布要寫來源網址（wallpaper.source）/ the wallpaper needs its source");
    if (!pick(w.credit)) errors.push("桌布要寫作者或授權（wallpaper.credit）/ the wallpaper needs its author or licence");
    else warnings.push(`⚠ 桌布：${w.credit}，${w.source}，請看授權是否允許分享 / check the wallpaper's licence`);
  } else if (w && w.source && !LINK.test(w.source)) errors.push("wallpaper.source 要是網址 / wallpaper.source must be a web address");

  if (published && d.version && published !== d.version && compareVersions(d.version, published) <= 0)
    errors.push(`版本要比市場上的 ${published} 新 / the version must be higher than ${published}`);
  if (published && published === d.version) r.unchangedVersion = true;
  return r;
}

export function deskFolders() {
  return fs.existsSync(DESKS) ? fs.readdirSync(DESKS, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => e.name).sort() : [];
}

export function pluginFolders() {
  return fs.existsSync(PLUGINS) ? fs.readdirSync(PLUGINS, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => e.name).sort() : [];
}

export function widgetFolders() {
  return fs.existsSync(WIDGETS) ? fs.readdirSync(WIDGETS, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => e.name).sort() : [];
}

export function git(...args) {
  try { return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); }
  catch { return ""; }
}

// ── .fwz: a zip of the widget folder ──

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(buf) { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; }

/** Zips files ({ rel, data }) the same way every time, so an unchanged widget keeps its hash. */
export function zip(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  const DOS_TIME = 0, DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01
  for (const { rel, data } of entries) {
    const name = Buffer.from(rel, "utf8");
    const packed = zlib.deflateRawSync(data, { level: 9 });
    const store = packed.length >= data.length;
    const body = store ? data : packed;
    const crc = crc32(data);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(store ? 0 : 8, 8);
    h.writeUInt16LE(DOS_TIME, 10); h.writeUInt16LE(DOS_DATE, 12); h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(body.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
    locals.push(h, name, body);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(store ? 0 : 8, 10);
    c.writeUInt16LE(DOS_TIME, 12); c.writeUInt16LE(DOS_DATE, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(body.length, 20);
    c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(offset, 42);
    centrals.push(c, name);
    offset += h.length + name.length + body.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

export const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
