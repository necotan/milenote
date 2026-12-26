import useSWR from "swr"
import { getSupabaseBrowserClient } from "@/utils/supabase"
import { fetchAllRows } from "@/lib/fetchAllRows"
import type { CarRecord } from "@/lib/types"

/** ユーザーの維持費記録を全件取得する（car側のstatus絞り込みは、呼び出し側で lib/carStatus.ts の filterByStatsCars を使って行う） */
export function useRecords(userId: string | null | undefined) {
  const { data, isLoading, error, mutate } = useSWR(
    userId ? ["records", userId] : null,
    async ([, uid]: [string, string]) => {
      const supabase = getSupabaseBrowserClient()
      const { data, error } = await fetchAllRows(() =>
        supabase.from("records").select("*").eq("user_id", uid).order("created_at").order("id")
      )
      if (error) throw error
      return (data ?? []) as CarRecord[]
    }
  )

  return { records: data ?? [], isLoading, error, mutate }
}
