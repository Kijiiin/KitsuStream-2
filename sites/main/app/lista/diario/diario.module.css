.diary {
  --amber: #ffbd8b;
  --ink: #fff1e0;
  --quiet: #d8bab0;
  --edge: #694a43;
  border: 1px solid #6f4a3e;
  border-radius: 22px;
  overflow: hidden;
  color: var(--ink);
  background: #21171b;
}

.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 14px;
  padding: 11px clamp(13px, 3vw, 26px);
  background: #2a1c20;
  border-bottom: 1px solid var(--edge);
}

.back { color: var(--amber); font-weight: 600; font-size: 14px; }
.picker { display: flex; align-items: center; gap: 8px; color: var(--quiet); font-size: 13px; }
.picker select {
  min-height: 38px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid var(--edge);
  background: #1b1218;
  color: var(--ink);
  font: inherit;
}

.cover {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-end;
  gap: 14px 28px;
  min-height: 200px;
  padding: clamp(20px, 5vw, 44px) clamp(16px, 5vw, 56px);
  background:
    repeating-linear-gradient(130deg, #ffe4bb08 0 1px, transparent 1px 5px),
    radial-gradient(ellipse at 82% 7%, #ab5c41 0, #67372f 20%, #3d242b 48%, #23191e 75%);
  border-bottom: 1px solid #815541;
}

.cover h1 {
  font: 400 clamp(58px, 10vw, 112px) / .81 var(--diary-serif), Georgia, serif;
  letter-spacing: -.065em;
}

.cover h1 span, .summary strong { color: var(--amber); }

.summary {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 7px 12px 5px 0;
  border-top: 1px solid #e8ab845c;
}

.summary strong {
  font: 400 clamp(46px, 8vw, 77px) / 1 var(--diary-serif), Georgia, serif;
  letter-spacing: -.06em;
  font-variant-numeric: tabular-nums;
}

.summary b { font-size: 15px; }
.summary div div { color: #ffe0cc; font-size: 13px; margin-top: 3px; }

.reels { padding: 6px clamp(12px, 4vw, 42px) 15px; }
.reel { padding: 17px 0; border-bottom: 1px solid #5d403eb3; }
.reel:last-child { border-bottom: 0; }

.month, .monthActions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
.month { justify-content: space-between; margin-bottom: 8px; }
.month h2 { font: 400 clamp(29px, 5vw, 41px) / 1 var(--diary-serif), Georgia, serif; }
.monthActions { color: var(--quiet); font-size: 13px; }
.more {
  min-height: 36px;
  border: 1px solid var(--edge);
  border-radius: 8px;
  padding: 0 12px;
  background: #382528;
  color: var(--ink);
  font-size: 13px;
}
.more:hover { border-color: var(--amber); }

.filmStack { display: grid; gap: 6px; }

.film {
  position: relative;
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 11px;
  list-style: none;
  padding: 17px 12px;
  margin: 0;
  border: 1px solid #654641;
  border-radius: 7px;
  background: #150e13;
  box-shadow: inset 0 1px 8px #0008;
}

.film::before, .film::after {
  content: "";
  position: absolute;
  inset-inline: 8px;
  height: 5px;
  pointer-events: none;
  opacity: .73;
  background: radial-gradient(ellipse at center, #ac8268 0 46%, transparent 53%) left center / 15px 5px repeat-x;
}

.film::before { top: 4px; }
.film::after { bottom: 4px; }
.frame { max-width: 142px; min-width: 0; }
.frameLink { display: grid; align-content: start; gap: 3px; min-width: 0; }

.poster {
  display: block;
  position: relative;
  aspect-ratio: 2 / 3;
  overflow: hidden;
  border: 1px solid #efe0c548;
  border-radius: 3px;
  background: #302129;
}

a.frameLink:hover .poster, a.frameLink:focus-visible .poster { border-color: var(--amber); }
.frameTitle { color: var(--ink); font-size: 13px; font-weight: 600; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.frameDate { font-size: 12px; color: var(--quiet); }
.empty { padding: 17px 0; color: var(--quiet); margin: 0; }

@media (max-width: 560px) {
  .film { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; padding-inline: 8px; }
  .cover { min-height: 0; align-items: flex-start; }
}

@media (pointer: coarse) {
  .more, .picker select { min-height: 44px; }
}
