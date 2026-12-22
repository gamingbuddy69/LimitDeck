// The Windows app shows LimitDeck in one clear window as large as the free part of the screen (windows/glass.cjs).
// The body of the page is the card that you see, and only this card moves or changes its size. No window has to
// follow the page, so each frame is complete.

// Areas are [left, top, width, height].
export const union = (a, b) => {
  const x = Math.min(a[0], b[0])
  const y = Math.min(a[1], b[1])
  return [x, y, Math.max(a[0] + a[2], b[0] + b[2]) - x, Math.max(a[1] + a[3], b[1] + b[3]) - y]
}
export const inside = (a, b) => a[0] >= b[0] && a[1] >= b[1] && a[0] + a[2] <= b[0] + b[2] && a[1] + a[3] <= b[1] + b[3]
// The whole card stays on the screen. Its own spot does not change, so a small card returns to its place.
export const land = (spot, size, room) => ({
  x: Math.max(0, Math.min(spot.x, Math.floor(room.width - size.width))),
  y: Math.max(0, Math.min(spot.y, Math.floor(room.height - size.height))),
})

// A soft start and a soft end. style.css uses the same values for the plans that unfold.
const motion = { duration: 300, easing: 'cubic-bezier(.3,.3,.2,1)' }
const titleBar = `<span>LimitDeck</span>
  <button data-window="minimize" aria-label="Minimize"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M0 5h10v1H0z"/></svg></button>
  <button data-window="hide" aria-label="Close" title="Close. LimitDeck stays in the system tray."><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M0 0h1v1h1v1h1v1h1v1h2V3h1V2h1V1h1V0h1v1H9v1H8v1H7v1H6v2h1v1h1v1h1v1h1v1H9V9H8V8H7V7H6V6H4v1H3v1H2v1H1v1H0V9h1V8h1V7h1V6h1V4H3V3H2V2H1V1H0z"/></svg></button>`

export function openGlass({ panel, modal, post, fold }) {
  const root = document.documentElement
  const card = document.body
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const room = () => ({ width: innerWidth, height: innerHeight })
  root.classList.add('glass')
  const bar = document.createElement('div')
  bar.className = 'titleBar'
  bar.innerHTML = titleBar
  card.prepend(bar)

  // The style rules for narrow windows must use the width of the card, not the width of the clear window.
  const rules = []
  for (const { media } of document.styleSheets[0].cssRules) {
    const [, side, width] = media?.mediaText.match(/^\((min|max)-width: (\d+)px\)$/) ?? []
    if (side) rules.push([media, (n) => (side === 'max' ? n <= width : n >= width)])
  }
  const fit = () => {
    const width = panel.matches('.full') ? 770 : 500
    for (const [media, match] of rules) media.mediaText = match(width) ? 'all' : 'not all'
  }

  let spot = JSON.parse(sessionStorage.getItem('spot')) ?? {
    x: Math.round(innerWidth / 2 - 250),
    y: Math.round(innerHeight / 2 - 160),
  }
  let at
  function place() {
    const size = card.getBoundingClientRect()
    at = land(spot, size, room())
    card.style.translate = `${at.x}px ${at.y}px`
    return [at.x, at.y, size.width, size.height]
  }

  // Windows draws only in the covered area, and clicks outside it reach the program below. So the area gets
  // larger before the card grows, and smaller after the card is at rest.
  let covered, sent, calm
  let busy = 0
  function cover(area) {
    covered = area
    const message = { area, compact: !panel.matches('.full') && !modal.open }
    if (sent === (sent = JSON.stringify(message))) return
    post(message)
  }
  // The card can grow down and up in its own column.
  function open() {
    const now = place()
    cover(union(covered ?? now, [now[0], 0, now[2], innerHeight]))
    rest()
  }
  function rest() {
    clearTimeout(calm)
    if (!busy) calm = setTimeout(() => cover(place()), 150)
  }
  // The height that was last on the screen. New content starts its change from there.
  const seen = { card: 0, box: 0 }
  const box = () => panel.querySelector('.petBox, #page') ?? panel
  function follow() {
    const now = place()
    if (!covered) cover(now)
    else if (!inside(now, covered)) open()
    seen.card = now[3]
    seen.box = box().getBoundingClientRect().height
    // The list of other plans must know its room before it unfolds. Then it slows down in time.
    const others = panel.querySelector('#others')
    if (others && !modal.open) {
      const free = innerHeight - now[3] + others.getBoundingClientRect().height
      card.style.setProperty('--room', Math.max(120, Math.floor(free)) + 'px')
    }
    rest()
  }
  new ResizeObserver(follow).observe(card)
  addEventListener('resize', follow)

  function glide(el, from) {
    for (const running of el.getAnimations()) if (running.id === 'glide') running.cancel()
    const to = el.getBoundingClientRect().height
    if (busy || reduced.matches || !from || Math.abs(to - from) < 2) return
    // Clip only the lower edge. The cat and the labels can stand out at the other edges.
    const frame = (height) => ({ height: height + 'px', clipPath: 'inset(-3em -3em 0)', '--scroll': 'hidden' })
    el.animate([frame(from), frame(to)], { ...motion, id: 'glide' })
    if (to > from) open()
  }
  new MutationObserver((changes) => {
    if (changes.some(({ type, target }) => type === 'childList' && (target === panel || target.id === 'page')))
      glide(box(), seen.box)
    else if (panel.matches('.compact.awake') && changes.some(({ type }) => type === 'attributes')) open()
  }).observe(panel, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
  new MutationObserver(() => {
    glide(card, seen.card)
    follow()
  }).observe(modal, { attributes: true, attributeFilter: ['open'], childList: true, subtree: true })
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.open) modal.close()
  })

  // The two views are different pages. The browser blends them while the card takes its new size.
  async function morph(change) {
    const from = place()
    const turn = () => {
      for (const running of card.getAnimations()) running.cancel()
      change()
      fit()
      cover(union(from, place()))
    }
    if (reduced.matches || document.hidden) {
      turn()
      return follow()
    }
    busy++
    root.classList.add('morphing')
    const view = document.startViewTransition(turn)
    view.ready.catch(() => {})
    try {
      await view.finished
    } finally {
      if (!--busy) root.classList.remove('morphing')
      follow()
    }
  }

  bar.addEventListener('click', (e) => {
    const button = e.target.closest('button')
    if (button) post({ window: button.dataset.window })
  })
  // Drag the card by its title bar or by the free space around the cat.
  let grab = null
  card.addEventListener('pointerdown', ({ target, button, pointerId, clientX, clientY }) => {
    const free = target.closest('.titleBar')
      ? !target.closest('button')
      : !modal.open && target.matches('body, .catStage')
    if (button || !free) return
    bar.setPointerCapture(pointerId)
    grab = { x: clientX - at.x, y: clientY - at.y, moved: false }
  })
  bar.addEventListener('pointermove', ({ clientX: x, clientY: y }) => {
    if (!grab) return
    const to = { x: x - grab.x, y: y - grab.y }
    if (!grab.moved) {
      if (Math.hypot(to.x - at.x, to.y - at.y) < 3) return
      grab.moved = true
      busy++
      cover([0, 0, innerWidth, innerHeight])
      // A folded card can also go to the lower edge of the screen.
      fold()
    }
    // Past the edge there can be another screen. The clear window then moves there.
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) post({ window: 'carry' })
    spot = to
    place()
  })
  const drop = () => {
    if (grab?.moved) {
      busy--
      sessionStorage.setItem('spot', JSON.stringify(spot))
      follow()
    }
    grab = null
  }
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) bar.addEventListener(end, drop)
  addEventListener('blur', drop)

  fit()
  return { morph }
}
