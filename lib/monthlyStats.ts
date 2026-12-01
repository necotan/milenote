/** `now` の月を末尾とする直近 `count` か月の "YYYY-MM" を古い順に返す。記録のない月も枠として表示するために使う */
export function getRecentMonthKeys(now: Date, count: number): string[] {
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (count - 1 - i), 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
  })
}
