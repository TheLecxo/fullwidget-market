// Builds the market website into _site/: the pages, index.json (the catalog FullWidget reads),
// one .fwz package per widget, and each widget's icon and preview pictures; one .fwtheme per
// theme, with its pictures.
//   node scripts/build.mjs [--fullwidget <FullWidget source folder>]
// Themes' pictures are drawn by FullWidget's build/theme-previews.mjs (the real widgets in that
// theme, in a headless Chrome or Edge): give --fullwidget (or FULLWIDGET_SRC) to draw them. Without
// it, or with a FullWidget that doesn't have that script yet, a theme's own preview.png is used.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { ROOT, WIDGETS, PLUGINS, THEMES, checkWidget, widgetFolders, checkPlugin, pluginFolders, checkTheme, themeFolders, git, zip, sha256 } from "./lib.mjs";

const argv = process.argv.slice(2);
const fullwidget = argv.includes("--fullwidget") ? path.resolve(argv[argv.indexOf("--fullwidget") + 1]) : process.env.FULLWIDGET_SRC ? path.resolve(process.env.FULLWIDGET_SRC) : null;

const OUT = path.join(ROOT, "_site");
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "packages"), { recursive: true });

const widgets = [];
let failed = 0;
for (const folder of widgetFolders()) {
  const r = checkWidget(folder);
  if (r.errors.length) {
    failed++;
    console.error(`✗ ${folder}\n  ${r.errors.join("\n  ")}`);
    continue;
  }
  const m = r.manifest, dir = path.join(WIDGETS, folder);
  const files = r.files.map((f) => ({ rel: f.rel, data: fs.readFileSync(path.join(dir, f.rel)) }));
  const pkg = zip(files);
  const pkgName = `${m.id}-${m.version}.fwz`;
  fs.writeFileSync(path.join(OUT, "packages", pkgName), pkg);

  // icon and pictures, for the website and the control center
  const assets = path.join(OUT, "assets", m.id);
  const copy = (rel) => {
    const to = path.join(assets, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(dir, rel), to);
  };
  if (m.icon) copy(m.icon);
  let previews = [];
  if (m.preview) {
    const re = new RegExp("^" + m.preview.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{theme\}/g, "[a-z]+").replace(/\{lang\}/g, "[A-Za-z-]+") + "$");
    previews = r.files.filter((f) => re.test(f.rel)).map((f) => f.rel);
    previews.forEach(copy);
  }

  widgets.push({
    id: m.id,
    name: m.name,
    description: m.description ?? "",
    author: m.author ?? "",
    version: m.version,
    category: m.category ?? "other",
    permissions: (m.permissions ?? []).filter((p) => typeof p === "string"),
    size: { width: m.size?.width ?? 240, height: m.size?.height ?? 120 },
    icon: m.icon ? `assets/${m.id}/${m.icon}` : null,
    preview: m.preview ? `assets/${m.id}/${m.preview}` : null,
    previews: previews.map((p) => `assets/${m.id}/${p}`),
    package: `packages/${pkgName}`,
    sha256: sha256(pkg),
    bytes: pkg.length,
    files: files.length,
    homepage: m.homepage ?? null,
    // when the widget's folder last changed (the time of the git commit)
    updated: git("log", "-1", "--format=%cI", "--", `widgets/${folder}`) || new Date().toISOString(),
  });
  console.log(`✓ ${m.id} ${m.version}  ${(pkg.length / 1024).toFixed(1)} KB`);
}
// official plugins: a zip of the folder each
const plugins = [];
for (const folder of pluginFolders()) {
  const r = checkPlugin(folder);
  if (r.errors.length) {
    failed++;
    console.error(`✗ plugins/${folder}\n  ${r.errors.join("\n  ")}`);
    continue;
  }
  const m = r.manifest, dir = path.join(PLUGINS, folder);
  const pkg = zip(r.files.map((f) => ({ rel: f.rel, data: fs.readFileSync(path.join(dir, f.rel)) })));
  const pkgName = `${folder}-${m.version}.zip`;
  fs.writeFileSync(path.join(OUT, "packages", pkgName), pkg);
  plugins.push({
    id: folder,
    name: m.name,
    description: m.description ?? "",
    author: m.author ?? "FullWidget",
    version: m.version,
    run: m.run,
    package: `packages/${pkgName}`,
    sha256: sha256(pkg),
    bytes: pkg.length,
    files: r.files.length,
    source: `plugins/${folder}`,
    updated: git("log", "-1", "--format=%cI", "--", `plugins/${folder}`) || new Date().toISOString(),
  });
  console.log(`✓ plugin ${folder} ${m.version}  ${(pkg.length / 1024).toFixed(1)} KB`);
}
// themes: a .fwtheme (a zip of the folder) each, and pictures of it
const themes = [];
const themeDirs = [];
for (const folder of themeFolders()) {
  const r = checkTheme(folder);
  if (r.errors.length) {
    failed++;
    console.error(`✗ themes/${folder}\n  ${r.errors.join("\n  ")}`);
    continue;
  }
  const m = r.manifest, dir = path.join(THEMES, folder);
  const pkg = zip(r.files.map((f) => ({ rel: f.rel, data: fs.readFileSync(path.join(dir, f.rel)) })));
  const pkgName = `${m.id}-${m.version}.fwtheme`;
  fs.writeFileSync(path.join(OUT, "packages", pkgName), pkg);
  themeDirs.push(dir);
  themes.push({
    id: m.id,
    name: m.name,
    description: m.description ?? "",
    author: m.author ?? "",
    version: m.version,
    base: m.base ?? null,
    preview: null, // filled in below
    package: `packages/${pkgName}`,
    sha256: sha256(pkg),
    bytes: pkg.length,
    files: r.files.length,
    updated: git("log", "-1", "--format=%cI", "--", `themes/${folder}`) || new Date().toISOString(),
  });
  console.log(`✓ theme ${m.id} ${m.version}  ${(pkg.length / 1024).toFixed(1)} KB`);
}
const LANGS = ["zh-TW", "zh-CN", "en"];
const drawer = fullwidget && path.join(fullwidget, "build", "theme-previews.mjs");
if (themes.length && drawer && fs.existsSync(drawer)) {
  // the real widgets in each theme
  execFileSync(process.execPath, [drawer, "--out", path.join(OUT, "assets", "themes"), ...themeDirs], { stdio: "inherit" });
  for (const th of themes)
    th.preview = Object.fromEntries(LANGS.filter((l) => fs.existsSync(path.join(OUT, "assets", "themes", th.id, `preview.${l}.png`)))
      .map((l) => [l, `assets/themes/${th.id}/preview.${l}.png`]));
} else if (themes.length) console.log(`  (theme pictures not drawn: ${fullwidget ? `${drawer} isn't there` : "no --fullwidget"}; using each theme's preview.png)`);
for (const th of themes) {
  if (th.preview && Object.keys(th.preview).length) continue;
  const own = path.join(THEMES, th.id, "preview.png");
  if (fs.existsSync(own)) {
    fs.mkdirSync(path.join(OUT, "assets", "themes", th.id), { recursive: true });
    fs.copyFileSync(own, path.join(OUT, "assets", "themes", th.id, "preview.png"));
    th.preview = `assets/themes/${th.id}/preview.png`;
  } else th.preview = null;
}

if (failed) {
  console.error(`\n${failed} widget(s), plugin(s) or theme(s) failed the check; nothing was published.`);
  process.exit(1);
}

const index = { format: 1, name: "FullWidget 組件市場", updated: new Date().toISOString(), widgets, plugins, themes };
fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify(index, null, 1));
// the website itself
fs.cpSync(path.join(ROOT, "site"), OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, ".nojekyll"), "");
console.log(`\n${widgets.length} widget(s), ${plugins.length} plugin(s), ${themes.length} theme(s) → _site/`);
