"use client"

import { useState, useMemo, useRef } from "react"
import { mutate as globalMutate } from "swr"
import { createClient } from "@/utils/supabase"
import { useSupabaseUser } from "@/lib/hooks/useSupabaseUser"
import { useCars } from "@/lib/hooks/useCars"
import { useRecords } from "@/lib/hooks/useRecords"
import { useWishlists } from "@/lib/hooks/useWishlists"
import { WishlistTab } from "@/components/WishlistTab"
import { CarCard, CarCardSkeleton, CarDetail } from "@/components/CarCard"
import { scrollToPageTop } from "@/utils/pageScroll"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { DatePicker } from "@/components/ui/DatePicker"
import { MonthPicker } from "@/components/ui/MonthPicker"
import { NumberInput } from "@/components/ui/NumberInput"
import { Label } from "@/components/ui/label"
import { Card, CardContent } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { FormSection } from "@/components/ui/FormSection"
import { SwitchRow } from "@/components/ui/ListGroup"
import { Skeleton, SkeletonTabs, SkeletonText } from "@/components/ui/skeleton"
import { IconButton } from "@/components/ui/IconButton"
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter, DialogActionButton } from "@/components/ui/dialog"
import { CarFront, X, ListTodo, Camera, Pencil, Trash2, Move, IdCard, Gauge, CalendarDays, Wallet } from "lucide-react"
import { toast } from "sonner"
import { useTranslation } from "@/lib/i18n"
import { usePageLoadingGate } from "@/lib/loadingGate"
import {
  getCarImageStyle,
  clampImagePosition,
  clampImageScale,
  DEFAULT_IMAGE_POSITION_X,
  DEFAULT_IMAGE_POSITION_Y,
  DEFAULT_IMAGE_SCALE,
  MIN_IMAGE_SCALE,
  MAX_IMAGE_SCALE,
  type CarImageTransform,
  listCarImagePaths,
} from "@/utils/carImage"
import type { Car } from "@/lib/types"
import { sumRecordAmountByCar, getCarTotalCost } from "@/lib/carTotals"
import { stripImageMetadata } from "@/utils/stripImageMetadata"
import { FUEL_TYPES } from "@/lib/fuelTypes"
import { saveOdoUpdate } from "@/lib/carOdo"
import { toISODate } from "@/lib/date/calendar"

const CAR_STATUS_KEYS = ["pending", "active", "archived", "archived_excluded"] as const
type CarStatus = typeof CAR_STATUS_KEYS[number]

const CAR_STATUS_ORDER: Record<string, number> = {
  active: 0,
  pending: 1,
  archived: 2,
  archived_excluded: 3,
}

// 写真の差し替え直後は車データの再取得を待たずに開くため、Car の一部だけを持つ
type AdjustImageTarget = Pick<Car, "id" | "image_url"> & Partial<Pick<Car, "name">> & CarImageTransform

export default function GaragePage() {
  const [isAddingCar, setIsAddingCar] = useState(false)
  const [editCarId, setEditCarId] = useState<string | null>(null)
  const [savingCar, setSavingCar] = useState(false)

  const [deleteCarTarget, setDeleteCarTarget] = useState<Car | null>(null)
  const [deleteCarConfirmName, setDeleteCarConfirmName] = useState("")
  const [deletingCar, setDeletingCar] = useState(false)
  const [deleteCarRecurringCount, setDeleteCarRecurringCount] = useState<number | null>(null)

  const [adjustTarget, setAdjustTarget] = useState<AdjustImageTarget | null>(null)
  const [adjustPosX, setAdjustPosX] = useState(DEFAULT_IMAGE_POSITION_X)
  const [adjustPosY, setAdjustPosY] = useState(DEFAULT_IMAGE_POSITION_Y)
  const [adjustScale, setAdjustScale] = useState(DEFAULT_IMAGE_SCALE)
  const [savingPosition, setSavingPosition] = useState(false)
  const previewRef = useRef<HTMLDivElement>(null)
  const dragState = useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(null)

  const supabase = createClient()
  const { t } = useTranslation()

  const { user, isLoading: userLoading } = useSupabaseUser()
  const userId = user?.id ?? null
  const { cars: allCars, isLoading: carsLoading, mutate: mutateCars } = useCars(userId)
  const { records, isLoading: recordsLoading, mutate: mutateRecords } = useRecords(userId)
  const { wishlists, isLoading: wishlistsLoading, mutate: mutateWishlists } = useWishlists(userId)

  const loading = userLoading || (!!userId && (carsLoading || recordsLoading || wishlistsLoading))

  usePageLoadingGate(!loading)

  const cars = useMemo(() => {
    return [...allCars].sort((a, b) => {
      const aOrder = CAR_STATUS_ORDER[a.status] ?? 99
      const bOrder = CAR_STATUS_ORDER[b.status] ?? 99
      if (aOrder !== bOrder) return aOrder - bOrder
      return b.created_at.localeCompare(a.created_at)
    })
  }, [allCars])

  const recordTotalByCar = useMemo(() => sumRecordAmountByCar(records), [records])

  const [name, setName] = useState("")
  const [maker, setMaker] = useState("")
  const [modelCode, setModelCode] = useState("")
  const [year, setYear] = useState("")
  const [grade, setGrade] = useState("")
  const [color, setColor] = useState("")
  const [fuelType, setFuelType] = useState("regular")
  const [currentOdo, setCurrentOdo] = useState("")
  const [firstRegistrationDate, setFirstRegistrationDate] = useState("")
  const [purchaseDate, setPurchaseDate] = useState("")
  const [purchaseOdo, setPurchaseOdo] = useState("")
  const [purchasePrice, setPurchasePrice] = useState("")
  const [includePriceInCost, setIncludePriceInCost] = useState(false)
  const [carStatus, setCarStatus] = useState<CarStatus>("active")

  const resetCarForm = () => {
    setIsAddingCar(false)
    setEditCarId(null)
    scrollToPageTop()
    setName(""); setMaker(""); setModelCode(""); setYear("");
    setGrade(""); setColor(""); setFuelType("regular"); setCurrentOdo("");
    setFirstRegistrationDate(""); setPurchaseDate(""); setPurchaseOdo("");
    setPurchasePrice(""); setIncludePriceInCost(false);
    setCarStatus("active")
  }

  const handleAddCar = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingCar(true)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      const newOdo = parseInt(currentOdo) || 0
      const { data: newCar, error } = await supabase.from("cars").insert({
        user_id: user.id, name, maker, model_code: modelCode,
        year: parseInt(year) || null, grade, color, fuel_type: fuelType,
        current_odo: newOdo,
        first_registration_date: firstRegistrationDate ? `${firstRegistrationDate}-01` : null,
        purchase_date: purchaseDate || null,
        purchase_odo: parseInt(purchaseOdo) || 0,
        purchase_price: parseInt(purchasePrice) || 0,
        include_price_in_cost: includePriceInCost,
        status: carStatus,
      }).select("id").single()

      if (error) {
        toast.error(t("common.error_occurred") + ": " + error.message)
      } else {
        if (newOdo > 0) {
          const { error: logError } = await supabase.from("odo_logs").insert({ user_id: user.id, car_id: newCar.id, date: toISODate(new Date()), odo: newOdo })
          if (logError) toast.error(t("common.error_occurred") + ": " + logError.message)
        }
        toast.success(t("garage.car_registered"))
        resetCarForm()
        await Promise.all([mutateCars(), globalMutate(["odo_logs", user.id])])
      }
    } finally {
      setSavingCar(false)
    }
  }

  const handleStartEditCar = (car: Car) => {
    setEditCarId(car.id)
    setIsAddingCar(false)
    scrollToPageTop()
    setName(car.name || "")
    setMaker(car.maker || "")
    setModelCode(car.model_code || "")
    setYear(car.year ? String(car.year) : "")
    setGrade(car.grade || "")
    setColor(car.color || "")
    setFuelType(car.fuel_type || "regular")
    setCurrentOdo(car.current_odo ? String(car.current_odo) : "")
    setFirstRegistrationDate(car.first_registration_date ? car.first_registration_date.substring(0, 7) : "")
    setPurchaseDate(car.purchase_date || "")
    setPurchaseOdo(car.purchase_odo ? String(car.purchase_odo) : "")
    setPurchasePrice(car.purchase_price ? String(car.purchase_price) : "")
    setIncludePriceInCost(!!car.include_price_in_cost)
    setCarStatus((CAR_STATUS_KEYS as readonly string[]).includes(car.status) ? (car.status as CarStatus) : "active")
  }

  const handleUpdateCar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editCarId) return

    setSavingCar(true)
    try {
      const prevCar = cars.find((c) => c.id === editCarId)
      const newOdo = parseInt(currentOdo) || 0
      const newPurchaseOdo = parseInt(purchaseOdo) || 0
      const odoChanged = !!prevCar && userId !== null && newOdo !== prevCar.current_odo
      if (odoChanged) {
        const result = await saveOdoUpdate({ userId, car: { id: editCarId, purchase_odo: newPurchaseOdo }, odo: newOdo, date: toISODate(new Date()) })
        if (!result.ok) {
          toast.error(result.reason === "lower_than_existing"
            ? t("common.odo_lower_than_existing", { odo: result.maxOdo.toLocaleString() })
            : t("common.error_occurred") + ": " + result.message)
          return
        }
      }

      // 元愛車への変更時は DB トリガーが定期費用を一時停止するため、通知用の件数だけ更新前に数えておく
      const isArchivedStatus = (s: string | undefined) => s === "archived" || s === "archived_excluded"
      const prevStatus = prevCar?.status
      let pausingCount = 0
      if (!isArchivedStatus(prevStatus) && isArchivedStatus(carStatus)) {
        const { count } = await supabase
          .from("recurring_costs")
          .select("id", { count: "exact", head: true })
          .eq("car_id", editCarId)
          .eq("is_active", true)
        pausingCount = count ?? 0
      }

      // current_odo は saveOdoUpdate が odo_logs と合わせて更新するので、ここでは送らない
      const { error } = await supabase.from("cars").update({
        name, maker, model_code: modelCode,
        year: parseInt(year) || null, grade, color, fuel_type: fuelType,
        first_registration_date: firstRegistrationDate ? `${firstRegistrationDate}-01` : null,
        purchase_date: purchaseDate || null,
        purchase_odo: newPurchaseOdo,
        purchase_price: parseInt(purchasePrice) || 0,
        include_price_in_cost: includePriceInCost,
        status: carStatus,
      }).eq("id", editCarId)

      if (error) {
        toast.error(t("common.error_occurred") + ": " + error.message)
      } else {
        if (pausingCount > 0) {
          toast.info(t("garage.recurring_paused", { count: pausingCount }))
          if (userId) await globalMutate(["recurring_costs", userId])
        }
        toast.success(t("garage.car_updated"))
        resetCarForm()
        await mutateCars()
        if (odoChanged && userId) await globalMutate(["odo_logs", userId])
      }
    } finally {
      setSavingCar(false)
    }
  }

  // 定期費用はガレージで取得していないため、削除される件数をここで取得
  const openDeleteCarDialog = async (car: Car) => {
    setDeleteCarTarget(car)
    setDeleteCarConfirmName("")
    setDeleteCarRecurringCount(null)
    const { count } = await supabase
      .from("recurring_costs")
      .select("id", { count: "exact", head: true })
      .eq("car_id", car.id)
    setDeleteCarRecurringCount(count ?? 0)
  }

  // records、wishlists、recurring_costs、odo_logs は FK の ON DELETE CASCADE で車本体と一緒に削除される
  // Storage の車画像は FK では消えないため、削除前に明示的に削除する
  const handleDeleteCar = async () => {
    if (!deleteCarTarget) return
    if (deleteCarConfirmName !== deleteCarTarget.name) {
      toast.error(t("garage.name_mismatch"))
      return
    }

    setDeletingCar(true)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      // Storage の車画像を削除する（過去にアップロードした孤立画像も car_id プレフィックスで一括削除）
      const { paths: targets } = await listCarImagePaths(supabase, user.id, deleteCarTarget.id)
      if (targets.length > 0) {
        await supabase.storage.from("cars").remove(targets)
      }

      const { error } = await supabase.from("cars").delete().eq("id", deleteCarTarget.id)
      if (error) {
        toast.error(t("common.delete_failed") + ": " + error.message)
      } else {
        toast.success(t("garage.car_deleted", { name: deleteCarTarget.name }))
        setDeleteCarTarget(null)
        setDeleteCarConfirmName("")
        // CASCADE で消える関連データ含め、再取得せずキャッシュから取り除く
        const remainingCars = cars.filter((c) => c.id !== deleteCarTarget.id)
        await mutateCars(remainingCars, { revalidate: false })
        await mutateRecords((prev) => prev?.filter(r => r.car_id !== deleteCarTarget.id), { revalidate: false })
        await mutateWishlists((prev) => prev?.filter(w => w.car_id !== deleteCarTarget.id), { revalidate: false })
        if (userId) await Promise.all([globalMutate(["recurring_costs", userId]), globalMutate(["odo_logs", userId])])
      }
    } finally {
      setDeletingCar(false)
    }
  }

  const handleImageUpload = async (carId: string, event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    // 極端に大きいファイルはブラウザでのデコードに負荷がかかるため上限を設ける
    if (file.size > 30 * 1024 * 1024) {
      toast.error(t("garage.file_too_large"))
      return
    }

    const toastId = toast.loading(t("garage.uploading_photo"))
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    // public バケットに保存するため、アップロード前に EXIF情報 を除去する
    // 5MB を超える画像は、品質・解像度の順で段階的に圧縮して 5MB 以下に収める
    let cleanedFile: File
    try {
      cleanedFile = (await stripImageMetadata(file, { maxBytes: 5 * 1024 * 1024 })).file
    } catch {
      toast.dismiss(toastId)
      toast.error(t("garage.upload_failed"))
      return
    }

    // ファイル選択のイベントハンドラ内で実行され描画中ではないため、react-hooks/purity の指摘は誤検知
    // eslint-disable-next-line react-hooks/purity
    const fileName = `${carId}-${Date.now()}.jpg` // メタデータ除去後は常に jpg で重複しないファイル名を生成
    const filePath = `${user.id}/${fileName}` // ユーザーごとのフォルダに保存

    const { error: uploadError } = await supabase.storage
      .from('cars')
      .upload(filePath, cleanedFile, { contentType: cleanedFile.type })

    if (uploadError) {
      toast.dismiss(toastId)
      toast.error(t("garage.upload_failed") + ": " + uploadError.message)
      return
    }

    const { data: { publicUrl } } = supabase.storage.from('cars').getPublicUrl(filePath)

    // 写真を差し替えると前の位置、ズームは新しい画像に合わないため、中央、等倍に初期化する
    const { error: updateError } = await supabase.from('cars').update({
      image_url: publicUrl,
      image_position_x: DEFAULT_IMAGE_POSITION_X,
      image_position_y: DEFAULT_IMAGE_POSITION_Y,
      image_scale: DEFAULT_IMAGE_SCALE,
    }).eq('id', carId)

    toast.dismiss(toastId)
    if (updateError) {
      toast.error(t("garage.db_update_failed"))
    } else {
      // 失敗しても表示は壊れず、残ったファイルは次回の写真変更・車両削除時に処理されるため、エラーは表示しない
      try {
        const { paths, error: listError } = await listCarImagePaths(supabase, user.id, carId)
        if (listError) console.warn("old image cleanup: list failed", listError.message)
        const targets = paths.filter((p) => p !== filePath)
        if (targets.length > 0) {
          const { error: removeError } = await supabase.storage.from("cars").remove(targets)
          if (removeError) console.warn("old image cleanup: remove failed", removeError.message)
        }
      } catch {
      }

      toast.success(t("garage.photo_set"))
      await mutateCars()
      // アップロード直後に位置・ズーム調整モーダルを開き、新しい画像をすぐ調整できるようにする
      const baseCar = cars.find((c) => c.id === carId) || {}
      handleStartAdjustImage({
        ...baseCar,
        id: carId,
        image_url: publicUrl,
        image_position_x: DEFAULT_IMAGE_POSITION_X,
        image_position_y: DEFAULT_IMAGE_POSITION_Y,
        image_scale: DEFAULT_IMAGE_SCALE,
      })
    }
  }

  // 既存ユーザーは NULL の可能性があるためデフォルトにフォールバック
  const handleStartAdjustImage = (car: AdjustImageTarget) => {
    setAdjustTarget(car)
    setAdjustPosX(car.image_position_x ?? DEFAULT_IMAGE_POSITION_X)
    setAdjustPosY(car.image_position_y ?? DEFAULT_IMAGE_POSITION_Y)
    setAdjustScale(car.image_scale ?? DEFAULT_IMAGE_SCALE)
  }

  const handleAdjustPointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    dragState.current = { startX: e.clientX, startY: e.clientY, baseX: adjustPosX, baseY: adjustPosY }
  }

  const handleAdjustPointerMove = (e: React.PointerEvent) => {
    if (!dragState.current || !previewRef.current) return
    const rect = previewRef.current.getBoundingClientRect()
    // ドラッグ量をプレビュー枠基準で % に換算（画像を掴んで動かす感覚にするため符号を反転）
    const dxPct = ((e.clientX - dragState.current.startX) / rect.width) * 100
    const dyPct = ((e.clientY - dragState.current.startY) / rect.height) * 100
    setAdjustPosX(clampImagePosition(dragState.current.baseX - dxPct))
    setAdjustPosY(clampImagePosition(dragState.current.baseY - dyPct))
  }

  const handleAdjustPointerUp = () => {
    dragState.current = null
  }

  const handleSaveImagePosition = async () => {
    if (!adjustTarget) return
    setSavingPosition(true)
    const payload = {
      image_position_x: clampImagePosition(adjustPosX),
      image_position_y: clampImagePosition(adjustPosY),
      image_scale: clampImageScale(adjustScale),
    }
    const { error } = await supabase.from("cars").update(payload).eq("id", adjustTarget.id)
    setSavingPosition(false)
    if (error) {
      toast.error(t("garage.db_update_failed"))
    } else {
      toast.success(t("garage.position_saved"))
      setAdjustTarget(null)
      await mutateCars()
    }
  }

  return (
    <main className="p-4 space-y-6">
      <header className="pt-4 pb-2">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-foreground">{t("garage.title")}</h1>
        <p className="text-sm text-slate-500 dark:text-muted-foreground mt-1">{t("garage.subtitle")}</p>
      </header>

      <Tabs defaultValue="mycars" className="w-full">
        {/* タブ選択状態を再取得時にも保持するため、Tabsルートは常にマウントしたまま中身だけ切り替える */}
        {!loading && (
          <TabsList className="grid w-full grid-cols-2 mb-6">
            <TabsTrigger value="mycars" className="flex items-center gap-2 font-bold">
              <CarFront size={14} /> {t("garage.my_cars")}
            </TabsTrigger>
            <TabsTrigger value="wishlist" className="flex items-center gap-2 font-bold">
              <ListTodo size={14} /> {t("garage.wishlist")}
            </TabsTrigger>
          </TabsList>
        )}

        {loading && <SkeletonTabs className="mb-6" />}

        {loading && (
          <div className="flex justify-end mb-4">
            <Skeleton className="h-7 w-28 rounded-full" />
          </div>
        )}

        {loading && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[...Array(2)].map((_, i) => (
              <CarCardSkeleton
                key={i}
                extraDetail={
                  <div className="flex justify-between items-center">
                    <SkeletonText size="11px" className="w-16" />
                    <div className="flex items-center gap-2">
                      <Skeleton className="size-8 rounded-full" />
                      <Skeleton className="size-8 rounded-full" />
                    </div>
                  </div>
                }
              />
            ))}
          </div>
        )}

        <TabsContent value="mycars" className="space-y-4">
          <div className="flex justify-end">
            {!loading && !isAddingCar && !editCarId && (
              <Button onClick={() => setIsAddingCar(true)} size="sm" className="px-6 font-bold">
                {t("garage.register_car")}
              </Button>
            )}
          </div>

          {(isAddingCar || editCarId) && (
            <Card className="border-none bg-white dark:bg-card mb-6">
              <CardContent className="p-6 relative">
                <Button variant="ghost" size="icon" className="absolute top-2 right-2 text-slate-500 dark:text-muted-foreground" onClick={resetCarForm}>
                  <X className="h-4 w-4" />
                </Button>
                <h2 className="text-xl font-bold text-slate-800 dark:text-foreground mb-6">
                  {editCarId ? t("garage.edit_car") : t("garage.add_car")}
                </h2>

                <form onSubmit={editCarId ? handleUpdateCar : handleAddCar} className="space-y-6">
                  <FormSection icon={IdCard} title={t("garage.basic_info")}>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-x-8">
                      <div className="space-y-1">
                        <Label className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{t("garage.car_name")} <span className="text-red-500">{t("common.required")}</span></Label>
                        <Input placeholder="86" value={name} onChange={(e) => setName(e.target.value)} required className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400 placeholder:text-slate-300 dark:placeholder:text-muted-foreground" />
                      </div>
                      <div className="space-y-1"><Label className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{t("garage.model_code")}</Label><Input placeholder="ZN6" value={modelCode} onChange={(e) => setModelCode(e.target.value)} className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400 placeholder:text-slate-300 dark:placeholder:text-muted-foreground" /></div>
                      <div className="space-y-1"><Label className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{t("garage.maker")}</Label><Input placeholder="TOYOTA" value={maker} onChange={(e) => setMaker(e.target.value)} className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400 placeholder:text-slate-300 dark:placeholder:text-muted-foreground" /></div>
                      <div className="space-y-1"><Label className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{t("common.grade")}</Label><Input placeholder="GT Limited" value={grade} onChange={(e) => setGrade(e.target.value)} className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400 placeholder:text-slate-300 dark:placeholder:text-muted-foreground" /></div>
                      <div className="space-y-1"><Label className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{t("garage.year")}</Label><Input type="number" placeholder="2018" value={year} onChange={(e) => setYear(e.target.value)} className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400 placeholder:text-slate-300 dark:placeholder:text-muted-foreground" /></div>
                      <div className="space-y-1"><Label className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{t("garage.body_color")}</Label><Input placeholder={t("garage.body_color_placeholder")} value={color} onChange={(e) => setColor(e.target.value)} className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400 placeholder:text-slate-300 dark:placeholder:text-muted-foreground" /></div>
                      <div className="space-y-1">
                        <Label className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{t("garage.fuel_type")}</Label>
                        <Select value={fuelType} onValueChange={setFuelType}>
                          <SelectTrigger className="w-full bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400"><SelectValue placeholder={t("garage.select_fuel_type")} /></SelectTrigger>
                          <SelectContent>
                            {FUEL_TYPES.map(key => (
                              <SelectItem key={key} value={key}>{t(`fuel_types.${key}`)}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </FormSection>

                  <FormSection icon={Gauge} title={t("garage.odo_info")} divided>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-x-8">
                      <div className="space-y-1"><Label className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{t("garage.current_odo")} <span className="text-red-500">{t("common.required")}</span></Label><NumberInput placeholder="52,400" value={currentOdo} onValueChange={setCurrentOdo} required className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400 placeholder:text-slate-300 dark:placeholder:text-muted-foreground" /></div>
                      <div className="space-y-1"><Label className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{t("garage.purchase_odo")}</Label><NumberInput placeholder="48,000" value={purchaseOdo} onValueChange={setPurchaseOdo} className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400 placeholder:text-slate-300 dark:placeholder:text-muted-foreground" /></div>
                    </div>
                  </FormSection>

                  <FormSection icon={CalendarDays} title={t("garage.registration_info")} divided>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-x-8">
                      <div className="space-y-1"><Label className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{t("garage.first_registration")}</Label><MonthPicker value={firstRegistrationDate} onChange={setFirstRegistrationDate} className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400 h-9 min-h-0" /></div>
                      <div className="space-y-1"><Label className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{t("common.delivery_date")}</Label><DatePicker value={purchaseDate} onChange={setPurchaseDate} className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400 h-9 min-h-0" /></div>
                    </div>
                  </FormSection>

                  <FormSection icon={Wallet} title={t("garage.price_info")} divided>
                    <div className="space-y-1">
                      <Label className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{t("garage.purchase_price")}</Label>
                      <NumberInput placeholder="2,500,000" value={purchasePrice} onValueChange={setPurchasePrice} className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400 placeholder:text-slate-300 dark:placeholder:text-muted-foreground" />
                    </div>
                    <SwitchRow
                      id="include-price"
                      title={t("garage.include_price_in_cost")}
                      description={t("garage.include_price_in_cost_hint")}
                      checked={includePriceInCost}
                      onCheckedChange={setIncludePriceInCost}
                    />
                  </FormSection>

                  <FormSection divided className="space-y-2">
                    <Label>{t("garage.status")}</Label>
                    <Select value={carStatus} onValueChange={(v) => setCarStatus(v as CarStatus)}>
                      <SelectTrigger className="w-full bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {CAR_STATUS_KEYS.map(key => (
                          <SelectItem key={key} value={key}>{t(`garage.car_status_${key}`)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {editCarId && (carStatus === "archived" || carStatus === "archived_excluded") && (
                      <p className="text-[11px] text-slate-500 dark:text-muted-foreground">{t("garage.car_status_archive_hint")}</p>
                    )}
                  </FormSection>
                  <div className="pt-2 flex justify-center">
                    <Button type="submit" className="px-12 font-bold" disabled={savingCar}>
                      {savingCar ? t("common.saving") : (editCarId ? t("common.update") : t("common.register"))}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {!loading && !isAddingCar && !editCarId && cars.length === 0 && (
            <div className="text-center py-20">
              <CarFront className="mx-auto h-12 w-12 text-slate-300 dark:text-muted-foreground mb-3" />
              <p className="text-slate-600 dark:text-muted-foreground font-medium">{t("garage.no_cars")}</p>
            </div>
          )}

          {!loading && !isAddingCar && !editCarId && cars.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {cars.map((car) => (
                <CarCard
                  key={car.id}
                  car={car}
                  totalCost={getCarTotalCost(car, recordTotalByCar)}
                  gradeAlign="start"
                  imageActions={
                    <>
                      {car.image_url && (
                        <button
                          type="button"
                          onClick={() => handleStartAdjustImage(car)}
                          className="bg-black/40 hover:bg-black/70 text-white p-2 rounded-full cursor-pointer transition-all backdrop-blur-sm opacity-80 hover:opacity-100 shadow-lg"
                          title={t("garage.adjust_image")}
                        >
                          <Move size={16} />
                        </button>
                      )}
                      <Label className="bg-black/40 hover:bg-black/70 text-white p-2 rounded-full cursor-pointer transition-all backdrop-blur-sm opacity-80 hover:opacity-100 shadow-lg">
                        <Camera size={16} />
                        {/* Input は外側に w-full の枠を持ち、非表示でも幅を取ってアイコンが潰れるため素の input を使う */}
                        <input
                          type="file"
                          accept="image/jpeg, image/png, image/webp"
                          className="hidden"
                          onChange={(e) => handleImageUpload(car.id, e)}
                        />
                      </Label>
                    </>
                  }
                  extraDetail={
                    <div className="flex justify-between items-center">
                      <CarDetail label={t("garage.status")} value={t(`garage.car_status_${car.status}`)} align="start" />
                      <div className="flex items-center gap-2">
                        <IconButton
                          onClick={() => handleStartEditCar(car)}
                          title={t("common.edit")}
                        >
                          <Pencil size={15} />
                        </IconButton>
                        <IconButton
                          onClick={() => { openDeleteCarDialog(car) }}
                          tone="destructive"
                          title={t("common.delete")}
                        >
                          <Trash2 size={15} />
                        </IconButton>
                      </div>
                    </div>
                  }
                />
              ))}
            </div>
          )}
        </TabsContent>

        {deleteCarTarget && (
          <Dialog open onOpenChange={(open) => { if (!open && !deletingCar) { setDeleteCarTarget(null); setDeleteCarConfirmName(""); } }}>
            {/* スマホでキーボードが勝手に開かないよう、確認入力欄への自動フォーカスは止める */}
            <DialogContent showCloseButton={false} className="max-w-md" onOpenAutoFocus={(e) => e.preventDefault()}>
              <DialogTitle className="pr-0">{t("garage.delete_car_title")}</DialogTitle>
              <DialogDescription className="mt-2">
                <span className="font-bold text-slate-800 dark:text-foreground">{t("garage.delete_car_message", { name: deleteCarTarget.name })}</span><br />
                {t("garage.delete_car_warning")}
              </DialogDescription>
              <p className="mt-3 text-xs font-bold text-red-600 dark:text-red-300">
                {t("garage.delete_car_data_count", {
                  records: records.filter((r) => r.car_id === deleteCarTarget.id).length,
                  wishlists: wishlists.filter((w) => w.car_id === deleteCarTarget.id).length,
                  recurring: deleteCarRecurringCount ?? "…",
                })}
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-muted-foreground">
                {t("garage.delete_car_archive_hint")}
              </p>
              <div className="mt-5 space-y-2">
                <p className="text-xs font-bold text-slate-800 dark:text-foreground">
                  {t("garage.delete_confirm_instruction")}
                </p>
                <Input
                  placeholder={deleteCarTarget.name}
                  value={deleteCarConfirmName}
                  onChange={(e) => setDeleteCarConfirmName(e.target.value)}
                  className="bg-white dark:bg-card placeholder:text-slate-300 dark:placeholder:text-muted-foreground"
                />
              </div>
              <DialogFooter>
                <DialogActionButton
                  variant="outline"
                  disabled={deletingCar}
                  onClick={() => { setDeleteCarTarget(null); setDeleteCarConfirmName(""); }}
                >
                  {t("common.cancel")}
                </DialogActionButton>
                <DialogActionButton
                  destructive
                  disabled={deleteCarConfirmName !== deleteCarTarget.name || deletingCar}
                  onClick={handleDeleteCar}
                >
                  {deletingCar ? t("common.deleting") : t("common.delete_action")}
                </DialogActionButton>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}

        {adjustTarget && (
          <Dialog open onOpenChange={(open) => { if (!open && !savingPosition) setAdjustTarget(null) }}>
            <DialogContent showCloseButton={false} className="max-w-md" onOpenAutoFocus={(e) => e.preventDefault()}>
              <div className="flex items-center gap-3 text-slate-800 dark:text-foreground">
                <Move size={20} />
                <DialogTitle className="pr-0">{t("garage.adjust_image_title")}</DialogTitle>
              </div>
              <DialogDescription className="mt-2 text-xs text-slate-600 dark:text-muted-foreground font-medium">{t("garage.adjust_image_hint")}</DialogDescription>

              <div
                ref={previewRef}
                className="mt-4 relative aspect-[11/6] w-full bg-neutral-800 rounded-lg overflow-hidden cursor-move select-none touch-none"
                onPointerDown={handleAdjustPointerDown}
                onPointerMove={handleAdjustPointerMove}
                onPointerUp={handleAdjustPointerUp}
                onPointerCancel={handleAdjustPointerUp}
              >
                {/* Storage の公開URLを直接表示し、getCarImageStyle の位置・ズームを img に当てるため next/image は使わない */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={adjustTarget.image_url ?? undefined}
                  alt={adjustTarget.name}
                  draggable={false}
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                  style={getCarImageStyle({ image_position_x: adjustPosX, image_position_y: adjustPosY, image_scale: adjustScale })}
                />
              </div>

              <div className="mt-4 space-y-1">
                <div className="flex justify-between items-center">
                  <Label className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{t("garage.zoom")}</Label>
                  <span className="text-xs font-medium text-slate-500 dark:text-muted-foreground tabular-nums">{adjustScale.toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  min={MIN_IMAGE_SCALE}
                  max={MAX_IMAGE_SCALE}
                  step={0.1}
                  value={adjustScale}
                  onChange={(e) => setAdjustScale(clampImageScale(parseFloat(e.target.value)))}
                  className="w-full accent-slate-800 cursor-pointer"
                />
              </div>

              <DialogFooter>
                <DialogActionButton variant="secondary" disabled={savingPosition} onClick={() => setAdjustTarget(null)}>
                  {t("common.cancel")}
                </DialogActionButton>
                <DialogActionButton disabled={savingPosition} onClick={handleSaveImagePosition}>
                  {savingPosition ? t("common.saving") : t("common.save")}
                </DialogActionButton>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}

        <WishlistTab userId={userId} cars={cars} loading={loading} />
      </Tabs>
    </main>
  )
}