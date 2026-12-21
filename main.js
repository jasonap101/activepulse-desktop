// Tendrise desktop app (Electron).
// Always runs the LIVE app from https://tendriseapp.com, so every update you publish shows up
// the next time the desktop app is opened (or brought back to the front). The site's offline cache
// keeps it working without internet. A copy bundled in the "app" folder is used only if the app has
// never been online yet.
const { app, BrowserWindow, protocol, net, shell } = require("electron");
const path = require("path");
const { pathToFileURL } = require("url");

const LIVE = "https://tendriseapp.com";
const START = LIVE + "/app.html";
// Old address (before the ActivePulse -> Tendrise rename). The first time this version opens, it starts
// there once so the site can hand this computer's saved data over to the new address.
const OLD = "https://activepulseapp.com";
const HANDOFF = OLD + "/app.html?handoff=1";
const BUNDLED = "pulse://app/index.html";

protocol.registerSchemesAsPrivileged([
  { scheme: "pulse", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);
// Keep using the data folder from before the rename (ActivePulse -> Tendrise), so nobody's
// saved check-ins, settings or sign-in disappear after updating the desktop app.
app.setPath("userData", path.join(app.getPath("appData"), "ActivePulse"));
if (!app.requestSingleInstanceLock()) app.quit();

const APP_DIR = path.join(__dirname, "app");
let win, onBundled = false;

const isOurs = (url) => [LIVE, OLD].some((b) => url === b || url.startsWith(b + "/")) || url.startsWith("pulse://");
const fs = require("fs");
const movedFlag = () => path.join(app.getPath("userData"), "moved-to-tendriseapp");

function createWindow() {
  win = new BrowserWindow({
    width: 1320, height: 860, minWidth: 960, minHeight: 620,
    backgroundColor: "#fafaf8", title: "Tendrise", autoHideMenuBar: true, show: false,
    icon: path.join(__dirname, "build", process.platform === "win32" ? "icon.ico" : "icon.png"),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true },
  });
  win.once("ready-to-show", () => win.show());

  // Web links (Stripe checkout, articles, email) open in the normal browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => {
    if (!isOurs(url)) { e.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url); }
  });

  // Never-online fallback: show the bundled copy, and switch to the live app once a connection appears.
  win.webContents.on("did-fail-load", (_e, code, _desc, url, isMain) => {
    if (!isMain || onBundled || !(url.startsWith(LIVE) || url.startsWith(OLD))) return;
    onBundled = true;
    win.loadURL(BUNDLED);
    const retry = setInterval(() => {
      net.fetch(LIVE + "/version.txt", { cache: "no-store" }).then((r) => {
        if (r.ok) { clearInterval(retry); onBundled = false; win.loadURL(START); }
      }).catch(() => {});
    }, 30000);
  });

  // Bringing the window back to the front checks for updates (the live app reloads itself if newer).
  win.on("focus", () => { if (!onBundled) win.webContents.executeJavaScript("document.dispatchEvent(new Event('visibilitychange'))").catch(() => {}); });

  // Remember once the new address has loaded, so the handoff only runs one time.
  win.webContents.on("did-navigate", (_e, url) => {
    if (url.startsWith(LIVE)) { try { fs.writeFileSync(movedFlag(), new Date().toISOString()); } catch (e) {} }
  });

  const first = !fs.existsSync(movedFlag());
  win.loadURL(first ? HANDOFF : START).catch(() => {});
}

app.whenReady().then(() => {
  protocol.handle("pulse", (req) => {
    let p = decodeURIComponent(new URL(req.url).pathname);
    if (!p || p === "/") p = "/index.html";
    const file = path.normalize(path.join(APP_DIR, p));
    if (!file.startsWith(APP_DIR)) return new Response("Forbidden", { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
  createWindow();
});
app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
