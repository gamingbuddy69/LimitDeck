// The text of the phone page for one plan. Without the page, so that Node can test it.
export function date(time, now = Date.now()) {
  const day = Math.abs(time - now) < 6 * 86400000 ? { weekday: 'short' } : { month: 'short', day: 'numeric' }
  return new Date(time).toLocaleString([], { ...day, hour: 'numeric', minute: '2-digit' })
}
// One line for each limit. All names get the same length, so the bars start at the same place.
export function lines(plan, now = Date.now()) {
  const names = plan.labels ?? ['5h', '7d', 'Mo']
  const list = plan.windows.map((w, i) => w && { ...w, name: names[i] ?? '' }).filter(Boolean)
  if (plan.budget) list.push({ ...plan.budget, name: 'Budget' })
  const length = Math.max(...list.map((w) => w.name.length))
  const rows = list.map(({ name, left, reset }) => {
    const expired = reset && reset <= now
    const full = Math.round(left * 0.12)
    const text = expired
      ? 'Refresh due'
      : '[' + '█'.repeat(full) + '░'.repeat(12 - full) + '] ' + left + '% left'
    return { text: name.padEnd(length) + ' ' + text, reset: expired ? null : reset }
  })
  if (plan.balance)
    rows.push({
      text: 'Balance ' + plan.balance.amount.toFixed(2) + ' ' + plan.balance.currency,
      reset: null,
    })
  return rows.length ? rows : [{ text: 'Quota unavailable', reset: null }]
}
