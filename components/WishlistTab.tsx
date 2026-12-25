"use client"

import { useEffect, useMemo, useState } from "react"
import { createClient } from "@/utils/supabase"
import { useWishlists } from "@/lib/hooks/useWishlists"
import { useChipTapHandlers } from "@/lib/hooks/useChipTapHandlers"
import { scrollToPageTop } from "@/utils/pageScroll"
import { getSafeExternalUrl } from "@/utils/safeUrl"
import type { Car, Wishlist } from "@/lib/types"
import { WISHLIST_GENRES, type WishlistGenreSlug } from "@/lib/wishlistGenres"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NumberInput } from "@/components/ui/NumberInput"
import { Label } from "@/components/ui/label"
import { Card, CardContent } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { TabsContent } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { FilterButton } from "@/components/ui/FilterButton"
import { FilterChipGroup } from "@/components/ui/FilterChips"
import { ConfirmDialog } from "@/components/ui/ConfirmDialog"
import { IconButton } from "@/components/ui/IconButton"
import { ModalCard } from "@/components/ui/ModalCard"
import { ExpandableNote } from "@/components/ui/ExpandableNote"
import { X, ListTodo, ExternalLink, Pencil, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { useTranslation } from "@/lib/i18n"

// DB の CHECK 制約（wishlists_status_check）と一致させており、増やすときは migration も追加する
const WISH_STATUS_KEYS = ["considering", "purchased", "installed", "given_up"] as const
type WishStatus = typeof WISH_STATUS_KEYS[number]

const getStatusStyle = (status: string) => {
  switch (status) {
    case 'considering': return "bg-slate-100 dark:bg-muted text-slate-600 dark:text-muted-foreground"
    case 'purchased': return "bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-300"
    case 'installed': return "bg-green-50 dark:bg-green-950/40 text-green-600 dark:text-green-300"
    case 'given_up': return "bg-slate-50 dark:bg-muted text-slate-500 dark:text-muted-foreground opacity-60"
    default: return "bg-slate-100 dark:bg-muted"
  }
}

/**
 * value="wishlist" の TabsContent ごと描画するため、Tabs の直下に置くこと
 * TabsContent は非表示の間アンマウントされるので、外側で包むと入力途中のフォームがタブ切り替えで消える
 */
export function WishlistTab({ userId, cars, loading }: {
  userId: string | null
  cars: Car[]
  loading: boolean
}) {
  const [isAddingWish, setIsAddingWish] = useState(false)
  const [editWishId, setEditWishId] = useState<string | null>(null)
  const [savingWish, setSavingWish] = useState(false)
  const [deleteWishId, setDeleteWishId] = useState<string | null>(null)
  const [deletingWish, setDeletingWish] = useState(false)

  const supabase = createClient()
  const { t } = useTranslation()
  const { wishlists: rawWishlists, mutate: mutateWishlists } = useWishlists(userId)

  const wishlists = useMemo(
    () => [...rawWishlists].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [rawWishlists]
  )

  const carsById = useMemo(() => new Map(cars.map(c => [c.id, c])), [cars])

  const [wishFilters, setWishFilters] = useState<WishStatus[]>([])
  const [wishGenreFilters, setWishGenreFilters] = useState<WishlistGenreSlug[]>([])
  const [isFilterOpen, setIsFilterOpen] = useState(false)
  // SSR の初期HTMLと一致させるため、保存済みの絞り込みはマウント後に反映する
  useEffect(() => {
    try {
      const savedStatus = localStorage.getItem("garage_wish_status_filters")
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (savedStatus) setWishFilters(JSON.parse(savedStatus))
      const savedGenre = localStorage.getItem("garage_wish_genre_filters")
      if (savedGenre) setWishGenreFilters(JSON.parse(savedGenre))
    } catch {}
  }, [])

  useEffect(() => {
    localStorage.setItem("garage_wish_status_filters", JSON.stringify(wishFilters))
  }, [wishFilters])

  useEffect(() => {
    localStorage.setItem("garage_wish_genre_filters", JSON.stringify(wishGenreFilters))
  }, [wishGenreFilters])

  const [selectedWishCarId, setWishCarId] = useState("")
  // 選択中の車がガレージで削除された場合は未選択に戻す
  const wishCarId = carsById.has(selectedWishCarId) ? selectedWishCarId : (cars.length === 1 ? cars[0].id : "")
  const [wishItemName, setWishItemName] = useState("")
  const [wishGenre, setWishGenre] = useState("")
  const [wishPrice, setWishPrice] = useState("")
  const [wishUrl, setWishUrl] = useState("")
  const [wishMemo, setWishMemo] = useState("")

  const handleAddWish = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!wishCarId) return alert(t("records.select_car_alert"))

    setSavingWish(true)
    try {
      const { error } = await supabase.from("wishlists").insert({
        car_id: wishCarId,
        item_name: wishItemName,
        genre: wishGenre,
        price_estimate: parseInt(wishPrice) || 0,
        url: wishUrl,
        memo: wishMemo,
        status: 'considering'
      })

      if (error) {
        toast.error(t("common.error_occurred") + ": " + error.message)
      } else {
        toast.success(t("garage.wish_added"))
        resetWishForm()
        await mutateWishlists()
      }
    } finally {
      setSavingWish(false)
    }
  }

  const handleStartEditWish = (wish: Wishlist) => {
    setEditWishId(wish.id)
    setIsAddingWish(false)
    scrollToPageTop()
    setWishCarId(wish.car_id)
    setWishItemName(wish.item_name)
    setWishGenre(wish.genre || "")
    setWishPrice(wish.price_estimate ? String(wish.price_estimate) : "")
    setWishUrl(wish.url || "")
    setWishMemo(wish.memo || "")
  }

  const handleUpdateWish = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editWishId) return

    setSavingWish(true)
    try {
      const { error } = await supabase.from("wishlists").update({
        car_id: wishCarId,
        item_name: wishItemName,
        genre: wishGenre,
        price_estimate: parseInt(wishPrice) || 0,
        url: wishUrl,
        memo: wishMemo,
      }).eq("id", editWishId)

      if (error) {
        toast.error(t("common.error_occurred") + ": " + error.message)
      } else {
        toast.success(t("garage.wish_updated"))
        resetWishForm()
        await mutateWishlists()
      }
    } finally {
      setSavingWish(false)
    }
  }

  const handleDeleteWish = async () => {
    if (!deleteWishId) return
    setDeletingWish(true)
    const { error } = await supabase.from("wishlists").delete().eq("id", deleteWishId)
    if (error) {
      toast.error(t("common.delete_failed") + ": " + error.message)
    } else {
      toast.success(t("garage.item_deleted"))
      await mutateWishlists((prev) => prev?.filter(w => w.id !== deleteWishId), { revalidate: false })
    }
    setDeletingWish(false)
    setDeleteWishId(null)
  }

  const resetWishForm = () => {
    setIsAddingWish(false)
    setEditWishId(null)
    scrollToPageTop()
    setWishItemName(""); setWishGenre(""); setWishPrice(""); setWishUrl(""); setWishMemo("");
  }

  const updateWishStatus = async (id: string, newStatus: string) => {
    // 切り替え時にタイムラグが出ないよう、通信を待たず先にキャッシュを更新
    await mutateWishlists((prev) => prev?.map(w => (w.id === id ? { ...w, status: newStatus } : w)), { revalidate: false })

    const { error } = await supabase.from("wishlists").update({ status: newStatus }).eq("id", id)

    if (error) {
      // 失敗時は再検証してロールバック
      await mutateWishlists()
      toast.error(t("common.error_occurred") + ": " + error.message)
      return
    }

    toast.success(t("garage.status_updated"))
  }

  const chipTapHandlers = useChipTapHandlers()

  const filteredWishlists = wishlists.filter((w) =>
    (wishFilters.length === 0 || wishFilters.includes(w.status as WishStatus)) &&
    (wishGenreFilters.length === 0 || wishGenreFilters.includes(w.genre as WishlistGenreSlug))
  )

  const activeFilterCount = wishFilters.length + wishGenreFilters.length

  return (
    <>
      <TabsContent value="wishlist" className="space-y-4">
        <div className="flex items-center justify-end gap-4">
          {!loading && !isAddingWish && !editWishId && wishlists.length > 0 && (
            <FilterButton title={t("garage.wish_filter_title")} activeCount={activeFilterCount} onClick={() => setIsFilterOpen(true)} />
          )}
          {!loading && !isAddingWish && !editWishId && cars.length > 0 && (
            <Button onClick={() => setIsAddingWish(true)} size="sm" className="px-6 font-bold shrink-0">
              {t("common.add")}
            </Button>
          )}
        </div>

        <ModalCard
          open={isFilterOpen}
          onClose={() => setIsFilterOpen(false)}
          title={t("garage.wish_filter_title")}
        >
          <FilterChipGroup
            label={t("garage.status")}
            allLabel={t("garage.wish_filter_all")}
            totalCount={wishlists.length}
            options={WISH_STATUS_KEYS.map((key) => ({
              value: key,
              label: t(`wishlist_statuses.${key}`),
              count: wishlists.filter((w) => w.status === key).length,
            }))}
            selected={wishFilters}
            onChange={setWishFilters}
            chipTapHandlers={chipTapHandlers}
          />
          <FilterChipGroup
            label={t("garage.genre")}
            allLabel={t("garage.wish_filter_all")}
            totalCount={wishlists.length}
            options={WISHLIST_GENRES.map((key) => ({
              value: key,
              label: t(`wishlist_genres.${key}`),
              count: wishlists.filter((w) => w.genre === key).length,
            }))}
            selected={wishGenreFilters}
            onChange={setWishGenreFilters}
            chipTapHandlers={chipTapHandlers}
          />
        </ModalCard>

        {!loading && cars.length === 0 && (
          <div className="text-center py-20">
            <p className="text-slate-600 dark:text-muted-foreground font-medium">{t("garage.register_car_first_line1")}<br />{t("garage.register_car_first_line2")}</p>
          </div>
        )}

        {(isAddingWish || editWishId) && (
          <Card className="border-none bg-white dark:bg-card mb-6">
            <CardContent className="p-6 relative">
              <Button variant="ghost" size="icon" className="absolute top-2 right-2 text-slate-500 dark:text-muted-foreground" onClick={resetWishForm}>
                <X className="h-4 w-4" />
              </Button>
              <h2 className="text-xl font-bold text-slate-800 dark:text-foreground mb-6">
                {editWishId ? t("garage.edit_wish") : t("garage.add_wish")}
              </h2>

              <form onSubmit={editWishId ? handleUpdateWish : handleAddWish} className="space-y-4">
                <div className="flex flex-wrap gap-x-6 gap-y-3 sm:gap-x-8">
                  <div className="space-y-2">
                    <Label>{t("common.target_car")} <span className="text-red-500">{t("common.required")}</span></Label>
                    <Select value={wishCarId} onValueChange={setWishCarId} required>
                      <SelectTrigger className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400"><SelectValue placeholder={t("common.select_car")} /></SelectTrigger>
                      <SelectContent>
                        {cars.map(car => <SelectItem key={car.id} value={car.id}>{car.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>{t("garage.genre")} <span className="text-red-500">{t("common.required")}</span></Label>
                    <Select value={wishGenre} onValueChange={setWishGenre} required>
                      <SelectTrigger className="min-w-36 bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400"><SelectValue placeholder={t("garage.genre")} /></SelectTrigger>
                      <SelectContent>
                        {WISHLIST_GENRES.map(key => (
                          <SelectItem key={key} value={key}>{t(`wishlist_genres.${key}`)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>{t("garage.parts_name")} <span className="text-red-500">{t("common.required")}</span></Label>
                  <Input placeholder="" value={wishItemName} onChange={(e) => setWishItemName(e.target.value)} required className="sm:max-w-sm bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400" />
                </div>

                <div className="space-y-2">
                  <Label>{t("garage.reference_url")}</Label>
                  <Input type="url" placeholder="https://..." value={wishUrl} onChange={(e) => setWishUrl(e.target.value)} className="sm:max-w-sm bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400" />
                </div>

                <div className="space-y-2">
                  <Label>{t("garage.estimated_price")}</Label>
                  <NumberInput placeholder="100,000" value={wishPrice} onValueChange={setWishPrice} className="max-w-40 bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400" />
                </div>

                <div className="space-y-2 sm:max-w-[50rem]">
                  <Label>{t("common.memo")}</Label>
                  <Textarea placeholder="" value={wishMemo} onChange={(e) => setWishMemo(e.target.value)} className="resize-none h-20 bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400" />
                </div>

                <div className="pt-4 flex justify-center">
                  <Button type="submit" className="px-12 font-bold" disabled={savingWish}>
                    {savingWish ? t("common.saving") : (editWishId ? t("common.update") : t("common.add"))}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}

        {!loading && !isAddingWish && !editWishId && wishlists.length === 0 && cars.length > 0 && (
          <div className="text-center py-20">
            <ListTodo className="mx-auto h-12 w-12 text-slate-300 dark:text-muted-foreground mb-3" />
            <p className="text-slate-600 dark:text-muted-foreground font-medium">{t("garage.no_wishlist")}</p>
          </div>
        )}

        {!loading && !isAddingWish && !editWishId && wishlists.length > 0 && filteredWishlists.length === 0 && (
          <div className="text-center py-20">
            <ListTodo className="mx-auto h-12 w-12 text-slate-300 dark:text-muted-foreground mb-3" />
            <p className="text-slate-600 dark:text-muted-foreground font-medium">{t("garage.no_filtered_wishlist")}</p>
          </div>
        )}

        {!loading && !isAddingWish && !editWishId && filteredWishlists.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredWishlists.map((wish) => {
              const statusStyle = getStatusStyle(wish.status)
              const safeUrl = getSafeExternalUrl(wish.url)
              return (
                <Card key={wish.id} className="border-none bg-white dark:bg-card overflow-hidden relative">
                  <div className="absolute top-3 right-3 flex items-center gap-2 z-10">
                    <IconButton
                      onClick={() => handleStartEditWish(wish)}
                      title={t("common.edit")}
                    >
                      <Pencil size={15} />
                    </IconButton>
                    <IconButton
                      onClick={() => setDeleteWishId(wish.id)}
                      tone="destructive"
                      title={t("common.delete")}
                    >
                      <Trash2 size={15} />
                    </IconButton>
                  </div>
                  <CardContent className="p-4 flex flex-col justify-between h-full">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-2 pr-20">
                        <span className="text-[11px] font-bold text-slate-600 dark:text-muted-foreground bg-slate-100 dark:bg-surface-2 px-2.5 py-0.5 rounded-full">
                          {t(`wishlist_genres.${wish.genre}`)} / {carsById.get(wish.car_id)?.name}
                        </span>
                      </div>
                      <h3 className="font-bold text-slate-800 dark:text-foreground text-lg leading-tight mb-1">{wish.item_name}</h3>

                      {!!wish.price_estimate && wish.price_estimate > 0 && (
                        <p className="text-sm font-bold text-slate-800 dark:text-white mb-2">¥{wish.price_estimate.toLocaleString()}</p>
                      )}

                      {wish.memo && (
                        <div className="mb-3 mr-17">
                          <ExpandableNote note={wish.memo} />
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between mt-2 pt-3 border-t border-slate-50 dark:border-border">
                      {safeUrl ? (
                        <a href={safeUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-blue-500 hover:text-blue-700 flex items-center gap-1 transition-colors">
                          <ExternalLink size={12} /> {t("garage.open_link")}
                        </a>
                      ) : (
                        <span className="text-xs text-slate-300 dark:text-muted-foreground">{t("garage.no_link")}</span>
                      )}

                      <div className="w-36">
                        <Select defaultValue={wish.status} onValueChange={(val) => updateWishStatus(wish.id, val)}>
                          <SelectTrigger className={`w-full h-7 text-xs font-bold rounded-full border-transparent dark:border-transparent ${statusStyle}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="considering">{t("wishlist_statuses.considering")}</SelectItem>
                            <SelectItem value="purchased">{t("wishlist_statuses.purchased")}</SelectItem>
                            <SelectItem value="installed">{t("wishlist_statuses.installed")}</SelectItem>
                            <SelectItem value="given_up">{t("wishlist_statuses.given_up")}</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}
      </TabsContent>

      <ConfirmDialog
        open={deleteWishId !== null}
        onOpenChange={(open) => { if (!open) setDeleteWishId(null) }}
        title={t("common.confirm_delete_title")}
        message={t("garage.confirm_delete_item")}
        loading={deletingWish}
        onConfirm={handleDeleteWish}
      />
    </>
  )
}
