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
      ended: video.ended, started: video.played.length > 0, paused: video.paused, area: rect.width * rect.height,
      volume: video.volume, muted: video.muted, playbackRate: video.playbackRate,
      cinema: video.hasAttribute("data-kitsu-cinema"),
    };
  }).filter(Boolean);
}

// Runs in the selected video frame, which can be a cross-origin embed.
async function controlVideo({ index, duration, command, value, anime }) {
  const video = document.querySelectorAll("video")[index];
  if (!video || !Number.isFinite(video.duration) || Math.abs(video.duration - duration) > 0.25) return null;
  if (command === "cinema") {
    if (value && !document.getElementById("kitsu-video-style")) {
      const style = document.createElement("style");
      style.id = "kitsu-video-style";
      // Hide transport controls only. Captions and buffering indicators stay in the video frame.
      style.textContent = [
        "video[data-kitsu-cinema]::-webkit-media-controls",
        ".jwplayer:has(video[data-kitsu-cinema]) :is(.jw-controlbar,.jw-display,.jw-settings-menu,.jw-title,.jw-logo)",
        ".video-js:has(video[data-kitsu-cinema]) :is(.vjs-control-bar,.vjs-big-play-button)",
        ".plyr:has(video[data-kitsu-cinema]) :is(.plyr__controls,.plyr__control--overlaid)",
      ].join(",") + "{display:none!important}";
      if (anime) {
        // The embed can keep its previous pixel height while the window resizes.
        // Keep the entire player (including its captions) inside the new viewport.
        style.textContent += `
          html:has(video[data-kitsu-cinema]), body:has(video[data-kitsu-cinema]) {
            overflow: hidden !important;
          }
          .jwplayer:has(video[data-kitsu-cinema]) {
            position: fixed !important;
            inset: 0 !important;
            margin: 0 !important;
            width: 100% !important;
            height: 100% !important;
          }
          video[data-kitsu-cinema] {
            object-fit: contain !important;
            object-position: center !important;
          }
        `;
      }
      document.head.append(style);
    }
    video.toggleAttribute("data-kitsu-cinema", value);
    return true;
  }

  const root = video.closest(".jwplayer");
  const jw = root && typeof window.jwplayer === "function" && window.jwplayer(root.id);
  if (command === "toggle") {
    if (video.paused) {
      if (jw?.play) jw.play(true);
      else await video.play();
    } else if (jw?.pause) jw.pause(true);
    else video.pause();
  } else if (command === "seek" || command === "skip") {
    const time = Math.max(0, Math.min(duration, command === "skip" ? video.currentTime + value : value));
    if (jw?.seek) jw.seek(time);
    else video.currentTime = time;
  } else if (command === "mute") {
    if (jw?.setMute) jw.setMute(!video.muted);
    else video.muted = !video.muted;
  } else if (command === "volume") {
    const level = Math.min(1, Math.max(0, value));
    if (jw?.setVolume && jw?.setMute) {
      jw.setVolume(Math.round(level * 100));
      jw.setMute(level === 0);
    } else {
      video.volume = level;
      video.muted = level === 0;
    }
  } else {
    if (location.protocol === "file:" && window.offlineHls) {
      const h=window.offlineHls;
      if(command==="tracks")return {
        audio:h.audioTracks.map(t=>t.name),audioIndex:h.audioTrack,
        subtitles:h.subtitleTracks.length?["Disattivati",...h.subtitleTracks.map(t=>t.name)]:[],
        subtitleIndex:h.subtitleTrack+1
      };
      if(command==="audio")h.audioTrack=value;
      if(command==="subtitles")h.subtitleTrack=value-1;
      return true;
    }
    const vjs = video.closest(".video-js");
    const player = vjs && window.videojs?.getPlayer?.(vjs.id);
    const jwAudio = jw?.getAudioTracks && jw?.setCurrentAudioTrack;
    const jwSubs = jw?.getCaptionsList && jw?.setCurrentCaptions;
    const audio = Array.from(jwAudio ? jw.getAudioTracks() || [] : player?.audioTracks?.() || video.audioTracks || []);
    const subs = jwSubs ? Array.from(jw.getCaptionsList() || []) :
      Array.from(player?.textTracks?.() || video.textTracks || []).filter(t => ["subtitles", "captions"].includes(t.kind));
    if (command === "tracks") {
      const names = tracks => tracks.slice(0, 80).map((track, i) =>
        String(track.label || track.name || track.language || "Traccia " + (i + 1)).slice(0, 100));
      const subtitles = names(subs);
      if (!jwSubs && subtitles.length) subtitles.unshift("Disattivati");
      return {
        audio: location.protocol==="file:" && window.localAudioNames?.length===audio.length ? window.localAudioNames : names(audio), subtitles,
        audioIndex: jwAudio ? jw.getCurrentAudioTrack() : audio.findIndex(t => t.enabled),
        subtitleIndex: jwSubs ? jw.getCurrentCaptions() : subs.findIndex(t => t.mode === "showing") + 1,
      };
    }
    if (command === "audio" && audio[value]) {
      if (jwAudio) jw.setCurrentAudioTrack(value);
      else audio.forEach((track, i) => { track.enabled = i === value; });
    } else if (command === "subtitles" && jwSubs && subs[value]) {
      jw.setCurrentCaptions(value);
    } else if (command === "subtitles" && !jwSubs && value >= 0 && value <= subs.length) {
      subs.forEach((track, i) => { track.mode = i + 1 === value ? "showing" : "disabled"; });
    } else return null;
  }
  return true;
}

async function sendVideoCommand(target, command, value) {
  if (!target) return null;
  const { frame, index, duration } = target;
  const args = JSON.stringify({ index, duration, command, value, anime: target.anime });
  try {
    return await withTimeout(frame.executeJavaScript("(" + controlVideo + ")(" + args + ")", true), 2);
  } catch {
    return null;
  }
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

function trackPlayback(contents, { startAt, tracking, save, onNearEnd, onVideo, onEnded }) {
  let latest = 0;
  let wasEnded = false;
  let savingSuspended = false;
  let saved = 0;
  let lastWrite = Date.now();
  let selected = null;
  let paused = false;
  let resumeReady = !tracking?.anime && !positive(startAt);
  let animeSeekAttempts = 0;
  let sampleInFlight = null;
  let timer;
  let cinemaEnabled = false;
  let missing = 0;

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
        return Array.isArray(videos) ? videos.map((video) => ({ ...video, frame, anime: tracking?.anime === true })) : [];
      } catch {
        return [];
      }
    }));
    const minDuration = contents.getURL?.().startsWith("file:") ? 1 : tracking?.anime ? 20 : tracking?.target.kind === "movie" ? 300 : 90;
    const candidates = reports.flat().filter((video) => Number.isFinite(video.duration) &&
      video.duration >= minDuration && Number.isFinite(video.seconds) && video.seconds >= 0);
    // Keep using the selected video while its frame and duration are stable.
    const current = candidates.find((video) => selected && video.frame === selected.frame &&
      video.index === selected.index && Math.abs(video.duration - selected.duration) < 0.25)
      ?? candidates.sort((a, b) => Number(b.started) - Number(a.started) || b.duration - a.duration || b.area - a.area)[0];
    if (!current) {
      if (selected && ++missing >= 2) {
        if (cinemaEnabled) void sendVideoCommand(selected, "cinema", false);
        selected = null;
        onVideo?.(null);
      }
      return;
    }
    missing = 0;
    if (cinemaEnabled && selected && (selected.frame !== current.frame || selected.index !== current.index)) {
      void sendVideoCommand(selected, "cinema", false);
    }
    selected = current;
    if (onVideo) {
      if (current.cinema !== cinemaEnabled) void sendVideoCommand(current, "cinema", cinemaEnabled);
      const { duration, seconds, paused, volume, muted, playbackRate } = current;
      onVideo({ duration, seconds, paused, volume, muted, playbackRate,
        playing: current.started && !paused && !current.ended });
    }

    // The embed can reopen at its own previous timestamp, even for a different
    // profile. The saved position in KitsuStream takes priority in both directions.
    if (!resumeReady && tracking?.anime) {
      const desired = positive(startAt) && startAt < current.duration ? startAt : 0;
      if (Math.abs(current.seconds - desired) <= 3 || animeSeekAttempts >= 4) {
        resumeReady = true;
      } else {
        animeSeekAttempts++;
        await sendVideoCommand(current, "seek", desired);
        return;
      }
    }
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
    const ended = current.ended === true && current.seconds >= current.duration - 0.5;
    if (ended && !wasEnded) onEnded?.();
    wasEnded = ended;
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

  if (tracking || positive(startAt) || onVideo) timer = setInterval(tick, 1000);
  // Sample on actual media start as well as polling. The probe still filters
  // out audio-only frames, hidden clips and short previews.
  if (onVideo) contents.on("media-started-playing", tick);
  return {
    setCinema(enabled) {
      if (cinemaEnabled === enabled) return;
      cinemaEnabled = enabled;
      if (selected) void sendVideoCommand(selected, "cinema", enabled);
    },
    async command(command, value) {
      const target = selected;
      if (target && tracking?.anime && (command === "seek" || command === "skip")) resumeReady = true;
      const result = await sendVideoCommand(target, command, value);
      if (target !== selected && target?.frame !== selected?.frame) return null;
      if (command !== "tracks" && timer) void tick();
      return result;
    },
    suspendSaving(suspended) { savingSuspended = suspended; },
    async finish() {
      clearInterval(timer);
      if (onVideo) contents.removeListener("media-started-playing", tick);
      if (timer) await tick();
      record();
    },
  };
}

module.exports = { sanitizeTracking, openOutbox, trackPlayback };
