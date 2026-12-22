'use strict'

// Works out where the window goes when its size changes. The whole window stays on the screen.
// Going back to the small view returns the cat to its old place, unless the big window was moved.
const isNear = (a, b) => Math.abs(a.x - b.x) <= 2 && Math.abs(a.y - b.y) <= 2
const clamp = (n, low, high) => Math.max(low, Math.min(n, high))

function place({ old, area, frame, compact, height, home }) {
  const width = Math.min(area.width, (compact ? 500 : 770) + frame.width)
  const tall = Math.min(area.height, Math.max(160, Math.ceil(height)) + frame.height)
  const from = compact && home && isNear(home.big, old) ? home.small : old
  return {
    x: clamp(from.x, area.x, area.x + area.width - width),
    y: clamp(from.y, area.y, area.y + area.height - tall),
    width,
    height: tall,
  }
}

module.exports = { place, isNear }
