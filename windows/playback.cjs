const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

function positive(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function sanitizeTracking(value) {
  const owner = value?.owner;
  const target = value?.target;
  if (typeof owner !== "string" || !owner || owner.length > 128 || !positive(target?.tmdbId) ||
      typeof target.title !== "string" || !target.title.trim() || target.title.length > 500) return null;
  const info = {
    tmdbId: target.tmdbId,
    title: target.title,
    poster: typeof target.poster === "string" && target.poster.length < 2048 ? target.poster : null,
  };
  if (target.kind === "movie") return { owner, target: { ...info, kind: "movie" } };
  if (target.kind === "tv" && positive(target.season) && positive(target.episode)) {
    return { owner, target: { ...info, kind: "tv", season: target.season, episode: target.episode } };
  }
  return null;
}

function openOutbox(directory) {
  const file = path.join(directory, "playback-outbox.json");
  let pending = [];
  try {
    pending = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!Array.isArray(pending)) pending = [];
  } catch (error) {
    if (error.code !== "ENOENT") console.warn("KitsuStream: impossibile leggere i progressi locali", error);
  }
  function persist(next) {
    fs.writeFileSync(file + ".tmp", JSON.stringify(next), { mode: 0o600 });
    fs.renameSync(file + ".tmp", file);
    pending = next;
  }
  return {
    add({ owner, target }, seconds) {
      const key = target.kind === "movie"
        ? `movie:${target.tmdbId}`
        : `tv:${target.tmdbId}:${target.season}:${target.episode}`;
      const entry = { owner, key, revision: randomUUID(), target, seconds, timestamp: Date.now() };
      persist([...pending.filter((item) => item.key !== key || item.owner !== owner), entry]);
    },
    read(owner) {
      return pending.filter((entry) => entry.owner === owner);
    },
    acknowledge(owner, key, revision) {
      const next = pending.filter((entry) => entry.owner !== owner || entry.key !== key || entry.revision !== revision);
      if (next.length !== pending.length) persist(next);
    },
  };
}

function probeVideos() {
  return Array.from(document.querySelectorAll("video"), (video, index) => {
    const rect = video.getBoundingClientRect();
    const visible = rect.width >= 96 && rect.height >= 54 && getComputedStyle(video).visibility === "visible";
    if (!visible || video.readyState < 1 || !Number.isFinite(video.duration)) return null;
    return {
      index, duration: video.duration, seconds: video.currentTime,
      started: video.played.length > 0, paused: video.paused, area: rect.width * rect.height,
    };
  }).filter(Boolean);
}

function seekVideo({ index, duration, startAt }) {
  const video = document.querySelectorAll("video")[index];
  if (!video || Math.abs(video.duration - duration) > 0.25 || video.currentTime > 12) return false;
  for (let i = 0; i < video.seekable.length; i++) {
    if (video.seekable.start(i) <= startAt && startAt < video.seekable.end(i)) {
      video.currentTime = startAt;
      return true;
    }
  }
  return false;
}

function withTimeout(promise, seconds = 0.5) {
  return new Promise((resolve) => {
    const timeout = setTimeout(() => resolve(null), seconds * 1000);
    promise.then(
      (value) => { clearTimeout(timeout); resolve(value); },
      () => { clearTimeout(timeout); resolve(null); },
    );
  });
}

function trackPlayback(contents, { startAt, tracking, save, onNearEnd }) {
  let latest = 0;
  let savingSuspended = false;
  let saved = 0;
  let lastWrite = Date.now();
  let selected = null;
  let paused = false;
  let resumeReady = !positive(startAt);
  let sampleInFlight = null;
  let timer;

  function record() {
    if (!savingSuspended && tracking && latest > 0 && latest !== saved) {
      try {
        save(tracking, latest);
        saved = latest;
        lastWrite = Date.now();
      } catch (error) {
        console.warn("KitsuStream: impossibile salvare il minutaggio", error);
      }
    }
  }

  async function sample() {
    if (contents.isDestroyed()) return;
    const frames = contents.mainFrame.framesInSubtree;
    const reports = await Promise.all(frames.map(async (frame) => {
      try {
        const videos = await withTimeout(frame.executeJavaScript("(" + probeVideos + ")()"));
        return Array.isArray(videos) ? videos.map((video) => ({ ...video, frame })) : [];
      } catch {
        return [];
      }
    }));
    const minDuration = tracking?.target.kind === "movie" ? 300 : 90;
    const candidates = reports.flat().filter((video) => Number.isFinite(video.duration) &&
      video.duration >= minDuration && Number.isFinite(video.seconds) && video.seconds >= 0);
    // Keep using the selected video while its frame and duration are stable.
    const current = candidates.find((video) => selected && video.frame === selected.frame &&
      video.index === selected.index && Math.abs(video.duration - selected.duration) < 0.25)
      ?? candidates.sort((a, b) => Number(b.started) - Number(a.started) || b.duration - a.duration || b.area - a.area)[0];
    if (!current) return;
    selected = current;

    if (!resumeReady) {
      if (current.seconds >= startAt - 2 && current.duration > startAt) {
        resumeReady = true;
      } else if (current.seconds <= 12 && current.duration > startAt + 1) {
        const seek = { index: current.index, duration: current.duration, startAt };
        try {
          await withTimeout(current.frame.executeJavaScript("(" + seekVideo + ")(" + JSON.stringify(seek) + ")"));
        } catch {
          // A provider can replace the video or iframe during playback.
        }
      }
    }
    if (!resumeReady || !current.started) return;

    latest = Math.floor(current.seconds);
    onNearEnd?.(current.seconds >= current.duration * 0.95);
    if ((current.paused && !paused) || Date.now() - lastWrite >= 15000) record();
    paused = current.paused;
  }

  function tick() {
    if (!sampleInFlight) {
      sampleInFlight = sample().catch(() => {}).finally(() => { sampleInFlight = null; });
    }
    return sampleInFlight;
  }

  if (tracking || positive(startAt)) timer = setInterval(tick, 1000);
  return {
    suspendSaving(suspended) { savingSuspended = suspended; },
    async finish() {
      clearInterval(timer);
      if (timer) await tick();
      record();
    },
  };
}

module.exports = { sanitizeTracking, openOutbox, trackPlayback };
