const fs = require("node:fs");
const path = require("node:path");
const https = require("node:https");
const { createHash, randomUUID } = require("node:crypto");
const { Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");

const project = "Kijiiin/KitsuStream-2";
const releases = "https://github.com/" + project + "/releases";
const api = "https://api.github.com/repos/" + project + "/releases?per_page=100";
const semver = /^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})$/;
const maxBytes = 1024 * 1024 * 1024;
// Shared release tags have a leading v. Older unprefixed tags belong to the previous numbering.
const prefix = "v";
const hosts = new Set(["github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com",
  "github-releases.githubusercontent.com"]);

class UpdateError extends Error {}

function newer(a, b) {
  if (!semver.test(a) || !semver.test(b)) return false;
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i=0; i<3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

function selectRelease(list, current) {
  if (!Array.isArray(list)) throw new UpdateError("Risposta di GitHub non valida. Riprova più tardi.");
  let best = null;
  let incomplete = false;
  for (const item of list) {
    if (item?.draft !== false || item.prerelease !== false || typeof item.tag_name !== "string" ||
        !item.tag_name.startsWith(prefix)) continue;
    const version = item.tag_name.slice(prefix.length);
    if (!newer(version, current) || (best && !newer(version, best.version))) continue;
    const name = "KitsuStream-Windows-" + version + "-x64.exe";
    const url = releases + "/download/" + item.tag_name + "/" + name;
    const asset = Array.isArray(item.assets) && item.assets.find(a => a?.name === name);
    if (!asset) continue;
    if (asset.state !== "uploaded" || asset.browser_download_url !== url ||
        !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > maxBytes ||
        !/^sha256:[0-9a-f]{64}$/.test(asset.digest)) {
      incomplete = true;
      continue;
    }
    best = { version, name, url, size: asset.size, hash: asset.digest.slice(7),
      page: releases + "/tag/" + item.tag_name };
  }
  if (!best && incomplete) throw new UpdateError("La release Windows non è ancora completa. Riprova più tardi.");
  return best;
}

function trustedDownload(url) {
  return url.protocol === "https:" && !url.port && !url.username && !url.password && hosts.has(url.hostname);
}

async function request(url, signal, metadata = false, redirects = 0) {
  if (redirects > 4 || !(metadata ? url === api : trustedDownload(new URL(url)))) {
    throw new UpdateError("Indirizzo di download non valido.");
  }
  const response = await new Promise((resolve, reject) => {
    const req = https.get(url, {
      signal, headers: { "User-Agent": "KitsuStream-Windows", Accept: metadata ? "application/vnd.github+json" : "application/octet-stream" },
    }, resolve);
    req.once("error", reject);
    req.setTimeout(30000, () => req.destroy(new Error("Timeout")));
  });
  const status = response.statusCode;
  if (status === 200) return response;
  response.destroy();
  if (!metadata && [301,302,303,307,308].includes(status) && response.headers.location) {
    return request(new URL(response.headers.location, url).href, signal, false, redirects + 1);
  }
  if (status === 403 || status === 429) throw new UpdateError("GitHub ha limitato le richieste. Riprova più tardi.");
  throw new UpdateError(metadata ? "Non riesco a leggere le release su GitHub." : "Installer non disponibile. Ricontrolla le release.");
}

async function check(current, signal) {
  const limit = AbortSignal.any([signal, AbortSignal.timeout(20000)]);
  const response = await request(api, limit, true);
  let length = 0;
  const chunks = [];
  for await (const chunk of response) {
    length += chunk.length;
    if (length > 8 * 1024 * 1024) throw new UpdateError("Risposta di GitHub troppo grande.");
    chunks.push(chunk);
  }
  return selectRelease(JSON.parse(Buffer.concat(chunks).toString("utf8")), current);
}

async function verified(file, release) {
  try {
    const stat = await fs.promises.lstat(file);
    if (!stat.isFile() || stat.size !== release.size) return false;
    const hash = createHash("sha256");
    for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
    return hash.digest("hex") === release.hash;
  } catch { return false; }
}

async function download(dir, release, signal, progress, open = request) {
  await fs.promises.mkdir(dir, { recursive: true });
  const output = path.join(dir, release.name);
  const partial = path.join(dir, randomUUID() + ".part");
  let bytes = 0;
  const hash = createHash("sha256");
  const invalid = () => new UpdateError("Il file non corrisponde alla release GitHub. Scaricalo di nuovo.");
  try {
    const input = await open(release.url, signal);
    const meter = new Transform({
      transform(chunk, encoding, done) {
        bytes += chunk.length;
        if (bytes > release.size) return done(invalid());
        hash.update(chunk);
        progress(bytes);
        done(null, chunk);
      },
    });
    await pipeline(input, meter, fs.createWriteStream(partial, { flags: "wx" }), { signal });
    if (bytes !== release.size || hash.digest("hex") !== release.hash) throw invalid();
    signal.throwIfAborted();
    await fs.promises.rename(partial, output);
    return output;
  } finally {
    await fs.promises.unlink(partial).catch(() => {});
  }
}

async function cleanup(dir, current) {
  const files = await fs.promises.readdir(dir).catch(() => []);
  for (const name of files) {
    const v = /^KitsuStream-Windows-([\d.]+)-x64\.exe$/.exec(name)?.[1];
    if ((v && semver.test(v) && !newer(v, current)) || /^[0-9a-f-]{36}\.part$/.test(name)) {
      const file = path.join(dir,name);
      const old = v || await fs.promises.stat(file).then(s=>Date.now()-s.mtimeMs > 86400000,()=>false);
      if (old) await fs.promises.unlink(file).catch(() => {});
    }
  }
}

module.exports = { releases, check, selectRelease, trustedDownload, verified, download, cleanup, UpdateError };
