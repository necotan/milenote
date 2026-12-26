import type { Car, CarStatus } from "@/lib/types"

/** 一覧、集計、統計、CSV出力に含める車のステータス。DBのクエリで絞り込むときに使い、取得済みの配列には filterStatsCars か filterByStatsCars を使う */
export const STATS_CAR_STATUSES: readonly CarStatus[] = ["active", "archived"]

/** 一覧や集計に含める車(所有中と、統計に含める元愛車)だけを返す */
export function filterStatsCars<T extends Pick<Car, "status">>(cars: Iterable<T>): T[] {
  return Array.from(cars).filter(c => STATS_CAR_STATUSES.includes(c.status))
}

/** 新しい入力の対象にできる車(所有中)だけを返す */
export function filterInputCars<T extends Pick<Car, "status">>(cars: T[]): T[] {
  return cars.filter(c => c.status === "active")
}

/**
 * 記録や定期費用などから、一覧や集計に含める車のものだけを返す。
 * cars には絞り込み前の全車両を渡せる。cars にない車の行は除外する。
 */
export function filterByStatsCars<T extends { car_id: string }>(
  rows: T[],
  cars: Iterable<Pick<Car, "id" | "status">>,
): T[] {
  const ids = new Set(filterStatsCars(cars).map(c => c.id))
  return rows.filter(r => ids.has(r.car_id))
}
