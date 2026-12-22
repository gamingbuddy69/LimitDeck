'use strict'

// LimitDeck uses one clear window as large as the free part of the screen, and the page draws the visible card
// in it. Only the card moves. Windows never has to move or size a window while something is in motion.

// Windows treats a window over the complete screen as a full-screen game. One free line prevents that.
function pane({ bounds, workArea }) {
  const all = workArea.width >= bounds.width && workArea.height >= bounds.height
  return { ...workArea, height: workArea.height - (all ? 1 : 0) }
}

const clamp = (n, low, high) => Math.max(low, Math.min(n, high))

// The part of the window that exists for Windows. Clicks outside it reach the program below.
// The corners are cut on purpose: Chrome, Discord and similar programs stop to draw when one plain rectangle
// covers them, even a clear one. A shape of two rectangles does not count as a cover.
function cut([x, y, width, height], size) {
  const left = clamp(Math.floor(x), 0, size.width - 8)
  const top = clamp(Math.floor(y), 0, size.height - 8)
  const right = clamp(Math.ceil(x + width), left + 8, size.width)
  const bottom = clamp(Math.ceil(y + height), top + 8, size.height)
  return [
    { x: left + 1, y: top, width: right - left - 2, height: bottom - top },
    { x: left, y: top + 1, width: right - left, height: bottom - top - 2 },
  ]
}

module.exports = { pane, cut }
