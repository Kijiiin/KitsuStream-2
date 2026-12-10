const fs = require("node:fs");

function sameArea(left, right) {
  return left && left.x === right.x && left.y === right.y &&
    left.width === right.width && left.height === right.height;
}

function titleIsVisible(bounds, area) {
  const horizontal = Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x);
  const vertical = Math.min(bounds.y + 32, area.y + area.height) - Math.max(bounds.y, area.y);
  return horizontal >= Math.min(96, bounds.width, area.width) && vertical >= 20;
}

function readWindowState(file, screen) {
  try {
    const { bounds, maximized, displayId, workArea } = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!bounds || ![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isSafeInteger) ||
        bounds.width <= 0 || bounds.height <= 0) return null;

    const display = screen.getAllDisplays().find((candidate) => candidate.id === displayId)
      ?? screen.getDisplayMatching(bounds);
    const area = display.workArea;
    if (sameArea(workArea, area) && titleIsVisible(bounds, area)) {
      return { bounds, maximized: maximized === true };
    }

    const width = Math.min(bounds.width, area.width);
    const height = Math.min(bounds.height, area.height);
    return {
      bounds: {
        x: Math.max(area.x, Math.min(bounds.x, area.x + area.width - width)),
        y: Math.max(area.y, Math.min(bounds.y, area.y + area.height - height)),
        width,
        height,
      },
      maximized: maximized === true,
    };
  } catch {
    return null;
  }
}

function saveWindowState(file, window, screen, maximized) {
  try {
    const bounds = window.getNormalBounds();
    const activeBounds = maximized && !window.isMinimized() ? window.getBounds() : bounds;
    const { id: displayId, workArea } = screen.getDisplayMatching(activeBounds);
    const temporaryFile = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporaryFile, JSON.stringify({ bounds, maximized, displayId, workArea }));
    fs.renameSync(temporaryFile, file);
  } catch (error) {
    console.warn("KitsuStream: impossibile salvare la posizione della finestra", error);
  }
}

module.exports = { readWindowState, saveWindowState };
