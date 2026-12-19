const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { Readable } = require("node:stream");
const path = require("node:path");
const os = require("node:os");
const fs = require("node:fs/promises");
const { selectRelease, trustedDownload, releases, verified, download, cleanup, UpdateError } = require("./updates.cjs");

const data = Buffer.from("Windows x64 test data");
function sample(v = "1.0.1") {
  const name = "KitsuStream-Windows-" + v + "-x64.exe";
  const tag = "v" + v;
  const assets = ["Android","Android-32bit","Android-TV","Android-TV-32bit"].map(kind => ({
    name: "KitsuStream-" + kind + "-" + v + ".apk", state: "uploaded",
  }));
  assets.push({ name, browser_download_url: releases + "/download/" + tag + "/" + name,
    state: "uploaded", size: data.length, digest: "sha256:" + createHash("sha256").update(data).digest("hex") });
  return { tag_name: tag, draft: false, prerelease: false, assets };
}
const find = (...items) => selectRelease(items, "1.0.0");
const release = find(sample());
const signal = () => new AbortController().signal;
async function temp(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "kitsu-updates-"));
  t.after(() => fs.rmdir(dir));
  return dir;
}

test("v1.0.0 and past shared releases do not trigger a downgrade or an update", () => {
  assert.equal(find(sample("1.0.0"),sample("0.9.9"),{...sample("1.5.0"),tag_name:"1.5.0"}),null);
});
test("shared release with four APKs selects only the Windows installer", () => {
  assert.equal(release.name, "KitsuStream-Windows-1.0.1-x64.exe");
  assert.equal(release.page, releases + "/tag/v1.0.1");
  const apk = sample();
  apk.assets.pop();
  assert.equal(find(apk), null);
});
test("versions are ordered numerically and do not depend on publication order", () => {
  assert.equal(find(sample("1.9.99"),sample("1.10.0"),sample("1.9.999")).version,"1.10.0");
  assert.equal(find(sample("1.10.99"),sample("2.0.0")).version,"2.0.0");
});
test("only stable published vX.Y.Z releases", () => {
  assert.equal(find({...sample(),draft:true},{...sample(),prerelease:true},sample("1.00.1"),sample("1.0.1-beta.2"),sample("1.1.1/../path")),null);
});
test("requires uploaded state, bounded size, expected URL and SHA-256", () => {
  for (const patch of [{state:"new"},{size:0},{size:2**35},{digest:null},{digest:"sha256:4"},
    {browser_download_url:"https://github.com/other/example/releases/download/v1.0.1/fake.exe"}]) {
    const item = sample();
    Object.assign(item.assets.at(-1),patch);
    assert.throws(()=>find(item),UpdateError);
  }
});
test("redirects are limited to HTTPS on GitHub download hosts", () => {
  assert(trustedDownload(new URL("https://release-assets.githubusercontent.com/github-production-release-asset/x")));
  for (const url of ["https://github.com.bad.example","https://user@github.com","http://github.com","https://github.com:10000","file:///tmp/file"]) {
    assert(!trustedDownload(new URL(url)));
  }
});
test("valid bytes are saved, tampered cached installer is rejected, old version cleaned", async t => {
  const dir = await temp(t);
  const bytes = [];
  const file = await download(dir,release,signal(),n=>bytes.push(n),async()=>Readable.from([data.slice(0,7),data.slice(7)]));
  assert.deepEqual(bytes,[7,data.length]);
  assert(await verified(file,release));
  await cleanup(dir,"1.0.0");assert(await verified(file,release));
  await fs.writeFile(file,Buffer.alloc(data.length));
  assert(!await verified(file,release));
  await cleanup(dir,"1.0.1");
  assert.deepEqual(await fs.readdir(dir),[]);
});
test("oversized, truncated and corrupt downloads never leave an installer", async t => {
  const dir = await temp(t);
  for(const payload of [data.slice(1),Buffer.alloc(data.length),Buffer.concat([data,data])]){
    await assert.rejects(download(dir,release,signal(),()=>{},async()=>Readable.from([payload])),UpdateError);
    assert.deepEqual(await fs.readdir(dir),[]);
  }
});
test("cancelling removes the partial file", async t => {
  const dir = await temp(t);
  const controller = new AbortController();
  await assert.rejects(download(dir,release,controller.signal,()=>controller.abort(),async()=>Readable.from([data])),{name:"AbortError"});
  assert.deepEqual(await fs.readdir(dir),[]);
});
