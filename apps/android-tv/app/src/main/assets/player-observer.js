(() => {
  const frame = globalThis.crypto?.randomUUID?.() || String(Math.random());
  let selected = null;
  let previousPause = true;

  function report() {
    const videos = Array.from(document.querySelectorAll("video"));
    const eligible = videos.filter(video => {
      const box = video.getBoundingClientRect();
      return video.readyState >= 1 && Number.isFinite(video.duration) &&
        box.width >= 96 && box.height >= 54 && getComputedStyle(video).visibility === "visible";
    });
    const video = eligible.find(video => video === selected) ||
      eligible.sort((a, b) => Number(a.paused) - Number(b.paused) || b.duration - a.duration)[0];
    if (!video) { selected = null; return; }
    selected = video;
    KitsuMedia.postMessage(JSON.stringify({
      frame, seconds: video.currentTime, duration: video.duration,
      started: video.played.length > 0, paused: video.paused, justPaused: video.paused && !previousPause,
    }));
    previousPause = video.paused;
  }

  KitsuMedia.onmessage = ({ data }) => {
    if (!selected) return;
    let message;
    try { message = JSON.parse(data); } catch { return; }
    const command = message.command;
    if (command === "pause" || (command === "toggle" && !selected.paused)) {
      selected.pause();
      return;
    }
    if (command === "play" || (command === "toggle" && selected.paused)) {
      selected.play().catch(() => {});
      return;
    }
    const step = command === "back" ? -10 : command === "forward" ? 10 : 0;
    const seek = step ? Math.max(0, Math.min(selected.duration - 0.1, selected.currentTime + step)) : Number(message.seek);
    if (!Number.isFinite(seek) || seek < 0 || (!step && (seek === 0 || selected.currentTime > 12))) return;
    for (let index = 0; index < selected.seekable.length; index++) {
      if (selected.seekable.start(index) <= seek && seek < selected.seekable.end(index)) {
        selected.currentTime = seek;
        break;
      }
    }
  };

  setInterval(report, 1000);
  document.addEventListener("pause", report, true);
  document.addEventListener("ended", report, true);
})();
