import useSWR from "swr"
import { getSupabaseBrowserClient } from "@/utils/supabase"
import { fetchAllRows } from "@/lib/fetchAllRows"
import type { Car } from "@/lib/types"

/**
 * ユーザーの車両を全ステータス取得する（画面間で SWR のキャッシュを共有するため、ここでは絞り込まない）
 * 用途に応じたstatusの絞り込みは、呼び出し側で lib/carStatus.ts の関数を使って行うこと
 */
export function useCars(userId: string | null | undefined) {
  const { data, isLoading, error, mutate } = useSWR(
    userId ? ["cars", userId] : null,
    async ([, uid]: [string, string]) => {
      const supabase = getSupabaseBrowserClient()
      const { data, error } = await fetchAllRows(() =>
        supabase.from("cars").select("*").eq("user_id", uid).order("created_at").order("id")
      )
      if (error) throw error
      return (data ?? []) as Car[]
    }
  )

  return { cars: data ?? [], isLoading, error, mutate }
}
