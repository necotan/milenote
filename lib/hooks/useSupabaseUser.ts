import useSWR, { mutate as globalMutate } from "swr"
import { getSupabaseBrowserClient } from "@/utils/supabase"

const AUTH_USER_KEY = "auth-user"

/**
 * 端末に保存されたセッションからログイン中のユーザーを返す（未ログインなら null）。
 * サーバーでの検証はしないため、user_id の指定にだけ使い、アクセス制御は RLS に任せる
 */
export async function getSessionUser() {
  // getUser() は呼ぶたびに認証サーバーと通信し、その分データの取得が遅れる
  const { data: { session } } = await getSupabaseBrowserClient().auth.getSession()
  return session?.user ?? null
}

/** ログイン中ユーザーのuser_idをアプリ全体でキャッシュする */
export function useSupabaseUser() {
  const { data, isLoading, error } = useSWR(AUTH_USER_KEY, getSessionUser)

  return { user: data ?? null, isLoading, error }
}

/** クライアント遷移でログイン画面へ移る場合、キャッシュ済みのユーザーが残らないよう破棄する */
export async function signOutAndClearUser(): Promise<void> {
  await getSupabaseBrowserClient().auth.signOut()
  await globalMutate(AUTH_USER_KEY, null, { revalidate: false })
}
