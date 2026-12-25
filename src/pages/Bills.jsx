import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { useShop } from "@/contexts/ShopContext"
import { supabase } from "@/lib/supabase"
import { cn, formatCurrency, formatDate } from "@/lib/utils"
import { generateBillsStatementPDF } from "@/lib/billsPdf"
import { moveToTrash } from "@/lib/trash"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent } from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock3,
  Eye,
  FileDown,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  Wallet,
  LayoutGrid, List, Columns3, MoreVertical, Printer, Download, BarChart3,
  X,
} from "lucide-react"

import { toast } from "sonner"

/* ==================================================
   CONSTANTS & HELPERS
================================================== */

const PAGE_SIZE = 10
const FETCH_BATCH = 1000

const PRESETS = [
  { mode: "today", label: "Today" },
  { mode: "yesterday", label: "Yesterday" },
  { mode: "week", label: "Last 7 days" },
  { mode: "month", label: "This month" },
]

const STATUS_FILTERS = [
  { key: "all", label: "All" },
  { key: "paid", label: "Paid" },
  { key: "partial", label: "Partially paid" },
  { key: "unpaid", label: "Unpaid" },
  { key: "overdue", label: "Overdue" },
  { key: "adjusted", label: "Adjusted" },
]

const STATUS_STYLES = {
  paid: {
    label: "Paid",
    className: "bg-emerald-100 text-emerald-700 border-emerald-200",
    icon: CheckCircle2,
  },
  partial: {
    label: "Partially paid",
    className: "bg-amber-100 text-amber-700 border-amber-200",
    icon: Clock3,
  },
  unpaid: {
    label: "Unpaid",
    className: "bg-rose-100 text-rose-700 border-rose-200",
    icon: CircleAlert,
  },
}

const AVATAR_COLORS = [
  "bg-blue-100 text-blue-700",
  "bg-amber-100 text-amber-700",
  "bg-teal-100 text-teal-700",
  "bg-orange-100 text-orange-700",
  "bg-slate-100 text-slate-700",
]

const cardClass =
  "kp-panel min-w-0 overflow-hidden rounded-[20px] border border-slate-200 bg-white"

const BTN =
  "kp-button inline-flex min-h-11 h-auto min-w-0 cursor-pointer items-center justify-center gap-2 whitespace-normal rounded-full border border-slate-200 bg-white px-3 text-xs sm:px-4 sm:text-sm font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50"
const BTN_SM = "min-h-11 px-3 text-xs font-semibold"
const ICON_BTN =
  "kp-icon-button inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-white p-0 text-slate-700 shadow-sm transition-all hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-40"
const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"

function DashButton({ className, small = false, ...props }) {
  return <Button variant="outline" className={cn(BTN, small && BTN_SM, className)} {...props} />
}

const num = (value) => Number(value) || 0

function getLocalDateString() {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 10)
}

function shiftDate(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

function daysBetween(a, b) {
  const [ya, ma, da] = a.split("-").map(Number)
  const [yb, mb, db] = b.split("-").map(Number)
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86400000)
}

function applyRange(query, column, range) {
  let q = query
  if (range.from) q = q.gte(column, range.from)
  if (range.to) q = q.lte(column, range.to)
  return q
}

function getInitials(name) {
  return (
    String(name || "?")
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "?"
  )
}

async function fetchAllRows(buildQuery) {
  const rows = []
  let from = 0

  while (true) {
    const { data, error } = await buildQuery().range(from, from + FETCH_BATCH - 1)
    if (error) throw error

    const batch = data || []
    rows.push(...batch)

    if (batch.length < FETCH_BATCH) break
    from += FETCH_BATCH
  }

  return rows
}

const exportNumber = (value) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

const exportMoney = (value) =>
  `Rs. ${exportNumber(value).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`

const exportDate = (value) => {
  if (!value) return "—"
  try {
    return formatDate(value)
  } catch {
    return String(value)
  }
}

const csvEscape = (value) => {
  const text = String(value ?? "")
  return `"${text.replace(/"/g, '""')}"`
}

function downloadExport(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

function exportBillsCSV(rows, shopName) {
  const headers = [
    "Bill Number",
    "Customer",
    "Mobile",
    "Bill Date",
    "Due Date",
    "Payment Status",
    "Total Amount",
    "Advance Adjusted",
    "Amount Paid",
    "Amount Due",
  ]

  const records = rows.map((bill) => [
    bill.bill_number || "",
    bill.customers?.name || "Walk-in Customer",
    bill.customers?.mobile || "",
    exportDate(bill.bill_date),
    exportDate(bill.due_date),
    bill.overdue
      ? "Overdue"
      : bill.status === "partial"
        ? "Partially paid"
        : bill.status === "paid"
          ? "Paid"
          : "Unpaid",
    exportNumber(bill.total),
    exportNumber(bill.advance_adjusted),
    exportNumber(bill.amount_paid),
    exportNumber(bill.due),
  ])

  const csv = [headers, ...records]
    .map((row) => row.map(csvEscape).join(","))
    .join("\r\n")

  const date = new Date().toISOString().slice(0, 10)
  const fileName = `${String(shopName || "KHAATAPRO").replace(/[^a-z0-9-_]+/gi, "_")}_Bills_${date}.csv`
  downloadExport(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" }), fileName)
}

function getStatusKey(bill) {
  const saved = String(bill?.payment_status || "").trim().toLowerCase()

  if (saved === "paid") return "paid"
  if (["partial", "partially_paid", "partially paid"].includes(saved)) return "partial"
  if (["unpaid", "pending", "overdue"].includes(saved)) return "unpaid"

  const due = num(bill?.amount_due)
  if (due <= 0) return "paid"

  return num(bill?.amount_paid) > 0 || num(bill?.advance_adjusted) > 0 ? "partial" : "unpaid"
}

/* ==================================================
   SMALL UI PIECES
================================================== */

function Skeleton({ className = "" }) {
  return <div className={`animate-pulse rounded-lg bg-slate-200/70 ${className}`} />
}

function PageSkeleton() {
  return (
    <div
      className="min-h-full w-full space-y-3 rounded-xl bg-[#f5f6f3] px-3 py-5 sm:px-3 lg:px-6"
      aria-busy="true"
      aria-label="Loading bills"
    >
      <Skeleton className="h-16 w-72" />
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-[100px] rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-[460px] rounded-xl" />
    </div>
  )
}

const SUMMARY_TONES = {
  amber: { icon: "bg-amber-50 text-amber-700", accent: "text-amber-700" },
  green: { icon: "bg-emerald-100/80 text-emerald-700", accent: "text-emerald-700" },
  blue: { icon: "bg-blue-100/80 text-blue-700", accent: "text-blue-700" },
  pink: { icon: "bg-pink-100/80 text-pink-700", accent: "text-pink-700" },
  purple: { icon: "bg-slate-100/80 text-slate-700", accent: "text-slate-700" },
}

function SummaryCard({ label, value, detail, icon: Icon, tone = "green" }) {
  const style = SUMMARY_TONES[tone]
  return (
    <div className="kp-strip-item min-w-0" title={detail}>
      <div className="kp-strip-line">
        <Icon className={cn("h-[18px] w-[18px] shrink-0", style.accent)} strokeWidth={2} aria-hidden="true" />
        <span className="kp-strip-label">{label}</span>
        <span className="kp-strip-value" title={String(value)}>
          {value}
        </span>
      </div>
      {detail && <div className="kp-strip-detail hidden xl:block">{detail}</div>}
    </div>
  )
}

function StatusBadge({ status }) {
  const style = STATUS_STYLES[status] || STATUS_STYLES.unpaid
  const Icon = style.icon

  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1.5 text-[10px] font-bold ${style.className}`}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {style.label}
    </span>
  )
}

function CustomerAvatar({ name, photoUrl, className = "h-10 w-10" }) {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [photoUrl])

  return (
    <div
      aria-label={`${name || "Customer"} profile`}
      role="img"
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-sm font-bold text-slate-700 ${className}`}
    >
      {getInitials(name)}
      {photoUrl && !failed && (
        <img
          src={photoUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full rounded-full object-cover"
        />
      )}
    </div>
  )
}

/* ==================================================
   BILLS PAGE
================================================== */

export default function Bills() {
  const { currentShop } = useShop()
  const navigate = useNavigate()
  const shopId = currentShop?.id
  const today = getLocalDateString()

  const [bills, setBills] = useState([])
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState("")
  const [lastUpdated, setLastUpdated] = useState(null)
  const [exporting, setExporting] = useState("")

  const [search, setSearch] = useState("")
  const [searchOpen, setSearchOpen] = useState(false)
  const [sortOpen, setSortOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [view, setView] = useState("auto")
  const [showSummary, setShowSummary] = useState(true)
  const [showColumns, setShowColumns] = useState(false)
  const [columns, setColumns] = useState({date:true, due:true, adjusted:true, paid:true, unpaid:true})
  const [rowMenu, setRowMenu] = useState(null)
  const exportLock = useRef(false)
  const [statusFilter, setStatusFilter] = useState("all")
  const [sortBy, setSortBy] = useState("newest")
  const [page, setPage] = useState(1)

  const [period, setPeriod] = useState({ mode: "overall", from: "", to: "" })
  const [periodOpen, setPeriodOpen] = useState(false)
  const periodRef = useRef(null)

  const hasLoaded = useRef(false)
  const requestId = useRef(0)
  const rootRef = useRef(null)
  useEffect(() => {
    if (loading) return
    window.scrollTo(0, 0)
    for (let el = rootRef.current; el; el = el.parentElement) el.scrollTop = 0
  }, [loading, shopId])
  useEffect(() => {
    const close = e => { if (!e.target.closest?.('[data-row-menu]')) setRowMenu(null) }
    const key = e => { if (e.key === 'Escape') { setRowMenu(null); setShowColumns(false) } }
    document.addEventListener('click', close); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', key) }
  }, [])

  /* --------------------------------------------------
     DATE PERIOD
  -------------------------------------------------- */

  const range = useMemo(() => {
    switch (period.mode) {
      case "today":
        return { from: today, to: today }
      case "yesterday": {
        const y = shiftDate(today, -1)
        return { from: y, to: y }
      }
      case "week":
        return { from: shiftDate(today, -6), to: today }
      case "month":
        return { from: `${today.slice(0, 8)}01`, to: today }
      case "custom":
        return { from: period.from || null, to: period.to || null }
      default:
        return { from: null, to: null }
    }
  }, [period, today])

  const periodLabel = (() => {
    switch (period.mode) {
      case "overall":
        return "All time"
      case "today":
        return `Today, ${formatDate(today)}`
      case "yesterday":
        return "Yesterday"
      case "week":
        return "Last 7 days"
      case "month":
        return "This month"
      default:
        if (range.from && range.to) {
          return range.from === range.to
            ? formatDate(range.from)
            : `${formatDate(range.from)} – ${formatDate(range.to)}`
        }
        if (range.from) return `From ${formatDate(range.from)}`
        if (range.to) return `Up to ${formatDate(range.to)}`
        return "All time"
    }
  })()

  const choosePeriod = (mode) => {
    setPeriod({ mode, from: "", to: "" })
    setPeriodOpen(false)
  }

  const changeCustomDate = (key, value) => {
    const next = { from: range.from || "", to: range.to || "", [key]: value }

    if (next.from && next.to && next.from > next.to) {
      if (key === "from") next.to = next.from
      else next.from = next.to
    }

    setPeriod({ mode: "custom", ...next })
  }

  useEffect(() => {
    if (!periodOpen) return

    const onPointerDown = (event) => {
      if (periodRef.current && !periodRef.current.contains(event.target)) {
        setPeriodOpen(false)
      }
    }
    const onKeyDown = (event) => {
      if (event.key === "Escape") setPeriodOpen(false)
    }

    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [periodOpen])

  /* --------------------------------------------------
     LOAD BILLS
  -------------------------------------------------- */

  useEffect(() => {
    hasLoaded.current = false
    setBills([])
    setLoadError("")
  }, [shopId])

  const loadBills = useCallback(
    async (forceRefresh = false) => {
      const id = ++requestId.current

      if (!shopId) {
        setBills([])
        setLoading(false)
        return
      }

      if (forceRefresh || hasLoaded.current) setRefreshing(true)
      else setLoading(true)

      setLoadError("")

      try {
        const rows = await fetchAllRows(() =>
          applyRange(
            supabase
              .from("bills")
              .select(
                `id, bill_number, bill_date, due_date, grand_total, amount_paid,
                 amount_due, advance_adjusted, payment_status, created_at, attachment_url,
                 customers ( id, name, mobile, photo_url )`
              )
              .eq("shop_id", shopId),
            "bill_date",
            range
          )
            .order("created_at", { ascending: false })
            .order("id")
        )

        if (id !== requestId.current) return

        setBills(rows)
        setLastUpdated(new Date())
        hasLoaded.current = true
      } catch (error) {
        if (id !== requestId.current) return
        console.error("Load bills error:", error)
        const message = error?.message || "Unable to load bills."
        setLoadError(message)
        toast.error("Could not load bills", { description: message })
      } finally {
        if (id === requestId.current) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    },
    [shopId, range.from, range.to]
  )

  useEffect(() => {
    loadBills()
  }, [loadBills])

  const handleDeleteBill = async () => {
    if (!deleteTarget?.id || !shopId || deleting) return

    setDeleting(true)
    try {
      await moveToTrash({
        shopId,
        type: "bill",
        id: deleteTarget.id,
      })

      setBills((current) => current.filter((bill) => bill.id !== deleteTarget.id))
      setDeleteTarget(null)
      toast.success("Bill moved to Trash", {
        description: "You can restore it or permanently delete it from the Trash page.",
      })
      await loadBills(true)
    } catch (error) {
      console.error("Move bill to Trash error:", error)
      toast.error("Could not move bill to Trash", {
        description: error?.message || "Please try again.",
      })
    } finally {
      setDeleting(false)
    }
  }

  /* --------------------------------------------------
     DERIVED DATA
  -------------------------------------------------- */

  const enriched = useMemo(
    () =>
      bills.map((bill) => {
        const due = num(bill.amount_due)
        return {
          ...bill,
          total: num(bill.grand_total),
          due,
          status: getStatusKey(bill),
          overdue: due > 0 && Boolean(bill.due_date) && bill.due_date < today,
        }
      }),
    [bills, today]
  )

  const summary = useMemo(() => {
    const result = {
      count: enriched.length,
      billed: 0,
      due: 0,
      dueCount: 0,
      overdueAmount: 0,
      overdueCount: 0,
      paid: 0,
      partial: 0,
      unpaid: 0,
    }

    enriched.forEach((bill) => {
      result.billed += bill.total
      result.due += bill.due
      result[bill.status] += 1
      if (bill.due > 0) result.dueCount += 1
      if (bill.overdue) {
        result.overdueAmount += bill.due
        result.overdueCount += 1
      }
    })

    result.collected = Math.max(0, result.billed - result.due)
    return result
  }, [enriched])

  const chipCounts = {
    all: summary.count,
    paid: summary.paid,
    partial: summary.partial,
    unpaid: summary.unpaid,
    overdue: summary.overdueCount,
    adjusted: enriched.filter(b => num(b.advance_adjusted) > 0).length,
  }

  const filteredBills = useMemo(() => {
    const query = search.trim().toLowerCase()

    const list = enriched.filter((bill) => {
      const matchesSearch =
        !query ||
        bill.bill_number?.toLowerCase().includes(query) ||
        bill.customers?.name?.toLowerCase().includes(query) ||
        bill.customers?.mobile?.toLowerCase().includes(query)

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "overdue" ? bill.overdue : statusFilter === "adjusted" ? num(bill.advance_adjusted) > 0 : bill.status === statusFilter)

      return matchesSearch && matchesStatus
    })

    if (sortBy === "oldest") list.reverse()
    if (sortBy === "amount") list.sort((a, b) => b.total - a.total)
    if (sortBy === "due") list.sort((a, b) => b.due - a.due)

    return list
  }, [enriched, search, statusFilter, sortBy])

  useEffect(() => {
    setPage(1)
  }, [search, statusFilter, sortBy, range.from, range.to, shopId])

  const totalPages = Math.max(1, Math.ceil(filteredBills.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pageStart = (safePage - 1) * PAGE_SIZE
  const pageBills = filteredBills.slice(pageStart, pageStart + PAGE_SIZE)

  const showingFrom = filteredBills.length === 0 ? 0 : pageStart + 1
  const showingTo = Math.min(pageStart + PAGE_SIZE, filteredBills.length)

  const paginationItems = useMemo(() => {
    if (totalPages <= 5) return Array.from({ length: totalPages }, (_, i) => i + 1)
    if (safePage <= 3) return [1, 2, 3, "ellipsis-end", totalPages]
    if (safePage >= totalPages - 2) {
      return [1, "ellipsis-start", totalPages - 2, totalPages - 1, totalPages]
    }
    return [1, "ellipsis-start", safePage - 1, safePage, safePage + 1, "ellipsis-end", totalPages]
  }, [safePage, totalPages])

  const hasActiveFilters = Boolean(search.trim()) || statusFilter !== "all"

  const clearFilters = () => {
    setSearch("")
    setStatusFilter("all")
  }

  const handleExportPDF = async () => {
    if (exportLock.current) return
    exportLock.current = true
    setExporting("pdf")
    try {
      await new Promise(resolve => setTimeout(resolve, 80))
      await generateBillsStatementPDF(filteredBills, currentShop, periodLabel)
      toast.success("Bills PDF exported")
    } catch (error) {
      toast.error("Could not export PDF", { description: error?.message })
    } finally {
      exportLock.current = false
      setExporting("")
    }
  }

  const handleExportCSV = async () => {
    if (exportLock.current) return
    exportLock.current = true
    setExporting("csv")
    try {
      await new Promise(resolve => setTimeout(resolve, 80))
      exportBillsCSV(filteredBills, currentShop?.name)
      toast.success("Bills CSV exported")
    } catch (error) {
      toast.error("Could not export CSV", { description: error?.message })
    } finally {
      exportLock.current = false
      setExporting("")
    }
  }

  /* --------------------------------------------------
     EMPTY / LOADING STATES
  -------------------------------------------------- */

  if (!currentShop) {
    return (
      <div
        ref={rootRef}
        className="flex min-h-[240px] items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white p-8 text-center"
      >
        <div className="max-w-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <FileText className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="mt-2 text-lg font-bold text-slate-900">No workspace selected</h2>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            Select or create a workspace to view and manage its bills.
          </p>
          <DashButton asChild className="mt-3">
            <Link to="/settings">Open workspace settings</Link>
          </DashButton>
        </div>
      </div>
    )
  }

  if (loading) return <PageSkeleton />

  /* --------------------------------------------------
     MAIN UI
  -------------------------------------------------- */

  return (
    <div
      ref={rootRef}
      className="khaatapro-dashboard bills-page min-h-full w-full min-w-0 space-y-3 sm:space-y-4 rounded-xl bg-[#f5f6f3] px-2.5 py-3 text-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:px-3 sm:py-5 xl:px-6"
    >
      <style>{`
        /* Same design system as Dashboard */
        .khaatapro-dashboard .kp-panel, .khaatapro-dashboard .kp-summary { box-shadow: 0 2px 5px rgba(15,23,42,.035), 0 8px 24px rgba(15,23,42,.025); }
        .khaatapro-dashboard .kp-summary h3 { font-size: clamp(18px, 2.2vw, 30px); }
        .khaatapro-dashboard .kp-summary { transition: border-color .18s ease, box-shadow .18s ease; }
        @media (hover:hover) { .khaatapro-dashboard .kp-summary:hover { border-color: #94a3b8; box-shadow: 0 6px 20px rgba(15,23,42,.07); } }
        .khaatapro-dashboard button:active, .khaatapro-dashboard a:active { opacity: .85; }
        html.dark .khaatapro-dashboard .kp-panel, html.dark .khaatapro-dashboard .kp-summary { box-shadow: none; }
        @media (prefers-reduced-motion: reduce) { .khaatapro-dashboard * { transition: none !important; } }

        .khaatapro-dashboard { overflow-wrap: anywhere; }
        .khaatapro-dashboard button, .khaatapro-dashboard a { -webkit-tap-highlight-color: transparent; }
        .khaatapro-dashboard input[type="date"] { min-width: 0; max-width: 100%; }
        html.dark .khaatapro-dashboard [class~="border-slate-200"] { border-color: #334155 !important; }
        html.dark .khaatapro-dashboard [class*="text-[#0f172a]"] { color: #e2e8f0 !important; }
        html.dark .khaatapro-dashboard [class*="bg-[#f1f5f9]"] { background-color: #1e293b !important; }
        html.dark .khaatapro-dashboard [class~="bg-white"] { background-color: #111827 !important; }
        html.dark .khaatapro-dashboard [class*="hover:bg-white"]:hover { background-color: #1e293b !important; }
        html.dark .khaatapro-dashboard [class*="hover:bg-slate-50"]:hover,
        html.dark .khaatapro-dashboard [class*="hover:bg-emerald-50"]:hover,
        html.dark .khaatapro-dashboard [class*="hover:bg-blue-50"]:hover,
        html.dark .khaatapro-dashboard [class*="hover:bg-amber-50"]:hover,
        html.dark .khaatapro-dashboard [class*="hover:bg-rose-50"]:hover { background-color: #1e293b !important; }
        html.dark .khaatapro-dashboard [class*="border-white"],
        html.dark .khaatapro-dashboard [class*="border-slate-100"],
        html.dark .khaatapro-dashboard [class*="border-slate-200"] { border-color: #334155 !important; }
        html.dark .khaatapro-dashboard [class~="text-slate-900"],
        html.dark .khaatapro-dashboard [class~="text-slate-800"],
        html.dark .khaatapro-dashboard [class~="text-slate-700"],
        html.dark .khaatapro-dashboard [class~="text-slate-600"],
        html.dark .khaatapro-dashboard [class*="text-[#0f172a]"] { color: #e2e8f0 !important; }
        html.dark .khaatapro-dashboard [class~="text-slate-500"],
        html.dark .khaatapro-dashboard [class~="text-slate-400"] { color: #94a3b8 !important; }
        html.dark .khaatapro-dashboard [class*="bg-[#f5f6f3]"] { background-color: #020617 !important; }
        html.dark .khaatapro-dashboard [class*="bg-slate-50"] { background-color: #0f172a !important; }
        html.dark .khaatapro-dashboard [class*="bg-slate-100"] { background-color: #1e293b !important; }

        .khaatapro-dashboard { font-family: inherit; background: #f5f6f3; }
        .khaatapro-dashboard .kp-panel, .khaatapro-dashboard .kp-summary { border-color: #e5e7e1; box-shadow: none; }
        html.dark .khaatapro-dashboard { background: #09090b !important; }
        html.dark .khaatapro-dashboard .kp-panel, html.dark .khaatapro-dashboard .kp-summary, html.dark .khaatapro-dashboard [class~="bg-white"] { background: #151519 !important; border-color: #29292f !important; }

        .khaatapro-dashboard .kp-panel, .khaatapro-dashboard .kp-summary { border-radius: 14px; padding: 0; gap: 0; box-shadow: none; min-width: 0; }
        .khaatapro-dashboard button { min-height: 36px; }
        @media (max-width: 767px) { .khaatapro-dashboard button { min-height: 44px; } }

        .khaatapro-dashboard { font-feature-settings: "tnum"; }
        .khaatapro-dashboard .kp-panel, .khaatapro-dashboard .kp-summary { border-radius: 12px; border-color: #e2e5e0; }

        .khaatapro-dashboard .kp-strip { border:1px solid #e5e7eb; border-radius: 24px; background:#fff; overflow:hidden; gap:0; box-shadow:0 1px 2px #0f172a06; }
        .khaatapro-dashboard .kp-strip-item { padding:12px 16px; border-bottom:1px solid #f0f1f3; }
        .khaatapro-dashboard .kp-strip-line { display:flex; align-items:center; gap:9px; min-height:28px; flex-wrap:wrap; }
        .khaatapro-dashboard .kp-strip-label { font-size:13px; font-weight:500; color:#374151; flex:1; min-width:0; overflow-wrap:anywhere; }
        .khaatapro-dashboard .kp-strip-value { font-size:14px; font-weight:650; color:#111827; font-variant-numeric:tabular-nums; overflow-wrap:anywhere; margin-left:auto; }
        .khaatapro-dashboard .kp-strip-detail { padding-left:27px; }
        .khaatapro-dashboard .kp-strip:not(.kp-strip-metrics) > :nth-child(odd) { border-right:1px solid #f0f1f3; }
        .khaatapro-dashboard .kp-strip > :nth-last-child(-n+2) { border-bottom:0; }
        @media(min-width:1536px) { .khaatapro-dashboard .kp-strip:not(.kp-strip-metrics) > * { border-bottom:0; border-right:1px solid #f0f1f3; } .khaatapro-dashboard .kp-strip:not(.kp-strip-metrics) > :last-child { border-right:0; } }
        @media(max-width:639px) { .khaatapro-dashboard .kp-strip { border-radius:18px; } .khaatapro-dashboard .kp-strip-item { padding:10px; } .khaatapro-dashboard .kp-strip-financial .kp-strip-value { flex-basis:100%; padding-left:27px; margin:0; } .khaatapro-dashboard .kp-strip-label { font-size:12px; } }
        html.dark .khaatapro-dashboard .kp-strip { background:#151519; border-color:#303038; box-shadow:none; }
        html.dark .khaatapro-dashboard .kp-strip > * { border-color:#303038 !important; }
        html.dark .khaatapro-dashboard .kp-strip-label { color:#cbd5e1; }
        html.dark .khaatapro-dashboard .kp-strip-value { color:#f8fafc; }

        .khaatapro-dashboard { font-variant-numeric: tabular-nums; --kp-divider:#e9ebe7; }
        .khaatapro-dashboard .kp-panel { border-radius:16px; }
        .khaatapro-dashboard .kp-strip { border-radius:22px; }
        .khaatapro-dashboard .kp-strip-item { padding:12px 15px; }
        .khaatapro-dashboard .kp-strip-line { display:grid; grid-template-columns:20px minmax(0,1fr) auto; gap:8px; align-items:center; }
        .khaatapro-dashboard .kp-strip-label { font-size:13px; line-height:1.4; font-weight:500; }
        .khaatapro-dashboard .kp-strip-value { font-size:15px; line-height:1.35; font-weight:650; letter-spacing:-.025em; max-width:100%; overflow-wrap:anywhere; text-align:right; }
        .khaatapro-dashboard .kp-strip-financial .kp-strip-line { grid-template-columns:20px minmax(0,1fr); }
        .khaatapro-dashboard .kp-strip-financial .kp-strip-value { grid-column:1/-1; margin:0; padding:0; text-align:left; font-size:clamp(17px,1.65vw,24px); }
        .khaatapro-dashboard .kp-strip-financial .kp-strip-detail { padding:0; }
        .khaatapro-dashboard .kp-button { min-height:44px; line-height:1.3; padding-block:9px; box-shadow:none; text-align:center; }
        .khaatapro-dashboard .kp-button svg, .khaatapro-dashboard .kp-icon-button svg { flex-shrink:0; }
        .khaatapro-dashboard .kp-button:focus-visible { outline:2px solid #718c43; outline-offset:-3px; }
        html.dark .khaatapro-dashboard { --kp-divider:#303038; }
        html.dark .khaatapro-dashboard .kp-strip-financial .text-emerald-700 { color:#6ee7b7; }
        html.dark .khaatapro-dashboard .kp-strip-financial .text-amber-700 { color:#fcd34d; }
        html.dark .khaatapro-dashboard .kp-strip-financial .text-pink-700 { color:#fda4af; }
        @media(max-width:639px) {
          .khaatapro-dashboard .kp-strip { border-radius:16px; }
          .khaatapro-dashboard .kp-strip-item { padding:10px; }
          .khaatapro-dashboard .kp-strip-financial .kp-strip-value { font-size:clamp(14px,4.2vw,19px); }
          .khaatapro-dashboard .kp-strip-label { font-size:12px; }
          .khaatapro-dashboard .kp-button { width:100%; }
        }
        @media(min-width:1536px) {
          .khaatapro-dashboard .kp-strip-financial .kp-strip-line { grid-template-columns:20px minmax(0,1fr); }
        }

        .khaatapro-dashboard .kp-strip-financial { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); }
        @media(min-width:1280px) {
          .khaatapro-dashboard .kp-strip-financial { grid-template-columns:repeat(4,minmax(0,1fr)); }
          .khaatapro-dashboard .kp-strip-financial > * { border-bottom:0; border-right:1px solid var(--kp-divider); }
          .khaatapro-dashboard .kp-strip-financial > :last-child { border-right:0; }
        }

        .khaatapro-dashboard button, .khaatapro-dashboard a { cursor:pointer; }
        .khaatapro-dashboard button:disabled { cursor:not-allowed; }
        .bills-page .invoice-table {min-width: 960px; font-size:12px; border-collapse:collapse; white-space:nowrap;}
        .bills-page .invoice-table th {font-size:10px; text-transform:uppercase; letter-spacing:.035em; color:#64748b; background:#f5f6f3; padding:12px 10px; text-align:left;}
        .bills-page .invoice-table th.text-right {text-align:right;}
        .bills-page .invoice-table td {padding:10px; border-bottom:1px solid #edf0eb;}
        .bills-page .invoice-table tbody tr:hover {background:#f7f9f6;}
        .bills-page .invoice-number {background:#f1f3f0; padding:4px 7px; border-radius:6px; font-weight:600;}
        .bills-page .invoice-action {display:inline-flex; align-items:center; justify-content:center; width:32px; height:32px; min-height:32px; border-radius:999px; color:#365b42;}
        .bills-page .invoice-action:hover {background:#eaf1e9;}
        .bills-page .invoice-selected {background:#365b42!important;color:white!important;}
        .bills-page button {border-radius:999px;box-shadow:none;}
        html.dark .bills-page .invoice-table th, html.dark .bills-page .invoice-number {background:#222329;color:#cbd5e1;}
        html.dark .bills-page .invoice-table td {border-color:#303038;}
        html.dark .bills-page .invoice-table tbody tr:hover {background:#202126;}
        html.dark .bills-page .invoice-action {color:#a7d3b2;}
        html.dark .bills-page .invoice-action:hover {background:#303038;}
        html.dark .bills-page .text-emerald-700 {color:#86d6a4;}
        html.dark .bills-page .text-rose-600 {color:#fda4af;}
        .bills-page .invoice-table {min-width:1100px;font-size:13px;}
        .bills-page .invoice-table th {background:#fafbf9;font-size:11px;padding:13px 12px;border-bottom:1px solid #e5e7e1;}
        .bills-page .invoice-table td {padding:12px;vertical-align:middle;}
        .bills-page .invoice-table tbody tr:nth-child(even) {background:#f8faf8;}
        .bills-page .invoice-table tbody tr:hover {background:#eff5ef;}
        .bills-page .invoice-customer {min-width:190px;max-width:240px;position:sticky;left:0;z-index:1;background:#fff;box-shadow:1px 0 #e9ebe7;}
        .bills-page th.invoice-customer {background:#fafbf9;}
        .bills-page tr:nth-child(even) td.invoice-customer {background:#f8faf8;}
        .bills-page .invoice-action {border:1px solid #e1e9e1;width:34px;height:34px;min-height:34px;flex-shrink:0;}
        .bills-page .invoice-action:focus-visible {outline:2px solid #365b42;outline-offset:2px;}
        .bills-page .invoice-toolbar .kp-icon-button {width:40px;height:40px;min-height:40px;color:#365b42;}
        .bills-page .invoice-toolbar .invoice-selected {color:white!important;}
        .bills-page .invoice-filter-active {border-color:#a8c9b1;background:#edf6ef;color:#365b42;}
        html.dark .bills-page .invoice-table tbody tr:nth-child(even),html.dark .bills-page tr:nth-child(even) td.invoice-customer {background:#1b1c20;}
        html.dark .bills-page .invoice-customer,html.dark .bills-page th.invoice-customer {background:#151519;box-shadow:1px 0 #303038;}
        html.dark .bills-page .invoice-action {border-color:#303038;}
        html.dark .bills-page .invoice-filter-active {background:#203a2b;color:#a7d3b2;border-color:#365b42;}
        @media(max-width:639px){.bills-page .invoice-customer{position:static;min-width:160px;}.bills-page .invoice-toolbar .kp-button{width:auto;}}
      
        .bills-page .invoice-more {display:flex;justify-content:flex-end;flex-shrink:0;min-width:72px;}
        .bills-page .invoice-action.invoice-trash {width:auto;min-width:72px;padding:0 9px;gap:5px;color:#b04444;background:#fff3f2;border-color:#f1ceca;font-size:11px;font-weight:600;}
        .bills-page .invoice-action.invoice-trash:hover {background:#ffe4e1;}
        .bills-page .mobile-bills {padding:10px;}
        .bills-page .mobile-bill {border:1px solid #e2e5e0;border-radius:16px;background:#fff;margin-bottom:10px;min-width:0;}
        .bills-page .mobile-bill:last-child {margin-bottom:0;}
        .bills-page .mobile-finance {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1px;background:#e7ebe5;border:1px solid #e7ebe5;border-radius:12px;overflow:hidden;}
        .bills-page .mobile-finance>div {padding:10px;background:#f8faf7;min-width:0;}
        .bills-page .mobile-dates {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;font-size:12px;}
        .bills-page .mobile-dates span,.bills-page .mobile-dates small {display:block;font-size:11px;color:#64748b;}
        .bills-page .mobile-dates strong {display:block;font-weight:600;margin-top:3px;}
        .bills-page .mobile-actions {display:flex;flex-wrap:wrap;align-items:center;gap:6px;border-top:1px solid #e7ebe5;padding-top:10px;}
        .bills-page .mobile-actions .invoice-action {height:40px;min-height:40px;width:40px;}
        .bills-page .mobile-actions .mobile-view {flex:1;min-width:90px;width:auto;gap:6px;font-size:12px;font-weight:600;}
        .bills-page .mobile-actions .invoice-trash {width:auto;min-width:72px;}
        html.dark .bills-page .mobile-bill {background:#151519;border-color:#303038;}
        html.dark .bills-page .mobile-finance {background:#303038;border-color:#303038;}
        html.dark .bills-page .mobile-finance>div {background:#202126;}
        html.dark .bills-page .mobile-actions {border-color:#303038;}
        html.dark .bills-page .invoice-action.invoice-trash {background:#351e22;color:#fda4af;border-color:#63363c;}
        @media(max-width:639px){.bills-page .mobile-bills{padding:7px}.bills-page .mobile-bill{padding:10px}.bills-page .mobile-actions .invoice-more{min-width:72px}.bills-page .mobile-actions .invoice-action{min-height:44px;height:44px}.bills-page .mobile-finance>div{padding:9px}}

        .bills-page .invoice-table tbody tr:hover > td, .bills-page .invoice-table tbody tr:focus-within > td {background:#eff5ef !important;}
        html.dark .bills-page .invoice-table tbody tr:hover > td, html.dark .bills-page .invoice-table tbody tr:focus-within > td {background:#252e28 !important;}
        .bills-page .invoice-number {display:inline-block;text-decoration:none;text-underline-offset:3px;}
        .bills-page .invoice-number:hover,.bills-page .invoice-number:focus-visible {text-decoration:underline;color:#365b42;}
        html.dark .bills-page .invoice-number:hover,html.dark .bills-page .customer-profile-link:hover {color:#a7d3b2;}

.bills-page .invoice-single-line{display:flex;flex-wrap:nowrap;align-items:center;gap:6px;padding:10px;min-width:0;overflow-x:auto;scrollbar-width:thin;}
.bills-page .invoice-chips{display:flex;align-items:center;gap:5px;flex:1 1 300px;min-width:100px;overflow-x:auto;scrollbar-width:none;scroll-behavior:smooth;}
.bills-page .invoice-chips button{height:34px;min-height:34px;padding:0 10px;font-size:12px;gap:5px;flex-shrink:0;}
.bills-page .invoice-tools{display:flex;align-items:center;gap:5px;flex:none;white-space:nowrap;}
.bills-page .invoice-tool{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;min-height:34px;flex:none;border:1px solid #e2e5e0;border-radius:999px;background:white;color:#365b42;}
.bills-page .invoice-tool:hover{background:#edf4ef;}
.bills-page .invoice-view-switch{display:flex;gap:2px;border:1px solid #e2e5e0;border-radius:999px;padding:2px;}
.bills-page .invoice-view-switch .invoice-tool{border:0;width:30px;height:30px;min-height:30px;}
.bills-page .invoice-new{display:inline-flex;align-items:center;gap:5px;flex:none;background:#197344;color:white;border-radius:999px;padding:0 14px;height:36px;font-size:13px;font-weight:600;}
.bills-page .invoice-expanded{display:flex;align-items:center;gap:8px;padding:8px 12px;border-top:1px solid var(--kp-divider);}
html.dark .bills-page .invoice-tool{background:#151519;border-color:#303038;color:#a7d4b5;}html.dark .bills-page .invoice-view-switch{border-color:#303038;}
@media(max-width:767px){.bills-page .invoice-chips{flex:0 0 auto;max-width:none;}.bills-page .invoice-tool,.bills-page .invoice-chips button{min-height:40px;height:40px;}.bills-page .invoice-tool{width:40px;}.bills-page .invoice-single-line{padding:8px;}.bills-page .invoice-new{height:40px;}}


.bills-page .customer-profile-link,.bills-page .customer-profile-link:hover,.bills-page .customer-profile-link:focus-visible {text-decoration:none!important;}
.bills-page .invoice-single-line {gap:8px;padding:12px;}
.bills-page .invoice-chips button {height:42px;min-height:42px;padding:0 14px;font-size:13px;}
.bills-page .invoice-tool {width:42px;height:42px;min-height:42px;}
.bills-page .invoice-tool svg {width:18px;height:18px;}
.bills-page .invoice-view-switch .invoice-tool {width:38px;height:38px;min-height:38px;}
.bills-page .invoice-new {background:#607b36;color:#fff;height:44px;padding:0 17px;white-space:nowrap;font-size:13px;}
.bills-page .invoice-new:hover {background:#4c632a;}
.bills-page .mobile-invoice-line {display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 12px;border:1px solid var(--kp-divider);border-radius:10px;font-size:12px;}
.bills-page .mobile-invoice-line span {color:#64748b;}
.bills-page .mobile-invoice-line a {font-weight:650;overflow-wrap:anywhere;text-align:right;}
.bills-page .mobile-bill {padding:14px;border-radius:16px;}
.bills-page .mobile-finance>div {padding:12px;}
.bills-page .mobile-finance>div p:last-child {font-size:16px;line-height:1.35;}
.bills-page .mobile-actions .invoice-more {min-width:44px;}
.bills-page .mobile-actions .invoice-action {min-height:44px;height:44px;width:44px;}
.bills-page .mobile-actions .mobile-view {width:auto;}
.bills-page .mobile-actions .invoice-trash {width:auto;}
html.dark .bills-page .mobile-invoice-line span {color:#94a3b8;}
@media(max-width:767px){
.bills-page .invoice-single-line {display:grid;grid-template-columns:minmax(0,1fr) 42px;gap:8px;overflow:visible;padding:10px;}
.bills-page .invoice-chips {width:100%;min-width:0;max-width:100%;}
.bills-page .invoice-tools {grid-column:1/-1;display:flex;flex-wrap:wrap;gap:7px;white-space:normal;}
.bills-page .invoice-new {margin-left:auto;}
.bills-page .invoice-expanded {flex-wrap:wrap;}
.bills-page .invoice-expanded input {min-width:0;flex:1;}
.bills-page .mobile-bills {padding:10px;background:#f5f6f3;}
.bills-page .mobile-bill {margin-bottom:12px;}
html.dark .bills-page .mobile-bills {background:#09090b;}
}

`}</style>

      {/* PAGE HEADER */}
      <header className="flex min-w-0 flex-col justify-between gap-3 px-1 py-2 sm:py-2 xl:flex-row xl:items-center">
        <div className="min-w-0">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Link to="/" className="hover:text-slate-700">
              Dashboard
            </Link>
            <ChevronRight className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>Bills</span>
          </nav>

          <h1 className="mt-1 break-words text-lg font-semibold tracking-tight text-[#0f172a] sm:text-xl">
            Bills
          </h1>

          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs sm:text-sm text-slate-600">
            <span>
              Track invoices, payments and pending balances. Showing{" "}
              <strong className="font-semibold text-slate-800">{periodLabel}</strong>.
            </span>
            {lastUpdated && (
              <span className="flex items-center gap-1.5 text-xs text-slate-500" aria-live="polite">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${refreshing ? "animate-pulse bg-amber-500" : "bg-emerald-500"}`}
                  aria-hidden="true"
                />
                {refreshing ? "Updating…" : `Updated ${lastUpdated.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`}
              </span>
            )}
          </p>
        </div>

        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          <div ref={periodRef} className="relative col-span-2 w-full sm:col-span-1 sm:w-auto">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={periodOpen}
              onClick={() => setPeriodOpen((open) => !open)}
              className={cn(BTN, "w-full justify-start sm:w-auto sm:max-w-[270px]")}
            >
              <CalendarDays className="h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
              <span className="truncate">{periodLabel}</span>
              <ChevronDown
                className={`ml-auto h-4 w-4 shrink-0 text-slate-500 transition-transform ${periodOpen ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>

            {periodOpen && (
              <>
                <div
                  className="fixed inset-0 z-40 cursor-pointer bg-slate-900/35 lg:hidden"
                  onClick={() => setPeriodOpen(false)}
                  aria-hidden="true"
                />
                <div
                  role="menu"
                  aria-label="Choose period"
                  className="fixed inset-x-3 bottom-3 z-50 mx-auto max-h-[min(82dvh,620px)] w-auto max-w-[520px] overflow-y-auto overscroll-contain rounded-xl border border-slate-100 bg-white p-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-sm lg:absolute lg:inset-x-auto lg:bottom-auto lg:right-0 lg:top-[calc(100%+8px)] lg:z-30 lg:max-h-[min(80vh,620px)] lg:w-[320px] lg:max-w-[calc(100vw-2rem)] lg:overflow-y-auto lg:pb-2"
                >
                  {[...PRESETS, { mode: "overall", label: "Overall (all time)" }].map((option) => {
                    const active = period.mode === option.mode
                    return (
                      <button
                        key={option.mode}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        onClick={() => choosePeriod(option.mode)}
                        className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${FOCUS_RING} ${
                          active
                            ? "bg-slate-100 font-semibold text-slate-900"
                            : "text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {option.label}
                        {active && <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                      </button>
                    )
                  })}

                  <div className="mt-2 border-t border-[#eeecf5] px-1 pb-1 pt-3">
                    <p
                      className={`mb-2 px-2 text-xs font-semibold ${
                        period.mode === "custom" ? "text-slate-800" : "text-slate-500"
                      }`}
                    >
                      Pick dates
                    </p>

                    <div className="grid grid-cols-2 gap-2 px-1">
                      <label className="block">
                        <span className="mb-1 block text-[11px] font-medium text-slate-500">From</span>
                        <input
                          type="date"
                          value={range.from || ""}
                          max={range.to || today}
                          onChange={(e) => changeCustomDate("from", e.target.value)}
                          className={`h-9 w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 ${FOCUS_RING}`}
                        />
                      </label>

                      <label className="block">
                        <span className="mb-1 block text-[11px] font-medium text-slate-500">To</span>
                        <input
                          type="date"
                          value={range.to || ""}
                          min={range.from || undefined}
                          max={today}
                          onChange={(e) => changeCustomDate("to", e.target.value)}
                          className={`h-9 w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 ${FOCUS_RING}`}
                        />
                      </label>
                    </div>

                    <p className="mt-3 px-2 text-[11px] leading-4 text-slate-500">
                      Totals reflect bills dated within the selected period.
                    </p>

                    <DashButton type="button" onClick={() => setPeriodOpen(false)} className="mt-3 w-full">
                      Done
                    </DashButton>
                  </div>
                </div>
              </>
            )}
          </div>

          <DashButton
            type="button"
            onClick={() => loadBills(true)}
            disabled={refreshing}
            aria-label={refreshing ? "Refreshing bills" : "Refresh bills"}
            title={refreshing ? "Refreshing bills" : "Refresh bills"}
          >
            <RefreshCw className={`h-4 w-4 shrink-0 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>{refreshing ? "Refreshing…" : "Refresh"}</span>
          </DashButton>

          <DashButton asChild className="!border-[#607b36] !bg-[#607b36] !text-white hover:!bg-[#4c632a]">
            <Link to="/bills/new">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create bill
            </Link>
          </DashButton>
        </div>
      </header>

      {/* ERROR */}
      {loadError && (
        <div
          role="alert"
          className="flex flex-col items-stretch justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 sm:flex-row sm:items-center"
        >
          <div className="flex min-w-0 items-start gap-2 text-sm text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Could not load your bills. Check your connection and try again.
              <span className="ml-1 text-xs text-rose-500">({loadError})</span>
            </span>
          </div>

          <DashButton type="button" onClick={() => loadBills(true)} className="w-full shrink-0 sm:w-auto">
            Try again
          </DashButton>
        </div>
      )}

      {/* SUMMARY */}
      {showSummary && <section aria-label="Bills summary" className="kp-strip kp-strip-financial grid grid-cols-2 2xl:grid-cols-4">
        <SummaryCard
          label="Total bills"
          value={summary.count.toLocaleString("en-IN")}
          detail={`${summary.paid} paid · ${summary.partial} partial · ${summary.unpaid} unpaid`}
          icon={FileText}
          tone="purple"
        />
        <SummaryCard
          label="Total billed"
          value={formatCurrency(summary.billed)}
          detail={`${formatCurrency(summary.collected)} collected`}
          icon={Receipt}
          tone="blue"
        />
        <SummaryCard
          label="Outstanding"
          value={formatCurrency(summary.due)}
          detail={`${summary.dueCount} ${summary.dueCount === 1 ? "bill" : "bills"} with dues`}
          icon={IndianRupee}
          tone="amber"
        />
        <SummaryCard
          label="Overdue"
          value={formatCurrency(summary.overdueAmount)}
          detail={`${summary.overdueCount} ${summary.overdueCount === 1 ? "bill" : "bills"} past due date`}
          icon={Clock3}
          tone="pink"
        />
      </section>}

      {/* BILLS LIST */}
      <Card className={cn(cardClass)}>
        <div className="invoice-bar-shell border-b border-slate-200">
          <div className="invoice-toolbar invoice-single-line" role="group" aria-label="Invoice controls">
            <div className="invoice-chips" role="group" aria-label="Payment status">
            {STATUS_FILTERS.map((filter) => {
              const active = statusFilter === filter.key
              return (
                <button
                  key={filter.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter(filter.key)}
                  className={cn(
                    "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full border px-4 text-[13px] font-semibold leading-none whitespace-nowrap transition-all",
                    FOCUS_RING,
                    active
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                  )}
                >
                  {filter.label}
                  <span
                    className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold tabular-nums ${
                      active ? "bg-white text-slate-800" : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {chipCounts[filter.key]}
                  </span>
                </button>
              )
            })}
            </div>
            <button type="button" className="invoice-tool" title="More status filters" aria-label="Scroll status filters" onClick={e=>{const el=e.currentTarget.previousElementSibling;el.scrollLeft=el.scrollLeft+el.clientWidth>=el.scrollWidth-2?0:el.scrollLeft+140}}><ChevronRight size={16}/></button>
            <div className="invoice-tools">
              <button type="button" className={cn("invoice-tool",searchOpen && "invoice-selected")} title="Search bills" aria-label="Search bills" aria-expanded={searchOpen} onClick={()=>{setSearchOpen(v=>!v);setSortOpen(false);setExportOpen(false);setShowColumns(false)}}><Search size={16}/></button>
              <button type="button" className={cn("invoice-tool",showSummary && "invoice-selected")} title="Toggle summary" aria-label="Toggle summary" aria-pressed={showSummary} onClick={()=>setShowSummary(v=>!v)}><BarChart3 size={16}/></button>
              <button type="button" className={cn("invoice-tool",sortOpen && "invoice-selected")} title="Sort bills" aria-label="Sort bills" aria-expanded={sortOpen} onClick={()=>{setSortOpen(v=>!v);setSearchOpen(false);setExportOpen(false);setShowColumns(false)}}><SlidersHorizontal size={16}/></button>
              <button type="button" className={cn("invoice-tool",showColumns && "invoice-selected")} title="Customize columns" aria-label="Customize columns" aria-expanded={showColumns} onClick={()=>{setShowColumns(v=>!v);setSearchOpen(false);setSortOpen(false);setExportOpen(false)}}><Columns3 size={16}/></button>
              <button type="button" className={cn("invoice-tool",exportOpen && "invoice-selected")} title="Export bills" aria-label="Export bills" aria-expanded={exportOpen} onClick={()=>{setExportOpen(v=>!v);setSearchOpen(false);setSortOpen(false);setShowColumns(false)}}>{exporting?<RefreshCw size={16} className="animate-spin"/>:<FileDown size={16}/>}</button>
              <div className="invoice-view-switch" role="group" aria-label="Invoice view">
                <button type="button" className={cn("invoice-tool",view==='table' && 'invoice-selected')} title="Table view" aria-label="Table view" aria-pressed={view==='table'} onClick={()=>setView('table')}><List size={16}/></button>
                <button type="button" className={cn("invoice-tool",view==='cards' && 'invoice-selected')} title="Card view" aria-label="Card view" aria-pressed={view==='cards'} onClick={()=>setView('cards')}><LayoutGrid size={16}/></button>
                <button type="button" className={cn("invoice-tool",view==='auto' && 'invoice-selected')} title="Automatic view" aria-label="Automatic view" aria-pressed={view==='auto'} onClick={()=>setView('auto')}><Receipt size={16}/></button>
              </div>
              <Link className="invoice-new" to="/bills/new"><Plus size={18}/> New bill</Link>
            </div>
          </div>
          {searchOpen && <div className="invoice-expanded"><Input autoFocus value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search customer, mobile or bill no." aria-label="Search bills" className="h-10 rounded-full"/><button type="button" className="invoice-tool" title="Clear search" aria-label="Clear search" onClick={()=>{setSearch("");setSearchOpen(false)}}><X size={16}/></button></div>}
          {sortOpen && <div className="invoice-expanded"><label className="text-xs font-medium" htmlFor="invoice-sort">Sort by</label><select id="invoice-sort" value={sortBy} onChange={e=>{setSortBy(e.target.value);setSortOpen(false)}} className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm"><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="amount">Highest amount</option><option value="due">Highest due</option></select></div>}
          {exportOpen && <div className="invoice-expanded"><DashButton small onClick={handleExportPDF} disabled={!filteredBills.length || !!exporting}>{exporting==='pdf'?<RefreshCw size={16} className="animate-spin"/>:<FileDown size={16}/>} {exporting==='pdf'?'Exporting…':'Export PDF'}</DashButton><DashButton small onClick={handleExportCSV} disabled={!filteredBills.length || !!exporting}>{exporting==='csv'?<RefreshCw size={16} className="animate-spin"/>:<FileSpreadsheet size={16}/>} {exporting==='csv'?'Exporting…':'Export CSV'}</DashButton></div>}
          {showColumns && <div className="flex flex-wrap gap-3 w-full p-2 text-xs">{Object.entries(columns).map(([key,value])=><label key={key} className="flex items-center gap-2 capitalize"><input type="checkbox" checked={value} onChange={e=>setColumns(c=>({...c,[key]:e.target.checked}))}/>{key}</label>)}</div>}
          <span className="sr-only" aria-live="polite">{filteredBills.length} matching bills</span>
        </div>

        {/* Empty states */}
        {filteredBills.length === 0 ? (
          <div className="flex min-h-[280px] flex-col items-center justify-center px-5 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-slate-50 text-slate-600">
              <FileText className="h-7 w-7" aria-hidden="true" />
            </div>

            <h3 className="mt-4 text-sm font-bold text-slate-900">
              {enriched.length === 0
                ? period.mode === "overall"
                  ? "No bills yet"
                  : "No bills in this period"
                : "No matching bills"}
            </h3>

            <p className="mt-1 max-w-xs text-xs leading-5 text-slate-500">
              {enriched.length === 0
                ? period.mode === "overall"
                  ? "Create your first bill and it will show up here."
                  : "Try another date range, or create a new bill."
                : "Try a different search or status filter."}
            </p>

            {hasActiveFilters && enriched.length > 0 ? (
              <DashButton type="button" onClick={clearFilters} className="mt-4">
                Clear filters
              </DashButton>
            ) : (
              <DashButton asChild className="mt-4">
                <Link to="/bills/new">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create bill
                </Link>
              </DashButton>
            )}
          </div>
        ) : (
          <>
            <div className={cn("overflow-x-auto", view === "cards" ? "hidden" : view === "table" ? "block" : "hidden lg:block")}>
              <table className="invoice-table w-full text-left">
                <caption className="sr-only">Bills</caption>
                <thead><tr><th className="invoice-customer">Customer</th><th>Bill no.</th>{columns.date && <th>Date</th>}{columns.due && <th>Due in</th>}<th className="text-right">Amount</th>{columns.paid && <th className="text-right">Paid</th>}{columns.unpaid && <th className="text-right">Unpaid</th>}{columns.adjusted && <th className="text-right">Adjusted</th>}<th>Status</th><th>Actions</th></tr></thead>
                <tbody>{pageBills.map(bill => {
                  const days = bill.due_date ? daysBetween(today, bill.due_date) : null
                  return <tr key={bill.id}>
                    <td className="invoice-customer"><Link className="customer-profile-link flex items-center gap-2.5" to={bill.customers?.id ? `/customers/${bill.customers.id}` : `/bills/${bill.id}`}>
                      <CustomerAvatar name={bill.customers?.name || "Walk-in Customer"} photoUrl={bill.customers?.photo_url} className="h-9 w-9 text-xs" />
                      <div className="min-w-0"><div className="font-semibold text-slate-900 whitespace-normal">{bill.customers?.name || "Walk-in Customer"}</div><div className="mt-0.5 text-[11px] text-slate-500">{bill.customers?.mobile || "No mobile number"}</div></div>
                    </Link></td>
                    <td><Link className="invoice-number" to={`/bills/${bill.id}`}>{bill.bill_number || "—"}</Link></td>
                    {columns.date && <td>{bill.bill_date ? formatDate(bill.bill_date) : "—"}</td>}
                    {columns.due && <td className={bill.overdue ? "text-rose-600" : "text-slate-500"}>{bill.due <= 0 || days === null ? "—" : days < 0 ? `${-days}d overdue` : days === 0 ? "Due today" : `Due in ${days}d`}</td>}
                    <td className="text-right font-semibold text-slate-900">{formatCurrency(bill.total)}</td>
                    {columns.paid && <td className={cn("text-right font-semibold", num(bill.amount_paid) > 0 ? "text-emerald-700" : "text-slate-400")}>{formatCurrency(num(bill.amount_paid))}</td>}
                    {columns.unpaid && <td className={cn("text-right font-semibold", bill.due > 0 ? "text-rose-600" : "text-slate-400")}>{formatCurrency(bill.due)}</td>}
                    {columns.adjusted && <td className="text-right text-slate-500">{formatCurrency(num(bill.advance_adjusted))}</td>}
                    <td><StatusBadge status={bill.status}/></td>
                    <td><div className="flex items-center gap-1" data-row-menu>
                      <Link className="invoice-action" title="View bill" aria-label="View bill" to={`/bills/${bill.id}`}><Eye size={16}/></Link>
                      {bill.due > 0 && <Link className="invoice-action" title="Manage payment in bill details" aria-label="Manage payment in bill details" to={`/bills/${bill.id}`}><IndianRupee size={16}/></Link>}
                      <button className="invoice-action" title="Export bill statement" aria-label="Export bill statement" disabled={!!exporting} onClick={async () => { if(exportLock.current) return; exportLock.current=true; setExporting(bill.id); try { await new Promise(r=>setTimeout(r,80)); await generateBillsStatementPDF([bill],currentShop,periodLabel); toast.success("Bill statement exported") } catch(e){toast.error(e.message || "Export failed")} finally {exportLock.current=false;setExporting("")} }}>{exporting===bill.id ? <RefreshCw size={16} className="animate-spin"/> : <Download size={16}/>}</button>
                      <div className="invoice-more" data-row-menu>{rowMenu === bill.id ? <button type="button" className="invoice-action invoice-trash" title="Move to Trash" aria-label="Move to Trash" onClick={()=>{setDeleteTarget(bill);setRowMenu(null)}}><Trash2 size={15}/><span>Trash</span></button> : <button type="button" className="invoice-action" title="More actions" aria-label="More actions" onClick={()=>setRowMenu(bill.id)}><MoreVertical size={16}/></button>}</div>
                    </div></td>
                  </tr>
                })}</tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <ul
              className={`${view === "table" ? "hidden" : view === "cards" ? "block" : "lg:hidden"} mobile-bills transition-opacity ${
                refreshing ? "opacity-60" : "opacity-100"
              }`}
            >
              {pageBills.map((bill, index) => {
                const name = bill.customers?.name || "Walk-in Customer"
                const overdueDays = bill.overdue ? daysBetween(bill.due_date, today) : 0

                return (
                  <li key={bill.id} className="mobile-bill space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                      <Link className="customer-profile-link shrink-0" to={bill.customers?.id ? `/customers/${bill.customers.id}` : `/bills/${bill.id}`}>
                        <CustomerAvatar
                          name={name}
                          photoUrl={bill.customers?.photo_url}
                          className={`h-11 w-11 text-sm ${AVATAR_COLORS[index % AVATAR_COLORS.length]}`}
                        />
                      </Link>
                        <div className="min-w-0">
                          <Link className="customer-profile-link break-words text-sm font-semibold text-slate-800" to={bill.customers?.id ? `/customers/${bill.customers.id}` : `/bills/${bill.id}`}>{name}</Link>
                          <p className="mt-0.5 break-words text-xs text-slate-500">{bill.customers?.mobile || "Walk-in"}</p>
                        </div>
                      </div>
                      <StatusBadge status={bill.status} />
                    </div>

                    <div className="mobile-invoice-line"><span>Invoice number</span><Link className="invoice-number" to={`/bills/${bill.id}`}>{bill.bill_number || "Bill"}</Link></div>
                    <div className="mobile-finance">
                      {[{label:"Total amount",value:bill.total,color:"text-slate-900"},{label:"Paid",value:num(bill.amount_paid),color:"text-emerald-700"},{label:"Unpaid",value:bill.due,color:bill.due>0?"text-rose-600":"text-slate-500"},{label:"Adjusted",value:num(bill.advance_adjusted),color:"text-slate-600"}].map(item=><div key={item.label}><p className="text-[11px] text-slate-500">{item.label}</p><p className={cn("mt-1 text-sm font-semibold tabular-nums break-words",item.color)}>{formatCurrency(item.value)}</p></div>)}
                    </div>
                    <div className="mobile-dates"><div><span>Bill date</span><strong>{bill.bill_date?formatDate(bill.bill_date):"—"}</strong></div><div><span>Due date</span><strong className={bill.overdue?"text-rose-600":""}>{bill.due_date?formatDate(bill.due_date):"Not set"}</strong>{bill.due>0 && bill.due_date && <small className={bill.overdue?"text-rose-600":"text-slate-500"}>{bill.overdue?`${overdueDays}d overdue`:daysBetween(today,bill.due_date)===0?"Due today":`Due in ${daysBetween(today,bill.due_date)}d`}</small>}</div></div>
                    <div className="mobile-actions" data-row-menu>
                      <Link className="invoice-action mobile-view" to={`/bills/${bill.id}`}><Eye size={16}/> View bill</Link>
                      {bill.due>0 && <Link className="invoice-action" title="Manage payment" aria-label="Manage payment" to={`/bills/${bill.id}`}><IndianRupee size={16}/></Link>}
                      <button type="button" className="invoice-action" title="Export bill statement" aria-label="Export bill statement" disabled={!!exporting} onClick={async()=>{if(exportLock.current)return;exportLock.current=true;setExporting(bill.id);try{await new Promise(r=>setTimeout(r,80));await generateBillsStatementPDF([bill],currentShop,periodLabel);toast.success("Bill statement exported")}catch(e){toast.error(e.message||"Export failed")}finally{exportLock.current=false;setExporting("")}}}>{exporting===bill.id?<RefreshCw size={16} className="animate-spin"/>:<Download size={16}/>}</button>
                      <div className="invoice-more" data-row-menu>{rowMenu === bill.id ? <button type="button" className="invoice-action invoice-trash" title="Move to Trash" aria-label="Move to Trash" onClick={()=>{setDeleteTarget(bill);setRowMenu(null)}}><Trash2 size={15}/><span>Trash</span></button> : <button type="button" className="invoice-action" title="More actions" aria-label="More actions" onClick={()=>setRowMenu(bill.id)}><MoreVertical size={16}/></button>}</div>
                    </div>
                  </li>
                )
              })}
            </ul>

            {/* Pagination */}
            <div className="flex flex-col gap-3 border-t border-[#eeecf5] bg-white px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-3">
              <p className="text-xs font-medium text-slate-600" aria-live="polite">
                Showing{" "}
                <span className="font-semibold text-slate-800">
                  {showingFrom}–{showingTo}
                </span>{" "}
                of{" "}
                <span className="font-semibold text-slate-800">
                  {filteredBills.length.toLocaleString("en-IN")}
                </span>{" "}
                bills
              </p>

              {totalPages > 1 && (
                <nav aria-label="Bills pages" className="flex flex-wrap items-center justify-end gap-1.5">
                  <button
                    type="button"
                    aria-label="Previous page"
                    disabled={safePage <= 1}
                    onClick={() => setPage(Math.max(1, safePage - 1))}
                    className={ICON_BTN}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>

                  {paginationItems.map((item) =>
                    typeof item === "string" ? (
                      <span key={item} className="px-1 text-xs font-medium text-slate-400" aria-hidden="true">
                        …
                      </span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        aria-label={`Page ${item}`}
                        aria-current={safePage === item ? "page" : undefined}
                        onClick={() => setPage(item)}
                        className={cn(
                          ICON_BTN,
                          "min-w-9 text-xs font-semibold",
                          safePage === item && "border-slate-300 bg-slate-100 text-slate-900"
                        )}
                      >
                        {item}
                      </button>
                    )
                  )}

                  <button
                    type="button"
                    aria-label="Next page"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage(Math.min(totalPages, safePage + 1))}
                    className={ICON_BTN}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </nav>
              )}
            </div>
          </>
        )}
      </Card>

      {/* Delete confirmation */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/40 p-3 backdrop-blur-[2px]"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !deleting) setDeleteTarget(null)
          }}
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-bill-title"
            aria-describedby="delete-bill-description"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 id="delete-bill-title" className="text-base font-bold text-slate-900">
                  Move this bill to Trash?
                </h2>
                <p id="delete-bill-description" className="mt-1 text-sm leading-5 text-slate-600">
                  Bill <strong>{deleteTarget.bill_number || "without a bill number"}</strong> and its linked records will be moved to Trash. You can restore them later or permanently delete them from the Trash page.
                </p>
              </div>
            </div>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <DashButton type="button" disabled={deleting} onClick={() => setDeleteTarget(null)}>
                Cancel
              </DashButton>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteBill}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-rose-200 bg-rose-50 px-4 text-sm font-semibold text-rose-700 transition-all hover:border-rose-300 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Trash2 className="h-4 w-4" />
                {deleting ? "Moving…" : "Move to Trash"}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* FOOTER */}
      <footer className="hidden md:flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500 sm:flex-row sm:items-center">
        <span>
          Workspace:
          <strong className="ml-1 text-slate-700">{currentShop?.name || "Workspace"}</strong>
        </span>
        <span>
          {lastUpdated
            ? `Last updated at ${lastUpdated.toLocaleTimeString("en-IN", {
                hour: "2-digit",
                minute: "2-digit",
              })}`
            : "Not updated yet"}
        </span>
      </footer>
    </div>
  )
}