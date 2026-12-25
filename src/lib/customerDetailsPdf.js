import { jsPDF } from "jspdf"
import autoTable from "jspdf-autotable"

/* =========================================================
   KHAATAPRO — CUSTOMER ACCOUNT STATEMENT
========================================================= */

const PAGE_MARGIN = 12
const FOOTER_SPACE = 20
const PAGE_TOP = 21

const PLATFORM_LOGO = "/Logo/hh.png"

const C = {
  ink: [25, 25, 25],
  muted: [100, 100, 100],
  line: [210, 210, 210],
  strongLine: [150, 150, 150],
  white: [255, 255, 255],
}

/* =========================================================
   BASIC HELPERS
========================================================= */

const num = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

const rows = (value) =>
  Array.isArray(value)
    ? value.filter(Boolean)
    : []

const text = (value, fallback = "-") =>
  String(value ?? "").trim() || fallback

const money = (value) =>
  num(value).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })

const currency = (value) =>
  `Rs. ${money(value)}`

const date = (value) => {
  if (!value) return "-"

  const parsed = new Date(value)

  if (Number.isNaN(parsed.getTime())) {
    return String(value)
  }

  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

const safeFileName = (value) =>
  text(value, "Customer")
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "_")

const pageWidth = (doc) =>
  doc.internal.pageSize.getWidth()

const pageHeight = (doc) =>
  doc.internal.pageSize.getHeight()

const contentWidth = (doc) =>
  pageWidth(doc) - PAGE_MARGIN * 2

/* =========================================================
   TYPOGRAPHY
========================================================= */

function setFont(
  doc,
  size = 8,
  bold = false,
  color = C.ink
) {
  doc.setFont(
    "helvetica",
    bold ? "bold" : "normal"
  )

  doc.setFontSize(size)
  doc.setTextColor(...color)
}

function fitFont(doc, value, width, minimum = 6) {
  while (
    doc.getTextWidth(String(value)) > width &&
    doc.getFontSize() > minimum
  ) {
    doc.setFontSize(doc.getFontSize() - 0.5)
  }
}

function fitText(doc, value, width) {
  let result = text(value, "")

  if (doc.getTextWidth(result) <= width) {
    return result
  }

  while (
    result.length &&
    doc.getTextWidth(result + "...") > width
  ) {
    result = result.slice(0, -1)
  }

  return result + "..."
}

/* =========================================================
   HORIZONTAL LINE
========================================================= */

function drawLine(
  doc,
  y,
  {
    x1 = PAGE_MARGIN,
    x2 = pageWidth(doc) - PAGE_MARGIN,
    strong = false,
  } = {}
) {
  doc.setDrawColor(
    ...(strong ? C.strongLine : C.line)
  )

  doc.setLineWidth(strong ? 0.25 : 0.12)

  doc.line(x1, y, x2, y)
}

/* =========================================================
   PAGE SPACE MANAGEMENT
========================================================= */

function ensureSpace(doc, y, requiredHeight = 20) {
  const limit =
    pageHeight(doc) - FOOTER_SPACE

  if (y + requiredHeight > limit) {
    doc.addPage()

    return PAGE_TOP
  }

  return y
}

/* =========================================================
   LOAD ORIGINAL LOGOS
========================================================= */

async function loadLogo(url) {
  if (!url) return null

  const controller = new AbortController()

  const timeout = setTimeout(
    () => controller.abort(),
    6000
  )

  let bitmap

  try {
    const response = await fetch(url, {
      signal: controller.signal,
    })

    if (!response.ok) return null

    const blob = await response.blob()

    bitmap = await createImageBitmap(blob)

    const scale = Math.min(
      1,
      320 / Math.max(bitmap.width, bitmap.height)
    )

    const canvas = document.createElement("canvas")

    canvas.width = Math.max(
      1,
      Math.round(bitmap.width * scale)
    )

    canvas.height = Math.max(
      1,
      Math.round(bitmap.height * scale)
    )

    const context = canvas.getContext("2d")

    if (!context) return null

    context.drawImage(
      bitmap,
      0,
      0,
      canvas.width,
      canvas.height
    )

    return {
      data: canvas.toDataURL("image/png"),
      width: canvas.width,
      height: canvas.height,
    }
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
    bitmap?.close()
  }
}

function drawLogo(doc, logo, x, y, size) {
  if (!logo) return false

  try {
    const scale =
      size / Math.max(logo.width, logo.height)

    const width = logo.width * scale
    const height = logo.height * scale

    doc.addImage(
      logo.data,
      "PNG",
      x + (size - width) / 2,
      y + (size - height) / 2,
      width,
      height
    )

    return true
  } catch {
    return false
  }
}

/* =========================================================
   ADDRESS HELPER
========================================================= */

function getAddress(entity) {
  return [
    entity?.address,
    entity?.city,
    entity?.state,
    entity?.pincode,
  ]
    .map((value) => text(value, ""))
    .filter(Boolean)
    .join(", ")
}

/* =========================================================
   BUSINESS HEADER

   Original shop logo.
   No logo container.
   No background boxes.
========================================================= */

function drawHeader(
  doc,
  {
    shop,
    shopLogo,
    periodLabel,
  }
) {
  const width = pageWidth(doc)

  const shopName =
    text(shop?.name, "Shop")

  const logoSize = 22

  const hasLogo = drawLogo(
    doc,
    shopLogo,
    PAGE_MARGIN,
    11,
    logoSize
  )

  const identityX =
    PAGE_MARGIN +
    (hasLogo ? logoSize + 5 : 0)

  const identityWidth =
    width - PAGE_MARGIN - 100 - identityX

  /* Business name */

  setFont(doc, 17, true)

  fitFont(
    doc,
    shopName,
    identityWidth,
    10
  )

  doc.text(
    fitText(doc, shopName, identityWidth),
    identityX,
    17
  )

  /* Business address */

  let identityY = 23

  const address = getAddress(shop)

  setFont(doc, 8, false, C.muted)

  if (address) {
    const lines = doc.splitTextToSize(
      address,
      identityWidth
    ).slice(0, 4)

    doc.text(
      lines,
      identityX,
      identityY
    )

    identityY += lines.length * 3.5 + 1
  }

  /* Contact information */

  const contact = [
    (shop?.mobile || shop?.phone) &&
      `Mobile: ${shop.mobile || shop.phone}`,

    shop?.email &&
      `Email: ${shop.email}`,

    shop?.gstin &&
      `GSTIN: ${shop.gstin}`,
  ]
    .filter(Boolean)
    .join("  |  ")

  if (contact) {
    const lines = doc.splitTextToSize(
      contact,
      identityWidth
    ).slice(0, 3)

    doc.text(
      lines,
      identityX,
      identityY
    )

    identityY += lines.length * 3.5
  }

  /* Report title */

  setFont(doc, 16, true)

  doc.text(
    "Customer Account Statement",
    width - PAGE_MARGIN,
    17,
    { align: "right" }
  )

  setFont(doc, 8, false, C.muted)

  const periodLines = doc.splitTextToSize(
    `Period: ${text(periodLabel, "All time")}`,
    88
  ).slice(0, 3)

  doc.text(
    periodLines,
    width - PAGE_MARGIN,
    24,
    { align: "right" }
  )

  const generatedY =
    24 + periodLines.length * 3.5 + 2

  doc.text(
    `Generated: ${date(new Date())}`,
    width - PAGE_MARGIN,
    generatedY,
    { align: "right" }
  )

  const dividerY = Math.max(
    39,
    identityY + 4,
    generatedY + 5
  )

  drawLine(doc, dividerY, {
    strong: true,
  })

  return dividerY + 9
}

/* =========================================================
   CUSTOMER PROFILE
========================================================= */

function drawCustomerProfile(
  doc,
  customer,
  startY
) {
  let y = ensureSpace(doc, startY, 30)

  setFont(doc, 7.5, true, C.muted)

  doc.text(
    "CUSTOMER DETAILS",
    PAGE_MARGIN,
    y
  )

  y += 7

  setFont(doc, 14, true)

  const customerName =
    text(customer?.name, "Customer")

  fitFont(
    doc,
    customerName,
    contentWidth(doc)
  )

  doc.text(
    fitText(
      doc,
      customerName,
      contentWidth(doc)
    ),
    PAGE_MARGIN,
    y
  )

  y += 6

  setFont(doc, 8, false, C.muted)

  const profile = [
    customer?.mobile &&
      `Mobile: ${customer.mobile}`,

    customer?.whatsapp &&
      `WhatsApp: ${customer.whatsapp}`,

    customer?.gstin &&
      `GSTIN: ${customer.gstin}`,

    `Type: ${text(
      customer?.customer_type,
      "Individual"
    )}`,

    customer?.created_at &&
      `Customer since: ${date(
        customer.created_at
      )}`,
  ]
    .filter(Boolean)
    .join("    |    ")

  const profileLines =
    doc.splitTextToSize(
      profile,
      contentWidth(doc)
    )

  doc.text(
    profileLines,
    PAGE_MARGIN,
    y
  )

  y += profileLines.length * 4 + 2

  const address = getAddress(customer)

  if (address) {
    const lines = doc.splitTextToSize(
      `Address: ${address}`,
      contentWidth(doc)
    )

    doc.text(
      lines,
      PAGE_MARGIN,
      y
    )

    y += lines.length * 4
  }

  drawLine(doc, y + 3)

  return y + 12
}

/* =========================================================
   FINANCIAL METRICS

   Plain typography instead of cards.
========================================================= */

function drawMetrics(
  doc,
  items,
  startY,
  {
    compact = false,
  } = {}
) {
  const height = compact ? 18 : 23

  const y = ensureSpace(
    doc,
    startY,
    height
  )

  const width =
    contentWidth(doc) / items.length

  items.forEach(([label, value], index) => {
    const x =
      PAGE_MARGIN + index * width

    setFont(
      doc,
      compact ? 7 : 8,
      false,
      C.muted
    )

    doc.text(
      fitText(doc, label, width - 5),
      x,
      y
    )

    setFont(
      doc,
      compact ? 10 : 13,
      true
    )

    const formatted = String(value)

    fitFont(
      doc,
      formatted,
      width - 6
    )

    doc.text(
      formatted,
      x,
      y + 7
    )
  })

  return y + height
}

/* =========================================================
   SECTION HEADING
========================================================= */

function drawSection(
  doc,
  title,
  startY,
  subtitle = ""
) {
  let y = ensureSpace(
    doc,
    startY,
    subtitle ? 30 : 24
  )

  setFont(doc, 11, true)

  doc.text(
    fitText(
      doc,
      title,
      contentWidth(doc)
    ),
    PAGE_MARGIN,
    y
  )

  y += 5

  if (subtitle) {
    setFont(doc, 7.5, false, C.muted)

    const lines = doc.splitTextToSize(
      subtitle,
      contentWidth(doc)
    )

    doc.text(
      lines,
      PAGE_MARGIN,
      y
    )

    y += lines.length * 4
  }

  drawLine(doc, y + 1)

  return y + 5
}

/* =========================================================
   EMPTY STATE
========================================================= */

function drawEmpty(
  doc,
  message,
  startY
) {
  const y = ensureSpace(
    doc,
    startY,
    14
  )

  setFont(doc, 8, false, C.muted)

  doc.text(
    message,
    PAGE_MARGIN,
    y + 3
  )

  return y + 12
}

/* =========================================================
   TABLE COLUMN WIDTHS
========================================================= */

function normalizeColumns(
  doc,
  columns = {},
  tableWidth
) {
  const width =
    tableWidth || contentWidth(doc)

  const entries =
    Object.entries(columns)

  const fixedWidth = entries.reduce(
    (sum, [, config]) =>
      sum +
      (
        typeof config.cellWidth === "number"
          ? config.cellWidth
          : 0
      ),
    0
  )

  const allFixed =
    entries.length > 0 &&
    entries.every(
      ([, config]) =>
        typeof config.cellWidth === "number"
    )

  const scale =
    allFixed && fixedWidth > 0
      ? width / fixedWidth
      : fixedWidth > width
        ? width / fixedWidth
        : 1

  return Object.fromEntries(
    entries.map(([index, config]) => [
      index,
      {
        ...config,

        ...(typeof config.cellWidth === "number"
          ? {
              cellWidth:
                config.cellWidth * scale,
            }
          : {}),
      },
    ])
  )
}

/* =========================================================
   PROFESSIONAL MINIMAL TABLE

   White background.
   Horizontal lines only.
   No vertical borders.
   Automatic pagination.
========================================================= */

function makeTable(
  doc,
  startY,
  head,
  body,
  options = {}
) {
  const y = ensureSpace(
    doc,
    startY,
    18
  )

  if (!body.length) {
    return drawEmpty(
      doc,
      options.emptyMessage ||
        "No records available.",
      y
    )
  }

  const {
    styles = {},
    headStyles = {},
    columnStyles = {},
    tableWidth = contentWidth(doc),
    emptyMessage,
    ...otherOptions
  } = options

  const normalizedColumns =
    normalizeColumns(
      doc,
      columnStyles,
      tableWidth
    )

  autoTable(doc, {
    ...otherOptions,

    startY: y,

    head: [head],

    body,

    theme: "plain",

    tableWidth,

    showHead: "everyPage",

    rowPageBreak: "avoid",

    margin: {
      left: PAGE_MARGIN,
      right: PAGE_MARGIN,
      top: PAGE_TOP,
      bottom: FOOTER_SPACE,
    },

    styles: {
      font: "helvetica",
      fontSize: 7.5,

      cellPadding: {
        top: 2.2,
        bottom: 2.2,
        left: 1.5,
        right: 1.5,
      },

      overflow: "linebreak",
      valign: "middle",

      ...styles,

      textColor: C.ink,
      fillColor: C.white,
      lineWidth: 0,
    },

    headStyles: {
      fontStyle: "bold",
      fontSize: 7,

      cellPadding: {
        top: 2.5,
        bottom: 2.5,
        left: 1.5,
        right: 1.5,
      },

      ...headStyles,

      fillColor: C.white,
      textColor: C.muted,
      lineWidth: 0,
    },

    bodyStyles: {
      fillColor: C.white,
      lineWidth: 0,
    },

    alternateRowStyles: {
      fillColor: C.white,
    },

    columnStyles: normalizedColumns,

    /* Align headers with their values */

    didParseCell: (data) => {
      if (data.section !== "head") {
        return
      }

      const column =
        normalizedColumns[data.column.index]

      if (column?.halign) {
        data.cell.styles.halign =
          column.halign
      }
    },

    /* Horizontal separators */

    didDrawCell: (data) => {
      if (
        data.section !== "head" &&
        data.section !== "body"
      ) {
        return
      }

      const cell = data.cell

      const isHeader =
        data.section === "head"

      doc.setDrawColor(
        ...(isHeader
          ? C.strongLine
          : C.line)
      )

      doc.setLineWidth(
        isHeader ? 0.25 : 0.1
      )

      doc.line(
        cell.x,
        cell.y + cell.height,
        cell.x + cell.width,
        cell.y + cell.height
      )
    },
  })

  return (
    doc.lastAutoTable?.finalY || y
  ) + 6
}

/* =========================================================
   AMOUNT IN WORDS — INDIAN NUMBER SYSTEM
========================================================= */

function amountInWords(value) {
  const ones = [
    "",
    "One",
    "Two",
    "Three",
    "Four",
    "Five",
    "Six",
    "Seven",
    "Eight",
    "Nine",
    "Ten",
    "Eleven",
    "Twelve",
    "Thirteen",
    "Fourteen",
    "Fifteen",
    "Sixteen",
    "Seventeen",
    "Eighteen",
    "Nineteen",
  ]

  const tens = [
    "",
    "",
    "Twenty",
    "Thirty",
    "Forty",
    "Fifty",
    "Sixty",
    "Seventy",
    "Eighty",
    "Ninety",
  ]

  function twoDigits(number) {
    if (number < 20) {
      return ones[number]
    }

    return [
      tens[Math.floor(number / 10)],
      ones[number % 10],
    ]
      .filter(Boolean)
      .join(" ")
  }

  function convert(number) {
    if (!number) return ""

    if (number < 100) {
      return twoDigits(number)
    }

    if (number < 1000) {
      return [
        `${ones[Math.floor(number / 100)]} Hundred`,
        convert(number % 100),
      ]
        .filter(Boolean)
        .join(" ")
    }

    const units = [
      [10000000, "Crore"],
      [100000, "Lakh"],
      [1000, "Thousand"],
    ]

    for (const [unit, label] of units) {
      if (number >= unit) {
        return [
          `${convert(Math.floor(number / unit))} ${label}`,
          convert(number % unit),
        ]
          .filter(Boolean)
          .join(" ")
      }
    }

    return ""
  }

  const absolute = Math.abs(num(value))

  const totalPaise =
    Math.round(absolute * 100)

  const rupees =
    Math.floor(totalPaise / 100)

  const paise =
    totalPaise % 100

  const parts = [
    `${convert(rupees) || "Zero"} Rupees`,
  ]

  if (paise) {
    parts.push(
      `and ${twoDigits(paise)} Paise`
    )
  }

  return `${
    num(value) < 0 ? "Minus " : ""
  }${parts.join(" ")} Only`
}

/* =========================================================
   BILL STATUS
========================================================= */

function getBillDue(bill) {
  const storedDue = bill?.amount_due

  if (
    storedDue !== null &&
    storedDue !== undefined &&
    storedDue !== ""
  ) {
    return Math.max(
      0,
      num(storedDue)
    )
  }

  return Math.max(
    0,
    num(bill?.grand_total) -
      num(bill?.amount_paid) -
      num(bill?.advance_adjusted)
  )
}

function statusOfBill(bill) {
  if (getBillDue(bill) <= 0) {
    return "Paid"
  }

  if (
    num(bill?.amount_paid) > 0 ||
    num(bill?.advance_adjusted) > 0
  ) {
    return "Partial"
  }

  return "Unpaid"
}

/* =========================================================
   CONTINUATION HEADER
========================================================= */

function drawContinuationHeader(
  doc,
  {
    shopName,
    shopLogo,
    customerName,
  }
) {
  const width = pageWidth(doc)

  const hasLogo = drawLogo(
    doc,
    shopLogo,
    PAGE_MARGIN,
    5,
    8
  )

  setFont(doc, 9, true)

  doc.text(
    fitText(doc, shopName, 120),
    PAGE_MARGIN + (hasLogo ? 11 : 0),
    10
  )

  setFont(doc, 7.5, false, C.muted)

  doc.text(
    fitText(
      doc,
      `Customer Account | ${customerName}`,
      120
    ),
    width - PAGE_MARGIN,
    10,
    { align: "right" }
  )

  drawLine(doc, 15)
}

/* =========================================================
   MINIMAL FOOTER

   Free plan: KhaataPro logo and branding.
   Paid plan: No platform branding.
========================================================= */

function drawFooter(
  doc,
  {
    shopName,
    platformLogo,
    showPlatformBranding,
    page,
    pageCount,
  }
) {
  const width = pageWidth(doc)
  const height = pageHeight(doc)

  const y = height - 7

  drawLine(doc, height - 14)

  /* Shop name */

  setFont(doc, 7, false, C.muted)

  doc.text(
    fitText(doc, shopName, 85),
    PAGE_MARGIN,
    y
  )

  /* Platform branding */

  if (showPlatformBranding) {
    const brandText =
      "Powered by KhaataPro"

    const logoSize = 6
    const gap = 2

    setFont(doc, 7, false, C.muted)

    const textWidth =
      doc.getTextWidth(brandText)

    const totalWidth =
      textWidth +
      (platformLogo
        ? logoSize + gap
        : 0)

    const startX =
      width / 2 - totalWidth / 2

    let textX = startX

    if (platformLogo) {
      const drawn = drawLogo(
        doc,
        platformLogo,
        startX,
        y - 4.3,
        logoSize
      )

      if (drawn) {
        textX += logoSize + gap
      } else {
        textX =
          width / 2 - textWidth / 2
      }
    }

    doc.text(
      brandText,
      textX,
      y
    )
  }

  /* Page numbering */

  setFont(doc, 7, false, C.muted)

  doc.text(
    `Page ${page} of ${pageCount}`,
    width - PAGE_MARGIN,
    y,
    { align: "right" }
  )
}

/* =========================================================
   GROUP RECORDS BY BILL ID

   Avoid repeated filtering of large arrays.
========================================================= */

function groupByBillId(records) {
  const map = new Map()

  records.forEach((record) => {
    const billId = record?.bill_id

    if (!billId) return

    if (!map.has(billId)) {
      map.set(billId, [])
    }

    map.get(billId).push(record)
  })

  return map
}

/* =========================================================
   MAIN CUSTOMER DETAILS PDF
========================================================= */

export async function generateCustomerDetailsPDF({
  customer,
  bills = [],
  payments = [],
  advances = [],
  billItems = [],
  calc = {},
  statement = {},
  shop = {},
  periodLabel = "All time",

  // Default free plan branding.
  showPlatformBranding = true,
} = {}) {
  if (!customer) {
    throw new Error(
      "Customer details are required."
    )
  }

  /* =======================================================
     PREPARE DATA
  ======================================================= */

  const billRows = rows(bills)
  const paymentRows = rows(payments)
  const advanceRows = rows(advances)
  const itemRows = rows(billItems)

  const statementRows =
    rows(statement?.rows)

  const shopName =
    text(shop?.name, "Shop")

  const customerName =
    text(customer?.name, "Customer")

  const customerAddress =
    getAddress(customer)

  const billMap = new Map(
    billRows.map((bill) => [
      bill.id,
      bill,
    ])
  )

  const paymentsByBill =
    groupByBillId(paymentRows)

  const itemsByBill =
    groupByBillId(itemRows)

  /* =======================================================
     FINANCIAL CALCULATIONS
  ======================================================= */

  const totalPurchase =
    num(calc.totalPurchase)

  const totalDue =
    num(calc.totalDue)

  const totalReceived =
    num(calc.totalReceived)

  const totalRefunded =
    num(calc.totalRefunded)

  const totalAdvance =
    num(calc.totalAdvanceReceived)

  const availableAdvance =
    num(calc.availableAdvance)

  const netOutstanding =
    totalDue - availableAdvance

  /* =======================================================
     LOAD LOGOS
  ======================================================= */

  const [shopLogo, platformLogo] =
    await Promise.all([
      loadLogo(shop?.logo_url),

      showPlatformBranding
        ? loadLogo(PLATFORM_LOGO)
        : Promise.resolve(null),
    ])

  /* =======================================================
     INITIALIZE PDF
  ======================================================= */

  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
    compress: true,
  })

  doc.setProperties({
    title:
      `${customerName} - Customer Account Statement`,

    subject:
      "Customer bills, payments and account ledger",

    author: shopName,

    creator: showPlatformBranding
      ? "KhaataPro"
      : shopName,
  })

  /* =======================================================
     01 — BUSINESS HEADER
  ======================================================= */

  let y = drawHeader(doc, {
    shop,
    shopLogo,
    periodLabel,
  })

  /* =======================================================
     02 — CUSTOMER PROFILE
  ======================================================= */

  y = drawCustomerProfile(
    doc,
    customer,
    y
  )

  /* =======================================================
     03 — FINANCIAL OVERVIEW
  ======================================================= */

  y = drawMetrics(doc, [
    [
      "Total purchase",
      currency(totalPurchase),
    ],

    [
      "Total received",
      currency(totalReceived),
    ],

    [
      "Outstanding dues",
      currency(totalDue),
    ],

    [
      "Advance balance",
      currency(availableAdvance),
    ],
  ], y)

  y = drawMetrics(doc, [
    [
      "Total bills",
      calc.totalBills ?? billRows.length,
    ],

    [
      "Overdue amount",
      currency(calc.overdueAmount),
    ],

    [
      "Due today",
      currency(calc.dueTodayAmount),
    ],

    [
      "Collection rate",
      `${num(calc.collectionRate).toFixed(1)}%`,
    ],
  ], y, {
    compact: true,
  })

  drawLine(doc, y)

  y += 9

  /* =======================================================
     04 — ACCOUNT FINANCIAL SUMMARY
  ======================================================= */

  y = drawSection(
    doc,
    "Account financial summary",
    y
  )

  y = makeTable(
    doc,
    y,
    [
      "Particulars",
      "Amount (Rs.)",
    ],
    [
      [
        "Total purchase / billed",
        money(totalPurchase),
      ],

      [
        "Total received (net of refunds)",
        money(totalReceived),
      ],

      [
        "Total refunds",
        money(totalRefunded),
      ],

      [
        "Outstanding bill dues",
        money(totalDue),
      ],

      [
        "Advance received",
        money(totalAdvance),
      ],

      [
        "Advance adjusted",
        money(calc.advanceAdjusted),
      ],

      [
        "Available advance",
        money(availableAdvance),
      ],

      [
        "Overdue amount",
        money(calc.overdueAmount),
      ],

      [
        "Due today",
        money(calc.dueTodayAmount),
      ],

      [
        "Average bill value",
        money(calc.averageBill),
      ],
    ],
    {
      tableWidth: 150,

      columnStyles: {
        0: {
          cellWidth: 100,
        },

        1: {
          cellWidth: 50,
          halign: "right",
          fontStyle: "bold",
        },
      },
    }
  )

  /* =======================================================
     05 — CUSTOMER BILL LEDGER
  ======================================================= */

  y = drawSection(
    doc,
    "Customer bill ledger",
    y + 4,
    `${billRows.length} bill records`
  )

  y = makeTable(
    doc,
    y,
    [
      "#",
      "Bill no.",
      "Bill date",
      "Due date",
      "Status",
      "Subtotal",
      "Discount",
      "GST",
      "Grand total",
      "Paid",
      "Advance",
      "Amount due",
    ],

    billRows.map((bill, index) => [
      index + 1,

      text(bill.bill_number),

      date(bill.bill_date),

      date(bill.due_date),

      statusOfBill(bill),

      money(bill.subtotal),

      money(bill.discount_amount),

      money(bill.total_gst),

      money(bill.grand_total),

      money(bill.amount_paid),

      money(bill.advance_adjusted),

      money(getBillDue(bill)),
    ]),

    {
      styles: {
        fontSize: 7,
      },

      columnStyles: {
        0: {
          cellWidth: 8,
          halign: "center",
        },

        1: {
          cellWidth: 25,
          fontStyle: "bold",
        },

        2: {
          cellWidth: 22,
        },

        3: {
          cellWidth: 22,
        },

        4: {
          cellWidth: 17,
        },

        5: {
          cellWidth: 22,
          halign: "right",
        },

        6: {
          cellWidth: 20,
          halign: "right",
        },

        7: {
          cellWidth: 18,
          halign: "right",
        },

        8: {
          cellWidth: 25,
          halign: "right",
        },

        9: {
          cellWidth: 23,
          halign: "right",
        },

        10: {
          cellWidth: 24,
          halign: "right",
        },

        11: {
          cellWidth: 25,
          halign: "right",
          fontStyle: "bold",
        },
      },

      emptyMessage:
        "No bills are available for this period.",
    }
  )

  /* =======================================================
     06 — BILL-WISE PAYMENT BREAKDOWN
  ======================================================= */

  y = drawSection(
    doc,
    "Bill-wise payment breakdown",
    y + 4
  )

  if (!billRows.length) {
    y = drawEmpty(
      doc,
      "No bill records are available.",
      y
    )
  }

  for (const bill of billRows) {
    const linkedPayments = [
      ...(paymentsByBill.get(bill.id) || []),
    ].sort(
      (a, b) =>
        new Date(a.payment_date || 0) -
        new Date(b.payment_date || 0)
    )

    const directPayments =
      linkedPayments.filter(
        (payment) =>
          !payment.is_refund &&
          !payment.is_advance
      )

    const refunds =
      linkedPayments.filter(
        (payment) => payment.is_refund
      )

    const transactionPaid =
      directPayments.reduce(
        (sum, payment) =>
          sum + num(payment.amount),
        0
      )

    const transactionRefunds =
      refunds.reduce(
        (sum, payment) =>
          sum + num(payment.amount),
        0
      )

    const transactionNet =
      transactionPaid -
      transactionRefunds

    y = ensureSpace(doc, y, 52)

    /* Bill heading */

    setFont(doc, 9.5, true)

    doc.text(
      fitText(
        doc,
        `${text(bill.bill_number, "Bill")} | ${date(
          bill.bill_date
        )}`,
        contentWidth(doc) - 65
      ),
      PAGE_MARGIN,
      y
    )

    setFont(doc, 8, false, C.muted)

    doc.text(
      `Status: ${statusOfBill(bill)}`,
      pageWidth(doc) - PAGE_MARGIN,
      y,
      { align: "right" }
    )

    y += 5

    doc.text(
      `Due date: ${date(bill.due_date)}`,
      PAGE_MARGIN,
      y
    )

    y += 8

    /* Financial values */

    y = drawMetrics(doc, [
      [
        "Bill grand total",
        currency(bill.grand_total),
      ],

      [
        "Paid against bill",
        currency(bill.amount_paid),
      ],

      [
        "Advance adjusted",
        currency(bill.advance_adjusted),
      ],

      [
        "Balance due",
        currency(getBillDue(bill)),
      ],
    ], y, {
      compact: true,
    })

    /* Transaction summary */

    setFont(doc, 7.5, false, C.muted)

    const transactionSummary = [
      `Transactions: ${linkedPayments.length}`,

      `Payments: ${currency(transactionPaid)}`,

      `Refunds: ${currency(transactionRefunds)}`,

      `Net transactions: ${currency(transactionNet)}`,
    ].join("    |    ")

    const transactionLines =
      doc.splitTextToSize(
        transactionSummary,
        contentWidth(doc)
      )

    y = ensureSpace(
      doc,
      y,
      transactionLines.length * 4 + 5
    )

    doc.text(
      transactionLines,
      PAGE_MARGIN,
      y
    )

    y += transactionLines.length * 4 + 3

    if (linkedPayments.length) {
      y = makeTable(
        doc,
        y,
        [
          "#",
          "Payment date",
          "Transaction type",
          "Payment mode",
          "Amount (Rs.)",
          "Notes / Reference",
        ],

        linkedPayments.map(
          (payment, index) => [
            index + 1,

            date(payment.payment_date),

            payment.is_refund
              ? "Refund"
              : payment.is_advance
                ? "Advance"
                : "Bill payment",

            text(
              payment.payment_mode,
              "Other"
            ),

            `${
              payment.is_refund
                ? "-"
                : "+"
            }${money(
              Math.abs(num(payment.amount))
            )}`,

            text(payment.notes),
          ]
        ),

        {
          columnStyles: {
            0: {
              cellWidth: 10,
              halign: "center",
            },

            1: {
              cellWidth: 28,
            },

            2: {
              cellWidth: 32,
            },

            3: {
              cellWidth: 30,
            },

            4: {
              cellWidth: 34,
              halign: "right",
              fontStyle: "bold",
            },

            5: {
              cellWidth: 125,
            },
          },
        }
      )
    } else {
      y = ensureSpace(doc, y, 12)

      setFont(doc, 7.5, false, C.muted)

      const lines = doc.splitTextToSize(
        "No individual payment transactions are linked to this bill. Financial values are taken from the bill record.",
        contentWidth(doc)
      )

      doc.text(
        lines,
        PAGE_MARGIN,
        y
      )

      y += lines.length * 4 + 4
    }

    y = ensureSpace(doc, y, 5)

    drawLine(doc, y)

    y += 9
  }

  /* =======================================================
     07 — PURCHASED ITEM DETAILS
  ======================================================= */

  y = drawSection(
    doc,
    "Bill-wise purchased items",
    y + 4
  )

  let hasItems = false

  for (const bill of billRows) {
    const items =
      itemsByBill.get(bill.id) || []

    if (!items.length) continue

    hasItems = true

    y = ensureSpace(doc, y, 28)

    setFont(doc, 9.5, true)

    doc.text(
      fitText(
        doc,
        `${text(bill.bill_number, "Bill")} | ${date(
          bill.bill_date
        )}`,
        contentWidth(doc) - 45
      ),
      PAGE_MARGIN,
      y
    )

    setFont(doc, 7.5, false, C.muted)

    doc.text(
      `${items.length} items`,
      pageWidth(doc) - PAGE_MARGIN,
      y,
      { align: "right" }
    )

    y += 5

    y = makeTable(
      doc,
      y,
      [
        "Item",
        "Description",
        "Quantity",
        "Unit",
        "Rate (Rs.)",
        "GST %",
        "Amount (Rs.)",
      ],

      items.map((item) => [
        text(item.item_name),

        text(item.description),

        item.quantity ?? "-",

        text(item.unit),

        money(item.rate),

        `${num(item.gst_percent)}%`,

        money(item.total_amount),
      ]),

      {
        columnStyles: {
          0: {
            cellWidth: 45,
            fontStyle: "bold",
          },

          1: {
            cellWidth: 90,
          },

          2: {
            cellWidth: 22,
            halign: "right",
          },

          3: {
            cellWidth: 20,
          },

          4: {
            cellWidth: 30,
            halign: "right",
          },

          5: {
            cellWidth: 20,
            halign: "right",
          },

          6: {
            cellWidth: 32,
            halign: "right",
            fontStyle: "bold",
          },
        },
      }
    )

    y = ensureSpace(doc, y, 10)

    const itemTotal = items.reduce(
      (sum, item) =>
        sum + num(item.total_amount),
      0
    )

    setFont(doc, 8, true)

    doc.text(
      "Items total",
      pageWidth(doc) - PAGE_MARGIN - 55,
      y
    )

    const formatted =
      currency(itemTotal)

    fitFont(doc, formatted, 35)

    doc.text(
      formatted,
      pageWidth(doc) - PAGE_MARGIN,
      y,
      { align: "right" }
    )

    y += 4

    drawLine(doc, y)

    y += 9
  }

  if (!hasItems) {
    y = drawEmpty(
      doc,
      "No purchased item details are available.",
      y
    )
  }

  /* =======================================================
     08 — PAYMENT AND REFUND HISTORY
  ======================================================= */

  y = drawSection(
    doc,
    "Payment and refund history",
    y + 4,
    `${paymentRows.length} transaction records`
  )

  y = makeTable(
    doc,
    y,
    [
      "#",
      "Payment date",
      "Type",
      "Payment mode",
      "Bill reference",
      "Notes",
      "Amount (Rs.)",
    ],

    paymentRows.map(
      (payment, index) => {
        const relatedBill =
          billMap.get(payment.bill_id)

        return [
          index + 1,

          date(payment.payment_date),

          payment.is_refund
            ? "Refund"
            : payment.is_advance
              ? "Advance"
              : "Payment",

          text(
            payment.payment_mode,
            "Other"
          ),

          text(
            relatedBill?.bill_number,
            payment.bill_id
              ? String(
                  payment.bill_id
                ).slice(0, 8)
              : "-"
          ),

          text(payment.notes),

          `${
            payment.is_refund
              ? "-"
              : "+"
          }${money(
            Math.abs(num(payment.amount))
          )}`,
        ]
      }
    ),

    {
      columnStyles: {
        0: {
          cellWidth: 9,
          halign: "center",
        },

        1: {
          cellWidth: 28,
        },

        2: {
          cellWidth: 22,
        },

        3: {
          cellWidth: 28,
        },

        4: {
          cellWidth: 30,
        },

        5: {
          cellWidth: 105,
        },

        6: {
          cellWidth: 32,
          halign: "right",
          fontStyle: "bold",
        },
      },

      emptyMessage:
        "No payment or refund records available.",
    }
  )

  /* =======================================================
     09 — ADVANCE DEPOSIT HISTORY
  ======================================================= */

  y = drawSection(
    doc,
    "Advance deposit history",
    y + 4,
    `${advanceRows.length} advance records`
  )

  y = makeTable(
    doc,
    y,
    [
      "#",
      "Date",
      "Reference",
      "Received (Rs.)",
      "Adjusted (Rs.)",
      "Remaining (Rs.)",
      "Notes",
    ],

    advanceRows.map(
      (advance, index) => {
        const original =
          num(advance.amount)

        const remaining =
          num(advance.remaining_amount)

        const adjusted = Math.max(
          0,
          original - remaining
        )

        return [
          index + 1,

          date(advance.created_at),

          String(
            advance.id || ""
          ).slice(0, 8) || "-",

          money(original),

          money(adjusted),

          money(remaining),

          text(advance.notes),
        ]
      }
    ),

    {
      columnStyles: {
        0: {
          cellWidth: 9,
          halign: "center",
        },

        1: {
          cellWidth: 26,
        },

        2: {
          cellWidth: 28,
        },

        3: {
          cellWidth: 33,
          halign: "right",
        },

        4: {
          cellWidth: 33,
          halign: "right",
        },

        5: {
          cellWidth: 33,
          halign: "right",
          fontStyle: "bold",
        },

        6: {
          cellWidth: 90,
        },
      },

      emptyMessage:
        "No advance deposit records available.",
    }
  )

  /* =======================================================
     10 — CUSTOMER ACCOUNT STATEMENT
  ======================================================= */

  y = drawSection(
    doc,
    "Customer account ledger",
    y + 4,
    "Debit, credit and running balance"
  )

  y = makeTable(
    doc,
    y,
    [
      "Date",
      "Description",
      "Reference",
      "Debit (Rs.)",
      "Credit (Rs.)",
      "Running balance",
    ],

    statementRows.map((row) => [
      date(row.date),

      text(row.description),

      text(row.reference),

      money(row.debit),

      money(row.credit),

      `${
        money(
          Math.abs(num(row.balance))
        )
      }${
        num(row.balance) > 0
          ? " Dr"
          : num(row.balance) < 0
            ? " Cr"
            : ""
      }`,
    ]),

    {
      columnStyles: {
        0: {
          cellWidth: 28,
        },

        1: {
          cellWidth: 95,
        },

        2: {
          cellWidth: 30,
        },

        3: {
          cellWidth: 32,
          halign: "right",
        },

        4: {
          cellWidth: 32,
          halign: "right",
        },

        5: {
          cellWidth: 43,
          halign: "right",
          fontStyle: "bold",
        },
      },

      emptyMessage:
        "No account ledger entries available.",
    }
  )

  /* =======================================================
     11 — FINAL ACCOUNT SUMMARY

     No summary box.
     Clean financial statement.
  ======================================================= */

  y = ensureSpace(doc, y + 4, 92)

  drawLine(doc, y, {
    strong: true,
  })

  y += 9

  setFont(doc, 12, true)

  doc.text(
    "Final account summary",
    PAGE_MARGIN,
    y
  )

  y += 10

  const width = pageWidth(doc)

  const summaryWidth = 112

  const summaryX =
    width - PAGE_MARGIN - summaryWidth

  const rightX =
    width - PAGE_MARGIN

  /* Left customer information */

  setFont(doc, 10, true)

  doc.text(
    fitText(doc, customerName, 130),
    PAGE_MARGIN,
    y
  )

  let leftY = y + 7

  setFont(doc, 8, false, C.muted)

  const customerDetails = [
    `Mobile: ${text(customer.mobile)}`,

    `WhatsApp: ${text(customer.whatsapp)}`,

    `Customer type: ${text(
      customer.customer_type,
      "Individual"
    )}`,

    `GSTIN: ${text(customer.gstin)}`,

    `Address: ${text(customerAddress)}`,
  ]

  customerDetails.forEach((value) => {
    const lines = doc.splitTextToSize(
      value,
      summaryX - PAGE_MARGIN - 10
    )

    doc.text(
      lines,
      PAGE_MARGIN,
      leftY
    )

    leftY += lines.length * 4 + 2
  })

  /* Right financial summary */

  const financialRows = [
    [
      "Total purchase",
      totalPurchase,
    ],

    [
      "Total received",
      totalReceived,
    ],

    [
      "Total refunds",
      totalRefunded,
    ],

    [
      "Advance received",
      totalAdvance,
    ],

    [
      "Available advance",
      availableAdvance,
    ],

    [
      "Outstanding dues",
      totalDue,
    ],
  ]

  let rightY = y

  financialRows.forEach(
    ([label, value]) => {
      setFont(doc, 8.5, false, C.muted)

      doc.text(
        label,
        summaryX,
        rightY
      )

      setFont(doc, 9, true)

      const formatted =
        currency(value)

      fitFont(
        doc,
        formatted,
        48
      )

      doc.text(
        formatted,
        rightX,
        rightY,
        { align: "right" }
      )

      rightY += 7
    }
  )

  drawLine(doc, rightY - 3, {
    x1: summaryX,
    x2: rightX,
    strong: true,
  })

  rightY += 4

  /* Net outstanding */

  const netLabel =
    netOutstanding < 0
      ? "Net advance balance"
      : "Net outstanding"

  setFont(doc, 10, true)

  doc.text(
    netLabel,
    summaryX,
    rightY
  )

  setFont(doc, 13, true)

  const netAmount =
    currency(Math.abs(netOutstanding))

  fitFont(doc, netAmount, 48)

  doc.text(
    netAmount,
    rightX,
    rightY,
    { align: "right" }
  )

  drawLine(doc, rightY + 5, {
    x1: summaryX,
    x2: rightX,
    strong: true,
  })

  y = Math.max(
    leftY,
    rightY + 12
  )

  /* =======================================================
     12 — OUTSTANDING AMOUNT IN WORDS
  ======================================================= */

  const words =
    amountInWords(totalDue)

  setFont(doc, 9, true)

  const wordLines =
    doc.splitTextToSize(
      words,
      contentWidth(doc)
    )

  y = ensureSpace(
    doc,
    y,
    wordLines.length * 4 + 14
  )

  setFont(doc, 7.5, false, C.muted)

  doc.text(
    "Outstanding amount in words",
    PAGE_MARGIN,
    y
  )

  y += 6

  setFont(doc, 9, true)

  doc.text(
    wordLines,
    PAGE_MARGIN,
    y
  )

  y += wordLines.length * 4 + 7

  /* =======================================================
     13 — DECLARATION AND SIGNATURE
  ======================================================= */

  y = ensureSpace(doc, y, 40)

  drawLine(doc, y)

  y += 7

  setFont(doc, 7.5, false, C.muted)

  const declaration =
    "This statement is generated from the customer, bill, payment, advance and ledger records available for the selected period."

  const declarationLines =
    doc.splitTextToSize(
      declaration,
      contentWidth(doc) - 85
    )

  doc.text(
    declarationLines,
    PAGE_MARGIN,
    y
  )

  /* Business signature */

  setFont(doc, 9, true)

  doc.text(
    fitText(
      doc,
      `For ${shopName}`,
      75
    ),
    rightX,
    y,
    { align: "right" }
  )

  const signatureY = y + 21

  drawLine(doc, signatureY, {
    x1: rightX - 55,
    x2: rightX,
    strong: true,
  })

  setFont(doc, 7.5, false, C.muted)

  doc.text(
    "Authorised Signatory",
    rightX,
    signatureY + 5,
    { align: "right" }
  )

  /* =======================================================
     14 — PAGE HEADERS AND FOOTERS
  ======================================================= */

  const pageCount =
    doc.getNumberOfPages()

  for (
    let page = 1;
    page <= pageCount;
    page += 1
  ) {
    doc.setPage(page)

    if (page > 1) {
      drawContinuationHeader(doc, {
        shopName,
        shopLogo,
        customerName,
      })
    }

    drawFooter(doc, {
      shopName,
      platformLogo,
      showPlatformBranding,
      page,
      pageCount,
    })
  }

  /* =======================================================
     15 — DOWNLOAD PDF
  ======================================================= */

  const generatedDate =
    new Date().toISOString().slice(0, 10)

  const fileName =
    `${safeFileName(customerName)}_Account_Statement_${generatedDate}.pdf`

  doc.save(fileName)

  return doc
}

/* =========================================================
   DEFAULT EXPORT
========================================================= */

export default generateCustomerDetailsPDF