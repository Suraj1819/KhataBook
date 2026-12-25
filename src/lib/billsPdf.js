import { jsPDF } from "jspdf"
import autoTable from "jspdf-autotable"
import { formatDate } from "./utils"

/* =========================================================
   KHAATAPRO — MINIMAL BILLS STATEMENT
========================================================= */

const COLORS = {
  ink: [25, 25, 25],
  muted: [100, 100, 100],
  line: [210, 210, 210],
  strongLine: [150, 150, 150],
  white: [255, 255, 255],
}

const MARGIN = 12
const FOOTER_SPACE = 20
const PLATFORM_LOGO = "/Logo/hh.png"

/* =========================================================
   HELPERS
========================================================= */

const clean = (value) =>
  String(value ?? "").trim()

const amount = (value) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

const r2 = (value) =>
  Math.round((value + Number.EPSILON) * 100) / 100

const money = (value) =>
  amount(value).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })

const currency = (value) =>
  `Rs. ${money(value)}`

const safeFileName = (value) =>
  (clean(value) || "Bills_Statement")
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "_")

function setText(
  doc,
  {
    size = 8,
    bold = false,
    color = COLORS.ink,
  } = {}
) {
  doc.setFont(
    "helvetica",
    bold ? "bold" : "normal"
  )

  doc.setFontSize(size)
  doc.setTextColor(...color)
}

function drawLine(
  doc,
  x1,
  y,
  x2,
  strong = false
) {
  doc.setDrawColor(
    ...(strong ? COLORS.strongLine : COLORS.line)
  )

  doc.setLineWidth(strong ? 0.25 : 0.15)

  doc.line(x1, y, x2, y)
}

function fitText(doc, value, width) {
  let text = clean(value)

  if (doc.getTextWidth(text) <= width) {
    return text
  }

  while (
    text.length &&
    doc.getTextWidth(text + "...") > width
  ) {
    text = text.slice(0, -1)
  }

  return text + "..."
}

function fitFont(doc, text, width, minimum = 6) {
  while (
    doc.getTextWidth(text) > width &&
    doc.getFontSize() > minimum
  ) {
    doc.setFontSize(doc.getFontSize() - 0.5)
  }
}

/* =========================================================
   LOGO LOADING
========================================================= */

async function loadLogo(url) {
  if (!url) return null

  const controller = new AbortController()

  const timeout = setTimeout(() => {
    controller.abort()
  }, 6000)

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
   BILL CALCULATIONS
========================================================= */

function getCustomer(bill) {
  return bill?.customers || bill?.customer || {}
}

function getBillTotal(bill) {
  return amount(
    bill?.grand_total ?? bill?.total
  )
}

function getBillAdvance(bill) {
  return amount(bill?.advance_adjusted)
}

function getBillReceived(bill) {
  return amount(bill?.amount_paid)
}

function getBillDue(bill) {
  const total = getBillTotal(bill)
  const advance = getBillAdvance(bill)
  const received = getBillReceived(bill)

  const storedDue =
    bill?.amount_due ?? bill?.due

  const fallback = Math.max(
    0,
    total - advance - received
  )

  return Math.max(
    0,
    storedDue === null ||
      storedDue === undefined ||
      storedDue === ""
      ? fallback
      : amount(storedDue)
  )
}

function getBillCategory(bill) {
  const total = getBillTotal(bill)

  const paid =
    getBillAdvance(bill) +
    getBillReceived(bill)

  const due = getBillDue(bill)

  if (
    due <= 0 ||
    (total > 0 && paid >= total)
  ) {
    return "paid"
  }

  if (paid <= 0) {
    return "unpaid"
  }

  return "partial"
}

function groupBills(bills) {
  const groups = {
    paid: [],
    partial: [],
    unpaid: [],
  }

  bills.forEach((bill) => {
    groups[getBillCategory(bill)].push(bill)
  })

  return groups
}

function calculateSummary(bills) {
  const summary = {
    totalBills: bills.length,

    paidCount: 0,
    partialCount: 0,
    unpaidCount: 0,

    totalBilled: 0,
    totalAdvance: 0,
    totalReceived: 0,
    totalDue: 0,
  }

  bills.forEach((bill) => {
    const category = getBillCategory(bill)

    if (category === "paid") {
      summary.paidCount++
    }

    if (category === "partial") {
      summary.partialCount++
    }

    if (category === "unpaid") {
      summary.unpaidCount++
    }

    summary.totalBilled += getBillTotal(bill)
    summary.totalAdvance += getBillAdvance(bill)
    summary.totalReceived += getBillReceived(bill)
    summary.totalDue += getBillDue(bill)
  })

  summary.totalBilled = r2(summary.totalBilled)
  summary.totalAdvance = r2(summary.totalAdvance)
  summary.totalReceived = r2(summary.totalReceived)
  summary.totalDue = r2(summary.totalDue)

  return summary
}

/* =========================================================
   MINIMAL BUSINESS HEADER

   No boxes.
   No background cards.
   Original shop logo.
========================================================= */

function drawHeader(
  doc,
  {
    shop,
    shopLogo,
    shopName,
    periodLabel,
    pageWidth,
    contentWidth,
  }
) {
  const margin = MARGIN

  const logoSize = 22

  const hasLogo = drawLogo(
    doc,
    shopLogo,
    margin,
    11,
    logoSize
  )

  const identityX =
    margin + (hasLogo ? logoSize + 5 : 0)

  const identityWidth =
    contentWidth -
    (identityX - margin) -
    95

  /* Shop name */

  setText(doc, {
    size: 17,
    bold: true,
  })

  fitFont(doc, shopName, identityWidth, 10)

  doc.text(
    fitText(doc, shopName, identityWidth),
    identityX,
    17
  )

  /* Address */

  const address = [
    shop?.address,
    shop?.city,
    shop?.state,
    shop?.pincode,
  ]
    .map(clean)
    .filter(Boolean)
    .join(", ")

  let identityY = 23

  setText(doc, {
    size: 8,
    color: COLORS.muted,
  })

  if (address) {
    const lines = doc.splitTextToSize(
      address,
      identityWidth
    )

    doc.text(
      lines,
      identityX,
      identityY
    )

    identityY += lines.length * 3.5 + 1
  }

  /* Contact details */

  const details = [
    shop?.mobile || shop?.phone
      ? `Mobile: ${shop.mobile || shop.phone}`
      : "",

    shop?.gstin
      ? `GSTIN: ${shop.gstin}`
      : "",
  ]
    .filter(Boolean)
    .join("  |  ")

  if (details) {
    const lines = doc.splitTextToSize(
      details,
      identityWidth
    )

    doc.text(
      lines,
      identityX,
      identityY
    )

    identityY += lines.length * 3.5
  }

  /* Statement information */

  setText(doc, {
    size: 17,
    bold: true,
  })

  doc.text(
    "Bills Statement",
    pageWidth - margin,
    17,
    { align: "right" }
  )

  setText(doc, {
    size: 8,
    color: COLORS.muted,
  })

  const periodLines = doc.splitTextToSize(
    `Period: ${clean(periodLabel) || "All time"}`,
    85
  )

  doc.text(
    periodLines,
    pageWidth - margin,
    24,
    { align: "right" }
  )

  const generatedY =
    24 + periodLines.length * 3.5 + 2

  doc.text(
    `Generated: ${formatDate(new Date())}`,
    pageWidth - margin,
    generatedY,
    { align: "right" }
  )

  const dividerY = Math.max(
    39,
    identityY + 4,
    generatedY + 5
  )

  drawLine(
    doc,
    margin,
    dividerY,
    pageWidth - margin,
    true
  )

  return dividerY + 7
}

/* =========================================================
   FINANCIAL OVERVIEW

   Simple text layout with no cards.
========================================================= */

function drawFinancialOverview(
  doc,
  {
    summary,
    startY,
    contentWidth,
  }
) {
  const margin = MARGIN

  const metrics = [
    {
      label: "Total billed",
      value: summary.totalBilled,
    },
    {
      label: "Advance adjusted",
      value: summary.totalAdvance,
    },
    {
      label: "Payments received",
      value: summary.totalReceived,
    },
    {
      label: "Outstanding balance",
      value: summary.totalDue,
    },
  ]

  const width = contentWidth / metrics.length

  metrics.forEach((metric, index) => {
    const x = margin + index * width

    setText(doc, {
      size: 8,
      color: COLORS.muted,
    })

    doc.text(
      metric.label,
      x,
      startY
    )

    setText(doc, {
      size: 13,
      bold: true,
    })

    const value = currency(metric.value)

    fitFont(doc, value, width - 6)

    doc.text(
      value,
      x,
      startY + 7
    )
  })

  const statusY = startY + 16

  setText(doc, {
    size: 8,
    color: COLORS.muted,
  })

  doc.text(
    [
      `Total bills: ${summary.totalBills}`,
      `Paid: ${summary.paidCount}`,
      `Partial: ${summary.partialCount}`,
      `Unpaid: ${summary.unpaidCount}`,
    ].join("     |     "),
    margin,
    statusY
  )

  drawLine(
    doc,
    margin,
    statusY + 5,
    margin + contentWidth
  )

  return statusY + 12
}

/* =========================================================
   TABLE COLUMN WIDTHS
========================================================= */

function getColumnWidths(contentWidth) {
  const widths = [
    8,  // Serial number
    23, // Bill number
    22, // Bill date
    42, // Customer
    25, // Mobile
    29, // Total
    25, // Advance
    25, // Received
    29, // Due
  ]

  const usedWidth = widths.reduce(
    (sum, width) => sum + width,
    0
  )

  return [
    ...widths,
    contentWidth - usedWidth,
  ]
}

/* =========================================================
   MINIMAL SECTION TABLE

   White background.
   Horizontal lines only.
   No vertical borders.
========================================================= */

function drawSection(
  doc,
  {
    title,
    bills,
    startY,
    contentWidth,
    pageHeight,
  }
) {
  const margin = MARGIN

  let y = startY

  const bottomLimit =
    pageHeight - FOOTER_SPACE

  if (y + 25 > bottomLimit) {
    doc.addPage()
    y = 20
  }

  /* Section title */

  setText(doc, {
    size: 10,
    bold: true,
  })

  doc.text(
    title,
    margin,
    y
  )

  setText(doc, {
    size: 8,
    color: COLORS.muted,
  })

  doc.text(
    `${bills.length} ${
      bills.length === 1 ? "bill" : "bills"
    }`,
    margin + contentWidth,
    y,
    { align: "right" }
  )

  y += 4

  /* Empty section */

  if (!bills.length) {
    drawLine(
      doc,
      margin,
      y,
      margin + contentWidth
    )

    setText(doc, {
      size: 8,
      color: COLORS.muted,
    })

    doc.text(
      "No bills available for this category.",
      margin,
      y + 6
    )

    return y + 15
  }

  /* Table data */

  const body = bills.map((bill, index) => {
    const customer = getCustomer(bill)

    const category = getBillCategory(bill)

    return [
      String(index + 1),

      clean(bill?.bill_number) || "-",

      bill?.bill_date
        ? formatDate(bill.bill_date)
        : "-",

      clean(customer?.name) ||
        "Walk-in Customer",

      clean(customer?.mobile) || "-",

      money(getBillTotal(bill)),

      money(getBillAdvance(bill)),

      money(getBillReceived(bill)),

      money(getBillDue(bill)),

      category === "partial"
        ? "Partial"
        : category === "paid"
          ? "Paid"
          : "Unpaid",
    ]
  })

  const widths =
    getColumnWidths(contentWidth)

  const columnStyles = {}

  widths.forEach((width, index) => {
    columnStyles[index] = {
      cellWidth: width,

      halign:
        index >= 5 && index <= 8
          ? "right"
          : index === 0 || index === 9
            ? "center"
            : "left",
    }
  })

  columnStyles[1].fontStyle = "bold"
  columnStyles[8].fontStyle = "bold"

  /* AutoTable */

  autoTable(doc, {
    startY: y,

    head: [
      [
        "#",
        "Bill no.",
        "Bill date",
        "Customer",
        "Mobile",
        "Total (Rs.)",
        "Advance",
        "Received",
        "Balance due",
        "Status",
      ],
    ],

    body,

    theme: "plain",

    showHead: "everyPage",

    rowPageBreak: "avoid",

    tableWidth: contentWidth,

    margin: {
      left: margin,
      right: margin,
      top: 20,
      bottom: FOOTER_SPACE,
    },

    styles: {
      font: "helvetica",
      fontSize: 7.8,

      textColor: COLORS.ink,
      fillColor: COLORS.white,

      lineWidth: 0,

      cellPadding: {
        top: 2.2,
        bottom: 2.2,
        left: 1.5,
        right: 1.5,
      },

      valign: "middle",
      overflow: "linebreak",
    },

    headStyles: {
      fillColor: COLORS.white,
      textColor: COLORS.muted,

      fontStyle: "bold",
      fontSize: 7.2,

      lineWidth: 0,

      cellPadding: {
        top: 2.5,
        bottom: 2.5,
        left: 1.5,
        right: 1.5,
      },
    },

    bodyStyles: {
      fillColor: COLORS.white,
    },

    columnStyles,

    /* Align financial column headings */

    didParseCell: (data) => {
      if (data.section === "head") {
        const index = data.column.index

        if (index >= 5 && index <= 8) {
          data.cell.styles.halign = "right"
        }

        if (index === 0 || index === 9) {
          data.cell.styles.halign = "center"
        }
      }
    },

    /* Draw horizontal separators only */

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
          ? COLORS.strongLine
          : COLORS.line)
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

  /* Section subtotal */

  const sectionSummary =
    calculateSummary(bills)

  let totalY =
    (doc.lastAutoTable?.finalY || y) + 5

  if (totalY + 7 > bottomLimit) {
    doc.addPage()
    totalY = 23
  }

  setText(doc, {
    size: 8,
    bold: true,
  })

  doc.text(
    "Section total",
    margin,
    totalY
  )

  const totals = [
    sectionSummary.totalBilled,
    sectionSummary.totalAdvance,
    sectionSummary.totalReceived,
    sectionSummary.totalDue,
  ]

  totals.forEach((value, index) => {
    const columnIndex = index + 5

    const rightX =
      margin +
      widths
        .slice(0, columnIndex + 1)
        .reduce((sum, width) => sum + width, 0) -
      1.5

    const formatted = money(value)

    setText(doc, {
      size: 8,
      bold: true,
    })

    fitFont(
      doc,
      formatted,
      widths[columnIndex] - 3
    )

    doc.text(
      formatted,
      rightX,
      totalY,
      { align: "right" }
    )
  })

  drawLine(
    doc,
    margin,
    totalY + 4,
    margin + contentWidth,
    true
  )

  return totalY + 13
}

/* =========================================================
   FINAL STATEMENT SUMMARY

   No summary box.
   No graphs.
   Only typography and separator lines.
========================================================= */

function drawSummary(
  doc,
  {
    summary,
    startY,
    pageWidth,
    pageHeight,
  }
) {
  const margin = MARGIN

  const requiredHeight = 53

  let y = startY

  if (
    y + requiredHeight >
    pageHeight - FOOTER_SPACE
  ) {
    doc.addPage()
    y = 20
  }

  drawLine(
    doc,
    margin,
    y,
    pageWidth - margin,
    true
  )

  y += 8

  /* Left overview */

  setText(doc, {
    size: 11,
    bold: true,
  })

  doc.text(
    "Statement summary",
    margin,
    y
  )

  setText(doc, {
    size: 8,
    color: COLORS.muted,
  })

  doc.text(
    `Total bills: ${summary.totalBills}`,
    margin,
    y + 8
  )

  doc.text(
    `Paid bills: ${summary.paidCount}`,
    margin,
    y + 14
  )

  doc.text(
    `Partially paid bills: ${summary.partialCount}`,
    margin,
    y + 20
  )

  doc.text(
    `Unpaid bills: ${summary.unpaidCount}`,
    margin,
    y + 26
  )

  /* Right financial totals */

  const summaryWidth = 105

  const leftX =
    pageWidth - margin - summaryWidth

  const rightX =
    pageWidth - margin

  const rows = [
    {
      label: "Total billed",
      value: summary.totalBilled,
    },
    {
      label: "Advance adjusted",
      value: summary.totalAdvance,
    },
    {
      label: "Payments received",
      value: summary.totalReceived,
    },
  ]

  let rowY = y

  rows.forEach((row) => {
    setText(doc, {
      size: 9,
      color: COLORS.muted,
    })

    doc.text(
      row.label,
      leftX,
      rowY
    )

    setText(doc, {
      size: 9,
      bold: true,
    })

    const value = currency(row.value)

    fitFont(doc, value, 47)

    doc.text(
      value,
      rightX,
      rowY,
      { align: "right" }
    )

    rowY += 8
  })

  /* Outstanding balance */

  drawLine(
    doc,
    leftX,
    rowY - 3,
    rightX,
    true
  )

  rowY += 5

  setText(doc, {
    size: 10,
    bold: true,
  })

  doc.text(
    "Outstanding balance",
    leftX,
    rowY
  )

  setText(doc, {
    size: 13,
    bold: true,
  })

  const outstanding =
    currency(summary.totalDue)

  fitFont(doc, outstanding, 47)

  doc.text(
    outstanding,
    rightX,
    rowY,
    { align: "right" }
  )

  drawLine(
    doc,
    leftX,
    rowY + 5,
    rightX,
    true
  )
}

/* =========================================================
   CONTINUATION HEADER
========================================================= */

function drawContinuationHeader(
  doc,
  {
    shopName,
    shopLogo,
    pageWidth,
  }
) {
  const margin = MARGIN

  const hasLogo = drawLogo(
    doc,
    shopLogo,
    margin,
    5,
    8
  )

  setText(doc, {
    size: 9,
    bold: true,
  })

  doc.text(
    fitText(doc, shopName, 135),
    margin + (hasLogo ? 11 : 0),
    10
  )

  setText(doc, {
    size: 8,
    color: COLORS.muted,
  })

  doc.text(
    "Bills Statement - Continued",
    pageWidth - margin,
    10,
    { align: "right" }
  )

  drawLine(
    doc,
    margin,
    15,
    pageWidth - margin
  )
}

/* =========================================================
   MINIMAL FOOTER

   Shop name on left.
   KhaataPro branding in center.
   Page number on right.
========================================================= */

function drawFooter(
  doc,
  {
    shopName,
    platformLogo,
    showPlatformBranding,
    pageWidth,
    pageHeight,
    page,
    pageCount,
  }
) {
  const margin = MARGIN

  const lineY = pageHeight - 14
  const textY = pageHeight - 7

  drawLine(
    doc,
    margin,
    lineY,
    pageWidth - margin
  )

  /* Shop name */

  setText(doc, {
    size: 7,
    color: COLORS.muted,
  })

  doc.text(
    fitText(doc, shopName, 85),
    margin,
    textY
  )

  /* Free plan branding */

  if (showPlatformBranding) {
    const brandText = "Powered by KhaataPro"

    const logoSize = 6
    const gap = 2

    setText(doc, {
      size: 7,
      color: COLORS.muted,
    })

    const textWidth =
      doc.getTextWidth(brandText)

    const totalWidth =
      textWidth +
      (platformLogo ? logoSize + gap : 0)

    const startX =
      pageWidth / 2 - totalWidth / 2

    let textX = startX

    if (platformLogo) {
      const drawn = drawLogo(
        doc,
        platformLogo,
        startX,
        textY - 4.3,
        logoSize
      )

      if (drawn) {
        textX += logoSize + gap
      }
    }

    doc.text(
      brandText,
      textX,
      textY
    )
  }

  /* Page number */

  setText(doc, {
    size: 7,
    color: COLORS.muted,
  })

  doc.text(
    `Page ${page} of ${pageCount}`,
    pageWidth - margin,
    textY,
    { align: "right" }
  )
}

/* =========================================================
   MAIN PDF GENERATOR
========================================================= */

export async function generateBillsStatementPDF(
  rows = [],
  shop = {},
  periodLabel = "All time",
  options = {}
) {
  /* Free / Paid branding configuration */

  const {
    showPlatformBranding = true,
  } = options || {}

  /* Initialize PDF */

  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
    compress: true,
  })

  const pageWidth =
    doc.internal.pageSize.getWidth()

  const pageHeight =
    doc.internal.pageSize.getHeight()

  const contentWidth =
    pageWidth - MARGIN * 2

  const bills = Array.isArray(rows)
    ? rows.filter(Boolean)
    : []

  const shopName =
    clean(shop?.name) || "Shop"

  /* Document metadata */

  doc.setProperties({
    title: `${shopName} - Bills Statement`,
    subject: "Bills and payment statement",
    author: shopName,

    creator: showPlatformBranding
      ? "KhaataPro"
      : shopName,
  })

  /* Load shop and platform logos */

  const [shopLogo, platformLogo] =
    await Promise.all([
      loadLogo(shop?.logo_url),

      showPlatformBranding
        ? loadLogo(PLATFORM_LOGO)
        : Promise.resolve(null),
    ])

  /* Calculate statement */

  const groups = groupBills(bills)

  const summary = calculateSummary(bills)

  /* Business header */

  let y = drawHeader(doc, {
    shop,
    shopLogo,
    shopName,
    periodLabel,
    pageWidth,
    contentWidth,
  })

  /* Financial overview */

  y = drawFinancialOverview(doc, {
    summary,
    startY: y,
    contentWidth,
  })

  /* Paid bills */

  y = drawSection(doc, {
    title: "Paid bills",
    bills: groups.paid,
    startY: y,
    contentWidth,
    pageHeight,
  })

  /* Partially paid bills */

  y = drawSection(doc, {
    title: "Partially paid bills",
    bills: groups.partial,
    startY: y,
    contentWidth,
    pageHeight,
  })

  /* Unpaid bills */

  y = drawSection(doc, {
    title: "Unpaid bills",
    bills: groups.unpaid,
    startY: y,
    contentWidth,
    pageHeight,
  })

  /* Final summary */

  drawSummary(doc, {
    summary,
    startY: y,
    pageWidth,
    pageHeight,
  })

  /* Page headers and footers */

  const pageCount =
    doc.getNumberOfPages()

  for (
    let page = 1;
    page <= pageCount;
    page++
  ) {
    doc.setPage(page)

    if (page > 1) {
      drawContinuationHeader(doc, {
        shopName,
        shopLogo,
        pageWidth,
      })
    }

    drawFooter(doc, {
      shopName,
      platformLogo,
      showPlatformBranding,
      pageWidth,
      pageHeight,
      page,
      pageCount,
    })
  }

  /* Download */

  doc.save(
    `${safeFileName(shopName)}_Bills_Statement.pdf`
  )

  return doc
}