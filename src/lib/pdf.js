import { jsPDF } from "jspdf"
import autoTable from "jspdf-autotable"
import { formatDate } from "./utils"

/* =====================================================
   CONFIGURATION
===================================================== */

const PLATFORM_LOGO = "/Logo/hh.png"

const M = 12
const PAGE_TOP = 23
const FOOTER_SPACE = 21

const C = {
  charcoal: [45, 49, 52],
  orange: [184, 77, 21],
  ink: [31, 35, 38],
  muted: [105, 110, 115],
  line: [215, 218, 221],
  white: [255, 255, 255],
  green: [25, 110, 65],
  red: [185, 28, 28],
}

/* =====================================================
   GENERAL UTILITIES
===================================================== */

const clean = (value) =>
  String(value ?? "").trim()

const n = (value) => {
  const result = Number(value)
  return Number.isFinite(result) ? result : 0
}

const hasValue = (value) =>
  value !== undefined &&
  value !== null &&
  value !== ""

const pick = (value, fallback) =>
  hasValue(value) ? n(value) : fallback

const num = (value) =>
  n(value).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })

const money = (value) =>
  `Rs. ${num(value)}`

const safeName = (value) =>
  (clean(value) || "Invoice")
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "_")

function date(value) {
  if (!value) return "-"

  try {
    return formatDate(value) || "-"
  } catch {
    return clean(value)
  }
}

function address(entity) {
  const parts = [
    entity?.address,
    entity?.city,
    entity?.state,
    entity?.pincode,
  ]
    .map(clean)
    .filter(Boolean)

  const result = []

  for (const part of parts) {
    const existing =
      result.join(", ").toLowerCase()

    if (!existing.includes(part.toLowerCase())) {
      result.push(part)
    }
  }

  return result.join(", ")
}

function formatPhone(value) {
  const phone = clean(value)

  if (!phone) return ""

  if (/^\d{10}$/.test(phone)) {
    return `+91 ${phone}`
  }

  return phone
}

function initials(name) {
  const parts = clean(name)
    .split(/\s+/)
    .filter(Boolean)

  if (!parts.length) return "S"

  return (
    parts.length > 1
      ? parts[0][0] + parts[1][0]
      : parts[0].slice(0, 2)
  ).toUpperCase()
}

const pageWidth = (doc) =>
  doc.internal.pageSize.getWidth()

const pageHeight = (doc) =>
  doc.internal.pageSize.getHeight()

const contentWidth = (doc) =>
  pageWidth(doc) - M * 2

/* =====================================================
   FONT AND TEXT HELPERS

   Built-in Helvetica only.
===================================================== */

function font(
  doc,
  size = 9,
  weight = "normal",
  color = C.ink
) {
  doc.setFont(
    "helvetica",
    weight === "normal" ? "normal" : "bold"
  )

  doc.setFontSize(size)
  doc.setTextColor(...color)
}

function fitFont(
  doc,
  value,
  width,
  minSize = 6
) {
  while (
    doc.getTextWidth(clean(value)) > width &&
    doc.getFontSize() > minSize
  ) {
    doc.setFontSize(
      Math.max(
        minSize,
        doc.getFontSize() - 0.25
      )
    )
  }
}

function write(
  doc,
  value,
  x,
  y,
  width,
  lineHeight = 4,
  align = "left"
) {
  if (!clean(value)) return y

  const lines = doc.splitTextToSize(
    clean(value),
    Math.max(1, width)
  )

  lines.forEach((text, index) => {
    doc.text(
      text,
      x,
      y + index * lineHeight,
      { align }
    )
  })

  return y + lines.length * lineHeight
}

function line(
  doc,
  y,
  x1 = M,
  x2 = pageWidth(doc) - M,
  color = C.line,
  thickness = 0.15
) {
  doc.setDrawColor(...color)
  doc.setLineWidth(thickness)

  doc.line(x1, y, x2, y)
}

function sectionTitle(
  doc,
  title,
  x,
  y
) {
  font(
    doc,
    9,
    "bold",
    C.orange
  )

  doc.text(
    title.toUpperCase(),
    x,
    y
  )
}

/* =====================================================
   IMAGE LOADER

   Original circular shop photo.
   Safe image loading with timeout.
===================================================== */

async function loadImage(
  url,
  {
    circular = false,
    maxSize = 400,
  } = {}
) {
  if (!url || typeof url !== "string") {
    return null
  }

  const controller = new AbortController()

  const timer = setTimeout(
    () => controller.abort(),
    5000
  )

  let bitmap = null
  let objectURL = null

  try {
    const response = await fetch(url, {
      signal: controller.signal,
    })

    if (!response.ok) return null

    const blob = await response.blob()

    let source = null

    if (
      typeof createImageBitmap === "function"
    ) {
      try {
        bitmap = await createImageBitmap(blob)
        source = bitmap
      } catch {
        source = null
      }
    }

    /* Browser fallback */

    if (!source) {
      objectURL = URL.createObjectURL(blob)

      source = await new Promise(
        (resolve, reject) => {
          const image = new Image()

          const timeout = setTimeout(
            () => reject(
              new Error("Image loading timeout")
            ),
            4000
          )

          image.onload = () => {
            clearTimeout(timeout)
            resolve(image)
          }

          image.onerror = () => {
            clearTimeout(timeout)
            reject(
              new Error("Image loading failed")
            )
          }

          image.src = objectURL
        }
      )
    }

    const sourceWidth =
      source.naturalWidth ||
      source.width

    const sourceHeight =
      source.naturalHeight ||
      source.height

    if (!sourceWidth || !sourceHeight) {
      return null
    }

    const canvas =
      document.createElement("canvas")

    if (circular) {
      canvas.width = maxSize
      canvas.height = maxSize
    } else {
      const scale = Math.min(
        1,
        maxSize / Math.max(
          sourceWidth,
          sourceHeight
        )
      )

      canvas.width = Math.max(
        1,
        Math.round(sourceWidth * scale)
      )

      canvas.height = Math.max(
        1,
        Math.round(sourceHeight * scale)
      )
    }

    const ctx = canvas.getContext("2d")

    if (!ctx) return null

    ctx.clearRect(
      0,
      0,
      canvas.width,
      canvas.height
    )

    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = "high"

    /* Perfect circular shop photo */

    if (circular) {
      const size = maxSize

      ctx.save()

      ctx.beginPath()

      ctx.arc(
        size / 2,
        size / 2,
        size / 2,
        0,
        Math.PI * 2
      )

      ctx.closePath()
      ctx.clip()

      ctx.fillStyle = "#ffffff"

      ctx.fillRect(
        0,
        0,
        size,
        size
      )

      const scale = Math.max(
        size / sourceWidth,
        size / sourceHeight
      )

      const width = sourceWidth * scale
      const height = sourceHeight * scale

      ctx.drawImage(
        source,
        (size - width) / 2,
        (size - height) / 2,
        width,
        height
      )

      ctx.restore()
    } else {
      ctx.drawImage(
        source,
        0,
        0,
        canvas.width,
        canvas.height
      )
    }

    return {
      data: canvas.toDataURL("image/png"),
      width: canvas.width,
      height: canvas.height,
    }
  } catch (error) {
    console.warn(
      "Invoice image unavailable:",
      error
    )

    return null
  } finally {
    clearTimeout(timer)

    bitmap?.close?.()

    if (objectURL) {
      URL.revokeObjectURL(objectURL)
    }
  }
}

/* =====================================================
   DRAW IMAGE
===================================================== */

function drawImage(
  doc,
  image,
  x,
  y,
  size
) {
  if (!image) return false

  try {
    const scale =
      size / Math.max(
        image.width,
        image.height
      )

    const width =
      image.width * scale

    const height =
      image.height * scale

    doc.addImage(
      image.data,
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

/* =====================================================
   TRANSPARENT KHAATAPRO LOGO WATERMARK

   No text watermark.
   No jsPDF GState dependency.
===================================================== */

async function createWatermarkImage(
  logo
) {
  if (!logo?.data) return null

  try {
    const image = await new Promise(
      (resolve, reject) => {
        const img = new Image()

        const timeout = setTimeout(
          () => reject(
            new Error("Watermark timeout")
          ),
          3000
        )

        img.onload = () => {
          clearTimeout(timeout)
          resolve(img)
        }

        img.onerror = () => {
          clearTimeout(timeout)
          reject(
            new Error("Watermark unavailable")
          )
        }

        img.src = logo.data
      }
    )

    const canvas =
      document.createElement("canvas")

    canvas.width = logo.width
    canvas.height = logo.height

    const ctx = canvas.getContext("2d")

    if (!ctx) return null

    ctx.clearRect(
      0,
      0,
      canvas.width,
      canvas.height
    )

    // Subtle professional watermark.

    ctx.globalAlpha = 0.055

    ctx.drawImage(
      image,
      0,
      0,
      canvas.width,
      canvas.height
    )

    ctx.globalAlpha = 1

    return {
      data: canvas.toDataURL("image/png"),
      width: canvas.width,
      height: canvas.height,
    }
  } catch {
    return null
  }
}

function drawWatermark(
  doc,
  watermark
) {
  if (!watermark) return

  const W = pageWidth(doc)
  const H = pageHeight(doc)

  const size = 115

  const scale =
    size / Math.max(
      watermark.width,
      watermark.height
    )

  const width =
    watermark.width * scale

  const height =
    watermark.height * scale

  try {
    doc.addImage(
      watermark.data,
      "PNG",
      (W - width) / 2,
      (H - height) / 2,
      width,
      height,
      "khaatapro-watermark"
    )
  } catch (error) {
    console.warn(
      "Watermark unavailable:",
      error
    )
  }
}

/* =====================================================
   AMOUNT IN WORDS
===================================================== */

const ONES = [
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

const TENS = [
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

function numberToWords(value) {
  if (!value) return ""

  if (value < 20) {
    return ONES[value]
  }

  if (value < 100) {
    return [
      TENS[Math.floor(value / 10)],
      ONES[value % 10],
    ]
      .filter(Boolean)
      .join(" ")
  }

  if (value < 1000) {
    return [
      `${ONES[Math.floor(value / 100)]} Hundred`,
      numberToWords(value % 100),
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
    if (value >= unit) {
      return [
        `${numberToWords(
          Math.floor(value / unit)
        )} ${label}`,

        numberToWords(value % unit),
      ]
        .filter(Boolean)
        .join(" ")
    }
  }

  return ""
}

function amountInWords(value) {
  const totalPaise = Math.round(
    Math.abs(n(value)) * 100
  )

  const rupees =
    Math.floor(totalPaise / 100)

  const paise =
    totalPaise % 100

  const words = [
    `Rupees ${
      numberToWords(rupees) || "Zero"
    }`,

    paise
      ? `and ${numberToWords(paise)} Paise`
      : "",

    "Only",
  ]
    .filter(Boolean)
    .join(" ")

  return n(value) < 0
    ? `Minus ${words}`
    : words
}

/* =====================================================
   PREPARE ITEM DATA
===================================================== */

function prepareItem(item, bill) {
  const quantity =
    n(item.quantity)

  const rate =
    n(item.rate)

  const gst =
    n(item.gst_percent)

  const discount = pick(
    item.discount_amount,
    n(item.discount)
  )

  const gross = pick(
    item.gross_amount,
    quantity * rate
  )

  const inclusive =
    Boolean(bill.tax_inclusive)

  const interstate =
    Boolean(bill.is_interstate)

  let taxable

  if (hasValue(item.taxable_amount)) {
    taxable = n(item.taxable_amount)
  } else if (
    inclusive &&
    hasValue(item.total_amount)
  ) {
    taxable =
      n(item.total_amount) /
      (1 + gst / 100)
  } else if (inclusive) {
    taxable =
      Math.max(0, gross - discount) /
      (1 + gst / 100)
  } else {
    taxable =
      Math.max(0, gross - discount)
  }

  const tax =
    taxable * gst / 100

  const cgst = pick(
    item.cgst_amount,
    interstate ? 0 : tax / 2
  )

  const sgst = pick(
    item.sgst_amount,
    interstate ? 0 : tax / 2
  )

  const igst = pick(
    item.igst_amount,
    interstate ? tax : 0
  )

  const total = pick(
    item.total_amount,
    taxable + cgst + sgst + igst
  )

  return {
    name:
      clean(item.item_name || item.name) ||
      "Item",

    description:
      clean(item.description),

    hsn:
      clean(
        item.hsn_code ||
        item.hsn ||
        item.hsn_sac
      ),

    unit:
      clean(item.unit),

    quantity,
    rate,
    gst,

    gross,
    discount,
    taxable,

    cgst,
    sgst,
    igst,

    total,
  }
}

/* =====================================================
   PREPARE INVOICE DATA
===================================================== */

function prepareData(
  bill = {},
  items,
  shop = {},
  customer = null
) {
  bill = bill || {}
  shop = shop || {}

  customer =
    customer ||
    bill.customers ||
    bill.customer ||
    {}

  if (Array.isArray(customer)) {
    customer = customer[0] || {}
  }

  const sourceItems =
    Array.isArray(items)
      ? items
      : Array.isArray(bill.bill_items)
        ? bill.bill_items
        : []

  const rows = sourceItems
    .filter(Boolean)
    .map((item) =>
      prepareItem(item, bill)
    )

  const sum = (key) =>
    rows.reduce(
      (total, row) =>
        total + n(row[key]),
      0
    )

  const subtotal = pick(
    bill.subtotal,
    sum("gross")
  )

  const discount = pick(
    bill.discount_amount,
    sum("discount")
  )

  const taxable = pick(
    bill.taxable_amount,
    sum("taxable")
  )

  const cgst = pick(
    bill.cgst_amount,
    sum("cgst")
  )

  const sgst = pick(
    bill.sgst_amount,
    sum("sgst")
  )

  const igst = pick(
    bill.igst_amount,
    sum("igst")
  )

  const totalGST = pick(
    bill.total_gst,
    cgst + sgst + igst
  )

  const roundOff =
    n(bill.round_off)

  const grandTotal = pick(
    bill.grand_total,
    pick(
      bill.total,
      sum("total") + roundOff
    )
  )

  const paid =
    n(bill.amount_paid)

  const advance =
    n(bill.advance_adjusted)

  const due = pick(
    bill.amount_due,
    pick(
      bill.due,
      Math.max(
        0,
        grandTotal - paid - advance
      )
    )
  )

  const status =
    due <= 0
      ? "Paid"
      : paid + advance > 0
        ? "Partially Paid"
        : "Unpaid"

  return {
    bill,
    shop,
    customer,
    rows,

    shopName:
      clean(shop.name) || "Shop",

    billNumber:
      clean(bill.bill_number) ||
      "Invoice",

    billDate:
      date(bill.bill_date),

    dueDate:
      date(bill.due_date),

    paymentMode:
      clean(
        bill.payment_mode ||
        bill.payment_method
      ),

    subtotal,
    discount,
    taxable,

    cgst,
    sgst,
    igst,
    totalGST,

    roundOff,
    grandTotal,

    paid,
    advance,
    due,
    status,
  }
}

/* =====================================================
   PAGE MANAGEMENT
===================================================== */

function addInvoicePage(
  doc,
  assets
) {
  doc.addPage()

  drawWatermark(
    doc,
    assets.watermark
  )

  return PAGE_TOP
}

function ensureSpace(
  doc,
  y,
  requiredHeight,
  assets
) {
  if (
    y + requiredHeight >
    pageHeight(doc) - FOOTER_SPACE
  ) {
    return addInvoicePage(
      doc,
      assets
    )
  }

  return y
}

/* =====================================================
   PROFESSIONAL HEADER
===================================================== */

function drawHeader(
  doc,
  data,
  logo,
  options
) {
  const W = pageWidth(doc)
  const CW = contentWidth(doc)

  const top = 11

  const logoSize = 19

  const logoX = M + 4

  const nameX =
    logoX + logoSize + 4

  const rightX =
    W - M - 4

  const nameWidth =
    W / 2 + 10 - nameX

  font(
    doc,
    15,
    "bold",
    C.white
  )

  fitFont(
    doc,
    data.shopName,
    nameWidth,
    8
  )

  const nameSize =
    doc.getFontSize()

  const nameLines =
    doc.splitTextToSize(
      data.shopName,
      nameWidth
    )

  const nameLineHeight =
    nameSize * 0.42

  const height = Math.max(
    28,
    nameLines.length *
      nameLineHeight + 10
  )

  /* Charcoal background */

  doc.setFillColor(...C.charcoal)

  doc.rect(
    M,
    top,
    CW,
    height,
    "F"
  )

  /* Circular shop logo */

  const logoY =
    top + (height - logoSize) / 2

  const cx =
    logoX + logoSize / 2

  const cy =
    logoY + logoSize / 2

  doc.setFillColor(...C.white)

  doc.circle(
    cx,
    cy,
    logoSize / 2 + 0.6,
    "F"
  )

  doc.setFillColor(239, 241, 243)

  doc.circle(
    cx,
    cy,
    logoSize / 2,
    "F"
  )

  const drawn = drawImage(
    doc,
    logo,
    logoX,
    logoY,
    logoSize
  )

  if (!drawn) {
    font(
      doc,
      14,
      "bold",
      C.charcoal
    )

    doc.text(
      initials(data.shopName),
      cx,
      cy + 1.7,
      { align: "center" }
    )
  }

  /* Shop name */

  font(
    doc,
    nameSize,
    "bold",
    C.white
  )

  const nameY =
    cy -
    (
      (nameLines.length - 1) *
      nameLineHeight
    ) / 2 +
    1.5

  nameLines.forEach(
    (text, index) => {
      doc.text(
        text,
        nameX,
        nameY + index * nameLineHeight
      )
    }
  )

  /* Invoice title */

  const title =
    clean(options.invoiceTitle) ||
    "INVOICE"

  font(
    doc,
    24,
    "bold",
    C.white
  )

  fitFont(
    doc,
    title,
    65,
    9
  )

  doc.text(
    title,
    rightX,
    cy - 1,
    { align: "right" }
  )

  /* Invoice number */

  font(
    doc,
    8.5,
    "normal",
    [225, 228, 230]
  )

  const invoiceNumber =
    `# ${data.billNumber}`

  fitFont(
    doc,
    invoiceNumber,
    65,
    6
  )

  doc.text(
    invoiceNumber,
    rightX,
    cy + 6.5,
    { align: "right" }
  )

  return top + height + 6
}

/* =====================================================
   BUSINESS INFORMATION

   FIXED:
   Address always starts from left.
   Contact information always right aligned.
   No empty GST column.
===================================================== */

function drawBusinessInfo(
  doc,
  data,
  y
) {
  const shop = data.shop

  const W = pageWidth(doc)
  const CW = contentWidth(doc)

  const leftX = M
  const rightX = W - M

  const leftWidth =
    CW * 0.62

  const rightWidth =
    CW * 0.32

  let leftY = y + 1
  let rightY = y + 1

  /* Business address */

  const shopAddress =
    address(shop)

  if (shopAddress) {
    font(
      doc,
      7.5,
      "bold",
      C.muted
    )

    doc.text(
      "BUSINESS ADDRESS",
      leftX,
      leftY
    )

    leftY += 4.5

    font(
      doc,
      8.5,
      "normal",
      C.ink
    )

    leftY = write(
      doc,
      shopAddress,
      leftX,
      leftY,
      leftWidth,
      4
    )
  }

  /* Tax information */

  const taxDetails = [
    shop.gstin &&
      `GSTIN: ${shop.gstin}`,

    shop.pan &&
      `PAN: ${shop.pan}`,

    shop.license_number &&
      `License: ${shop.license_number}`,
  ].filter(Boolean)

  if (taxDetails.length) {
    if (shopAddress) {
      leftY += 1.5
    }

    font(
      doc,
      8,
      "normal",
      C.ink
    )

    taxDetails.forEach((value) => {
      leftY = write(
        doc,
        value,
        leftX,
        leftY,
        leftWidth,
        4
      )
    })
  }

  /* Contact information */

  const contacts = [
    formatPhone(
      shop.mobile || shop.phone
    ),

    shop.email,

    shop.website,
  ].filter(Boolean)

  if (contacts.length) {
    font(
      doc,
      7.5,
      "bold",
      C.muted
    )

    doc.text(
      "CONTACT DETAILS",
      rightX,
      rightY,
      { align: "right" }
    )

    rightY += 4.5

    contacts.forEach((value) => {
      font(
        doc,
        8.5,
        "normal",
        C.ink
      )

      rightY = write(
        doc,
        value,
        rightX,
        rightY,
        rightWidth,
        4,
        "right"
      )
    })
  }

  const bottom =
    Math.max(leftY, rightY) + 2

  line(
    doc,
    bottom,
    M,
    rightX,
    C.line,
    0.15
  )

  return bottom + 6
}

/* =====================================================
   CUSTOMER INFORMATION
===================================================== */

function drawCustomerInfo(
  doc,
  data,
  y
) {
  const customer = data.customer
  const bill = data.bill

  const CW = contentWidth(doc)

  const rightX =
    M + CW / 2 + 3

  const width =
    CW / 2 - 7

  const shipping = clean(
    bill.shipping_address ||
    customer.shipping_address
  )

  sectionTitle(
    doc,
    "Bill To",
    M,
    y
  )

  sectionTitle(
    doc,
    shipping
      ? "Shipping Address"
      : "Invoice Details",
    rightX,
    y
  )

  let leftY = y + 5
  let rightY = y + 5

  /* Customer name */

  font(
    doc,
    11,
    "bold"
  )

  leftY = write(
    doc,
    customer.name ||
      bill.customer_name ||
      "Walk-in Customer",
    M,
    leftY,
    width,
    4.6
  )

  /* Customer contact details */

  font(
    doc,
    8.2,
    "normal"
  )

  const customerDetails = [
    address(customer),

    customer.mobile &&
      `Mobile: ${formatPhone(customer.mobile)}`,

    customer.whatsapp &&
      customer.whatsapp !== customer.mobile
      ? `WhatsApp: ${formatPhone(customer.whatsapp)}`
      : "",

    customer.email,

    customer.gstin &&
      `GSTIN: ${customer.gstin}`,
  ].filter(Boolean)

  customerDetails.forEach((value) => {
    leftY = write(
      doc,
      value,
      M,
      leftY,
      width,
      3.8
    )
  })

  /* Shipping / invoice details */

  if (shipping) {
    rightY = write(
      doc,
      shipping,
      rightX,
      rightY,
      width,
      3.8
    )
  } else {
    const details = [
      `Invoice No: ${data.billNumber}`,

      data.paymentMode &&
        `Payment mode: ${data.paymentMode}`,

      bill.place_of_supply &&
        `Place of supply: ${bill.place_of_supply}`,

      bill.po_number &&
        `PO No: ${bill.po_number}`,
    ].filter(Boolean)

    details.forEach((value) => {
      rightY = write(
        doc,
        value,
        rightX,
        rightY,
        width,
        3.8
      )
    })
  }

  let bottom =
    Math.max(leftY, rightY) + 2

  if (clean(bill.description)) {
    font(
      doc,
      8.2
    )

    bottom = write(
      doc,
      `Description: ${bill.description}`,
      M,
      bottom,
      CW,
      3.8
    )
  }

  return bottom + 3
}

/* =====================================================
   INVOICE METADATA
===================================================== */

function drawMetadata(
  doc,
  data,
  y
) {
  const fields = [
    [
      "Invoice date",
      data.billDate,
    ],

    [
      "Due date",
      data.dueDate,
    ],

    [
      "Payment status",
      data.status,
    ],

    ...(data.bill.payment_terms
      ? [
          [
            "Terms",
            data.bill.payment_terms,
          ],
        ]
      : []),
  ]

  const width =
    contentWidth(doc) /
    fields.length

  let bottom = y

  fields.forEach(
    ([label, value], index) => {
      const x =
        M + index * width

      font(
        doc,
        7.5,
        "normal",
        C.muted
      )

      fitFont(
        doc,
        label,
        width - 3,
        6
      )

      doc.text(
        label,
        x,
        y
      )

      font(
        doc,
        9,
        "bold",

        label === "Payment status"
          ? data.due <= 0
            ? C.green
            : C.orange
          : C.ink
      )

      const end = write(
        doc,
        value,
        x,
        y + 4.5,
        width - 3,
        3.8
      )

      bottom = Math.max(
        bottom,
        end
      )
    }
  )

  return bottom + 4
}

/* =====================================================
   PRODUCT TABLE DATA
===================================================== */

function getItemRows(data) {
  if (!data.rows.length) {
    return [
      [
        "-",
        "No items available",
        "-",
        "-",
        "0.00",
      ],
    ]
  }

  return data.rows.map(
    (item, index) => {
      const details = [
        item.description,

        item.hsn &&
          `HSN: ${item.hsn}`,

        item.gst
          ? `GST: ${item.gst}%`
          : "",

        item.discount
          ? `Discount: ${num(item.discount)}`
          : "",
      ].filter(Boolean)

      return [
        String(index + 1),

        [
          item.name,
          details.join(" | "),
        ]
          .filter(Boolean)
          .join("\n"),

        `${item.quantity} ${item.unit}`.trim(),

        num(item.rate),

        num(item.total),
      ]
    }
  )
}

/* =====================================================
   PROFESSIONAL PRODUCT TABLE
===================================================== */

function drawItems(
  doc,
  data,
  assets,
  y
) {
  const CW = contentWidth(doc)

  y = ensureSpace(
    doc,
    y,
    25,
    assets
  )

  sectionTitle(
    doc,
    "Items / Products",
    M,
    y
  )

  y += 3

  const firstPage =
    doc.getNumberOfPages()

  const watermarkedPages =
    new Set([firstPage])

  autoTable(doc, {
    startY: y,

    head: [
      [
        "#",
        "ITEM / DESCRIPTION",
        "QTY",
        "RATE",
        "AMOUNT",
      ],
    ],

    body: getItemRows(data),

    theme: "grid",

    tableWidth: CW,

    margin: {
      left: M,
      right: M,
      top: PAGE_TOP,
      bottom: FOOTER_SPACE + 2,
    },

    showHead: "everyPage",

    rowPageBreak: "avoid",

    styles: {
      font: "helvetica",
      fontStyle: "normal",

      fontSize:
        data.rows.length > 10
          ? 7.5
          : 8.5,

      textColor: C.ink,

      fillColor: false,

      lineColor: C.line,
      lineWidth: 0.1,

      overflow: "linebreak",
      valign: "middle",

      cellPadding: {
        top: 1.4,
        bottom: 1.4,
        left: 2,
        right: 2,
      },
    },

    headStyles: {
      font: "helvetica",
      fontStyle: "bold",

      fontSize: 7.8,

      fillColor: C.charcoal,
      textColor: C.white,

      lineColor: C.charcoal,
      lineWidth: 0.1,

      cellPadding: {
        top: 2,
        bottom: 2,
        left: 2,
        right: 2,
      },
    },

    bodyStyles: {
      fillColor: false,
    },

    alternateRowStyles: {
      fillColor: false,
    },

    columnStyles: {
      0: {
        cellWidth: 9,
        halign: "center",
        textColor: C.muted,
      },

      1: {
        cellWidth: CW - 101,
        halign: "left",
      },

      2: {
        cellWidth: 23,
        halign: "center",
      },

      3: {
        cellWidth: 32,
        halign: "right",
      },

      4: {
        cellWidth: 37,
        halign: "right",
        fontStyle: "bold",
      },
    },

    didParseCell: (cell) => {
      const index =
        cell.column.index

      if (cell.section === "head") {
        cell.cell.styles.halign =
          index === 0 ||
          index === 2
            ? "center"
            : index >= 3
              ? "right"
              : "left"
      }
    },

    willDrawPage: () => {
      const currentPage =
        doc.internal
          .getCurrentPageInfo()
          .pageNumber

      if (
        !watermarkedPages.has(
          currentPage
        )
      ) {
        drawWatermark(
          doc,
          assets.watermark
        )

        watermarkedPages.add(
          currentPage
        )
      }
    },
  })

  let bottom =
    doc.lastAutoTable?.finalY || y

  line(
    doc,
    bottom,
    M,
    pageWidth(doc) - M,
    C.charcoal,
    0.2
  )

  bottom += 4.5

  font(
    doc,
    7.8,
    "normal",
    C.muted
  )

  doc.text(
    `Total items: ${data.rows.length}`,
    M,
    bottom
  )

  return bottom + 6
}

/* =====================================================
   FINANCIAL SUMMARY ROWS
===================================================== */

function getTotalRows(data) {
  const taxMatches =
    Math.abs(
      data.totalGST -
      data.cgst -
      data.sgst -
      data.igst
    ) <= 0.02

  return [
    [
      "Subtotal",
      data.subtotal,
    ],

    ...(data.discount
      ? [
          [
            "Discount",
            -data.discount,
          ],
        ]
      : []),

    ...(data.totalGST
      ? [
          [
            "Taxable amount",
            data.taxable,
          ],
        ]
      : []),

    ...(taxMatches
      ? [
          ...(data.cgst
            ? [["CGST", data.cgst]]
            : []),

          ...(data.sgst
            ? [["SGST", data.sgst]]
            : []),

          ...(data.igst
            ? [["IGST", data.igst]]
            : []),
        ]
      : [
          [
            "Total GST",
            data.totalGST,
          ],
        ]),

    ...(data.roundOff
      ? [
          [
            "Round off",
            data.roundOff,
          ],
        ]
      : []),

    [
      "Grand Total",
      data.grandTotal,
      "total",
    ],

    ...(data.advance
      ? [
          [
            "Advance adjusted",
            data.advance,
            "paid",
          ],
        ]
      : []),

    [
      "Amount received",
      data.paid,
      "paid",
    ],
  ]
}

/* =====================================================
   PAYMENT DETAILS
===================================================== */

function getPaymentDetails(data) {
  const shop = data.shop

  return [
    data.paymentMode &&
      [
        "Payment mode",
        data.paymentMode,
      ],

    shop.bank_name &&
      [
        "Bank",
        shop.bank_name,
      ],

    shop.bank_account &&
      [
        "Account No.",
        shop.bank_account,
      ],

    shop.bank_ifsc &&
      [
        "IFSC",
        shop.bank_ifsc,
      ],

    shop.upi_id &&
      [
        "UPI ID",
        shop.upi_id,
      ],
  ].filter(Boolean)
}

function getTerms(data) {
  return [
    clean(
      data.bill.payment_instructions
    ),

    clean(
      data.bill.terms ||
      data.shop.terms
    ),
  ]
    .filter(Boolean)
    .join("\n")
}

/* =====================================================
   MEASURE NOTES HEIGHT
===================================================== */

function measureNotesHeight(
  doc,
  data,
  width
) {
  let height = 0

  const measureText = (
    value,
    size,
    lineHeight,
    textWidth = width,
    weight = "normal"
  ) => {
    font(
      doc,
      size,
      weight
    )

    return (
      doc.splitTextToSize(
        clean(value),
        textWidth
      ).length *
      lineHeight
    )
  }

  height += 5

  height += measureText(
    amountInWords(data.grandTotal),
    8.2,
    3.8,
    width,
    "bold"
  )

  if (clean(data.bill.notes)) {
    height += 8

    height += measureText(
      data.bill.notes,
      8,
      3.8
    )
  }

  const paymentDetails =
    getPaymentDetails(data)

  if (paymentDetails.length) {
    height += 8

    paymentDetails.forEach(
      ([, value]) => {
        height += measureText(
          value,
          7.8,
          3.8,
          width - 27
        )
      }
    )
  }

  const terms = getTerms(data)

  if (terms) {
    height += 8

    height += measureText(
      terms,
      7.5,
      3.6
    )
  }

  return height
}

/* =====================================================
   DRAW NOTES
===================================================== */

function drawNotes(
  doc,
  data,
  y,
  width
) {
  sectionTitle(
    doc,
    "Amount in words",
    M,
    y
  )

  font(
    doc,
    8.2,
    "bold"
  )

  y = write(
    doc,
    amountInWords(data.grandTotal),
    M,
    y + 5,
    width,
    3.8
  )

  /* Invoice notes */

  if (clean(data.bill.notes)) {
    y += 3

    sectionTitle(
      doc,
      "Notes",
      M,
      y
    )

    font(
      doc,
      8,
      "normal"
    )

    y = write(
      doc,
      data.bill.notes,
      M,
      y + 5,
      width,
      3.8
    )
  }

  /* Payment information */

  const details =
    getPaymentDetails(data)

  if (details.length) {
    y += 3

    sectionTitle(
      doc,
      "Payment information",
      M,
      y
    )

    y += 5

    details.forEach(
      ([label, value]) => {
        font(
          doc,
          7.8,
          "normal",
          C.muted
        )

        doc.text(
          `${label}:`,
          M,
          y
        )

        font(
          doc,
          7.8,
          "normal"
        )

        y = write(
          doc,
          value,
          M + 27,
          y,
          width - 27,
          3.8
        )
      }
    )
  }

  /* Terms and conditions */

  const terms =
    getTerms(data)

  if (terms) {
    y += 3

    sectionTitle(
      doc,
      "Terms & Conditions",
      M,
      y
    )

    font(
      doc,
      7.5,
      "normal",
      C.muted
    )

    y = write(
      doc,
      terms,
      M,
      y + 5,
      width,
      3.6
    )
  }

  return y
}

/* =====================================================
   FINANCIAL SUMMARY

   FIXED:
   Grand Total line does not touch text.
   Consistent baseline and row spacing.
   Amounts always right aligned.
===================================================== */

function drawTotals(
  doc,
  data,
  y,
  x
) {
  const rightX =
    pageWidth(doc) - M

  const width =
    rightX - x

  const rows =
    getTotalRows(data)

  rows.forEach(
    ([label, value, type]) => {
      const isTotal =
        type === "total"

      const isPaid =
        type === "paid"

      /* Proper divider before Grand Total */

      if (isTotal) {
        y += 0.5

        line(
          doc,
          y - 2.5,
          x,
          rightX,
          C.line,
          0.2
        )

        y += 3.5
      }

      /* Financial label */

      font(
        doc,
        isTotal ? 10.5 : 8.5,
        isTotal ? "bold" : "normal",
        C.ink
      )

      fitFont(
        doc,
        label,
        width * 0.48,
        6.5
      )

      doc.text(
        label,
        x,
        y
      )

      /* Financial amount */

      const formatted =
        money(value)

      font(
        doc,
        isTotal ? 12 : 9,
        isTotal ? "bold" : "normal",

        isPaid
          ? C.green
          : C.ink
      )

      fitFont(
        doc,
        formatted,
        width * 0.49,
        6.5
      )

      doc.text(
        formatted,
        rightX,
        y,
        { align: "right" }
      )

      /* Proper divider after Grand Total */

      if (isTotal) {
        y += 3

        line(
          doc,
          y,
          x,
          rightX,
          C.line,
          0.15
        )

        y += 5
      } else {
        y += 5.5
      }
    }
  )

  /* Balance due */

  y += 2

  const boxHeight = 12

  const dueColor =
    data.due <= 0
      ? C.green
      : C.orange

  doc.setDrawColor(
    ...dueColor
  )

  doc.setLineWidth(0.4)

  doc.rect(
    x,
    y,
    width,
    boxHeight,
    "S"
  )

  /* Balance due label */

  font(
    doc,
    9.5,
    "bold",
    C.ink
  )

  fitFont(
    doc,
    "Balance due",
    width * 0.43,
    7
  )

  doc.text(
    "Balance due",
    x + 3,
    y + 7.6
  )

  /* Balance due amount */

  const formattedDue =
    money(data.due)

  font(
    doc,
    13,
    "bold",
    dueColor
  )

  fitFont(
    doc,
    formattedDue,
    width * 0.49 - 3,
    6.5
  )

  doc.text(
    formattedDue,
    rightX - 3,
    y + 7.6,
    { align: "right" }
  )

  return y + boxHeight
}

/* =====================================================
   LONG NOTES FALLBACK
===================================================== */

function drawLongNotes(
  doc,
  data,
  y,
  assets
) {
  const sections = [
    [
      "Amount in words",
      amountInWords(data.grandTotal),
    ],

    [
      "Notes",
      data.bill.notes,
    ],

    [
      "Payment information",
      getPaymentDetails(data)
        .map(
          ([label, value]) =>
            `${label}: ${value}`
        )
        .join("\n"),
    ],

    [
      "Terms & Conditions",
      getTerms(data),
    ],
  ].filter(
    ([, value]) => clean(value)
  )

  for (
    const [title, value]
    of sections
  ) {
    y = ensureSpace(
      doc,
      y,
      15,
      assets
    )

    sectionTitle(
      doc,
      title,
      M,
      y
    )

    y += 5

    font(
      doc,
      8,
      "normal"
    )

    const lines =
      doc.splitTextToSize(
        clean(value),
        contentWidth(doc)
      )

    for (const text of lines) {
      y = ensureSpace(
        doc,
        y,
        4,
        assets
      )

      font(doc, 8)

      doc.text(
        text,
        M,
        y
      )

      y += 4
    }

    y += 3
  }

  return y
}

/* =====================================================
   COMPLETE SUMMARY

   Updated height calculation matches
   the new financial summary spacing.
===================================================== */

function drawSummary(
  doc,
  data,
  assets,
  y
) {
  const CW =
    contentWidth(doc)

  const leftWidth =
    CW / 2 - 6

  const rightX =
    M + CW / 2 + 5

  const notesHeight =
    measureNotesHeight(
      doc,
      data,
      leftWidth
    )

  /* Corrected financial summary height */

  const totalsHeight =
    getTotalRows(data).reduce(
      (height, row) =>
        height +
        (
          row[2] === "total"
            ? 12
            : 5.5
        ),
      0
    ) + 14

  const requiredHeight =
    Math.max(
      notesHeight,
      totalsHeight
    ) + 23

  const maxPageContent =
    pageHeight(doc) -
    PAGE_TOP -
    FOOTER_SPACE

  /* Normal two-column summary */

  if (
    requiredHeight <= maxPageContent
  ) {
    y = ensureSpace(
      doc,
      y,
      requiredHeight,
      assets
    )

    const notesBottom =
      drawNotes(
        doc,
        data,
        y,
        leftWidth
      )

    const totalsBottom =
      drawTotals(
        doc,
        data,
        y,
        rightX
      )

    return Math.max(
      notesBottom,
      totalsBottom
    ) + 5
  }

  /* Long notes fallback */

  y = ensureSpace(
    doc,
    y,
    totalsHeight + 8,
    assets
  )

  y = drawTotals(
    doc,
    data,
    y,
    rightX
  ) + 8

  return drawLongNotes(
    doc,
    data,
    y,
    assets
  )
}

/* =====================================================
   SIGNATURE SECTION
===================================================== */

function drawSignatures(
  doc,
  assets,
  y
) {
  y = ensureSpace(
    doc,
    y,
    18,
    assets
  )

  const rightX =
    pageWidth(doc) - M

  const signature =
    assets.signature

  if (signature) {
    try {
      const scale = Math.min(
        40 / signature.width,
        8 / signature.height
      )

      const width =
        signature.width * scale

      const height =
        signature.height * scale

      doc.addImage(
        signature.data,
        "PNG",
        rightX - width,
        y,
        width,
        height
      )
    } catch {
      // Signature is optional.
    }
  }

  const baseline =
    y + 10

  /* Customer signature */

  line(
    doc,
    baseline,
    M,
    M + 53,
    C.charcoal,
    0.2
  )

  /* Authorized signature */

  line(
    doc,
    baseline,
    rightX - 53,
    rightX,
    C.charcoal,
    0.2
  )

  font(
    doc,
    7.5,
    "normal",
    C.muted
  )

  doc.text(
    "Customer signature",
    M,
    baseline + 4
  )

  doc.text(
    "Authorized signatory",
    rightX,
    baseline + 4,
    { align: "right" }
  )

  return baseline + 6
}

/* =====================================================
   CONTINUATION HEADER
===================================================== */

function drawContinuationHeader(
  doc,
  data,
  assets
) {
  const rightX =
    pageWidth(doc) - M

  const hasLogo = drawImage(
    doc,
    assets.shopLogo,
    M,
    5,
    8
  )

  const nameX =
    hasLogo
      ? M + 11
      : M

  font(
    doc,
    9,
    "bold"
  )

  fitFont(
    doc,
    data.shopName,
    85,
    6
  )

  doc.text(
    data.shopName,
    nameX,
    10
  )

  font(
    doc,
    8,
    "normal",
    C.muted
  )

  const label =
    `Invoice # ${data.billNumber}`

  fitFont(
    doc,
    label,
    75,
    6
  )

  doc.text(
    label,
    rightX,
    10,
    { align: "right" }
  )

  line(
    doc,
    16
  )
}

/* =====================================================
   PROFESSIONAL MINIMAL FOOTER
===================================================== */

function drawFooter(
  doc,
  assets,
  showBranding,
  currentPage,
  totalPages
) {
  const W =
    pageWidth(doc)

  const H =
    pageHeight(doc)

  const y =
    H - 14

  line(
    doc,
    y,
    M,
    W - M,
    C.line,
    0.15
  )

  /* Left footer */

  font(
    doc,
    6.5,
    "normal",
    C.muted
  )

  doc.text(
    "Computer-generated invoice",
    M,
    y + 6
  )

  /* Center branding */

  if (showBranding) {
    const label =
      "Powered by KhaataPro"

    const size = 5.5
    const gap = 2

    font(
      doc,
      7,
      "bold",
      C.muted
    )

    const textWidth =
      doc.getTextWidth(label)

    const totalWidth =
      textWidth +
      (
        assets.platformLogo
          ? size + gap
          : 0
      )

    const x =
      W / 2 - totalWidth / 2

    const drawn = drawImage(
      doc,
      assets.platformLogo,
      x,
      y + 2.5,
      size
    )

    doc.text(
      label,

      drawn
        ? x + size + gap
        : W / 2 - textWidth / 2,

      y + 6
    )
  }

  /* Right page number */

  font(
    doc,
    6.5,
    "normal",
    C.muted
  )

  doc.text(
    `${currentPage} / ${totalPages}`,
    W - M,
    y + 6,
    { align: "right" }
  )
}

/* =====================================================
   BUILD COMPLETE INVOICE PDF
===================================================== */

async function buildBillPDF(
  bill = {},
  items,
  shop = {},
  customer = null,
  options = {}
) {
  bill = bill || {}
  shop = shop || {}
  options = options || {}

  const data = prepareData(
    bill,
    items,
    shop,
    customer
  )

  const showBranding =
    options.showPlatformBranding !== false

  const showWatermark =
    showBranding &&
    options.showWatermark !== false

  /* Load original images */

  const [
    shopLogo,
    platformLogo,
    signature,
  ] = await Promise.all([
    loadImage(
      shop.logo_url ||
      shop.photo_url ||
      shop.logo,

      {
        circular: true,
        maxSize: 400,
      }
    ),

    showBranding
      ? loadImage(
          PLATFORM_LOGO,

          {
            circular: false,
            maxSize: 600,
          }
        )
      : Promise.resolve(null),

    loadImage(
      shop.signature_url ||
      shop.signature,

      {
        circular: false,
        maxSize: 400,
      }
    ),
  ])

  const watermark =
    showWatermark
      ? await createWatermarkImage(
          platformLogo
        )
      : null

  const assets = {
    shopLogo,
    platformLogo,
    signature,
    watermark,
  }

  /* Standard A4 portrait */

  const doc = new jsPDF({
    orientation: "portrait",

    unit: "mm",

    format: "a4",

    compress: true,

    putOnlyUsedFonts: true,
  })

  doc.setFont(
    "helvetica",
    "normal"
  )

  doc.setProperties({
    title:
      `Invoice ${data.billNumber}`,

    subject:
      `Invoice from ${data.shopName}`,

    author:
      data.shopName,

    creator:
      showBranding
        ? "KhaataPro"
        : data.shopName,
  })

  /* Background logo watermark */

  drawWatermark(
    doc,
    assets.watermark
  )

  /* Invoice header */

  let y = drawHeader(
    doc,
    data,
    assets.shopLogo,
    options
  )

  /* Fixed business address alignment */

  y = drawBusinessInfo(
    doc,
    data,
    y
  )

  /* Customer details */

  y = ensureSpace(
    doc,
    y,
    30,
    assets
  )

  y = drawCustomerInfo(
    doc,
    data,
    y
  )

  /* Invoice date / status */

  y = ensureSpace(
    doc,
    y,
    16,
    assets
  )

  y = drawMetadata(
    doc,
    data,
    y
  )

  /* Purchased products */

  y = drawItems(
    doc,
    data,
    assets,
    y
  )

  /* Fixed financial summary */

  y = drawSummary(
    doc,
    data,
    assets,
    y
  )

  /* Signatures */

  drawSignatures(
    doc,
    assets,
    y
  )

  /* Header and footer on every page */

  const totalPages =
    doc.getNumberOfPages()

  for (
    let page = 1;
    page <= totalPages;
    page++
  ) {
    doc.setPage(page)

    if (page > 1) {
      drawContinuationHeader(
        doc,
        data,
        assets
      )
    }

    drawFooter(
      doc,
      assets,
      showBranding,
      page,
      totalPages
    )
  }

  doc.setPage(1)

  return doc
}

/* =====================================================
   BROWSER DOWNLOAD FALLBACK
===================================================== */

function downloadBlob(
  blob,
  fileName
) {
  if (!blob || !blob.size) {
    throw new Error(
      "Generated PDF is empty."
    )
  }

  const url =
    URL.createObjectURL(blob)

  const anchor =
    document.createElement("a")

  anchor.href = url
  anchor.download = fileName
  anchor.style.display = "none"

  document.body.appendChild(anchor)

  try {
    anchor.click()
  } finally {
    anchor.remove()

    setTimeout(() => {
      URL.revokeObjectURL(url)
    }, 30000)
  }
}

/* =====================================================
   GENERATE AND DOWNLOAD PDF
===================================================== */

export async function generateBillPDF(
  bill,
  items,
  shop,
  customer,
  options = {}
) {
  try {
    const doc = await buildBillPDF(
      bill,
      items,
      shop,
      customer,
      options
    )

    const fileName =
      `${safeName(
        bill?.bill_number
      )}.pdf`

    try {
      doc.save(fileName)
    } catch {
      downloadBlob(
        doc.output("blob"),
        fileName
      )
    }

    return doc
  } catch (error) {
    console.error(
      "KhaataPro PDF generation failed:",
      error
    )

    throw error
  }
}

/* =====================================================
   CREATE PDF BLOB
===================================================== */

export async function createBillPDFBlob(
  bill,
  items,
  shop,
  customer,
  options = {}
) {
  const doc = await buildBillPDF(
    bill,
    items,
    shop,
    customer,
    options
  )

  return doc.output("blob")
}

/* =====================================================
   SHARE INVOICE PDF
===================================================== */

export async function shareBillPDF(
  bill,
  items,
  shop,
  customer,
  options = {}
) {
  const blob = await createBillPDFBlob(
    bill,
    items,
    shop,
    customer,
    options
  )

  const fileName =
    `${safeName(
      bill?.bill_number
    )}.pdf`

  let file = null
  let canShare = false

  try {
    file = new File(
      [blob],
      fileName,

      {
        type: "application/pdf",
      }
    )

    canShare =
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({
        files: [file],
      })
  } catch {
    canShare = false
  }

  if (canShare && file) {
    try {
      await navigator.share({
        files: [file],

        title:
          `Invoice ${clean(
            bill?.bill_number
          )}`,

        text:
          `Invoice from ${
            clean(shop?.name) ||
            "our shop"
          }`,
      })

      return {
        shared: true,
        fileName,
      }
    } catch (error) {
      if (
        error?.name === "AbortError"
      ) {
        return {
          shared: false,
          cancelled: true,
          fileName,
        }
      }
    }
  }

  downloadBlob(
    blob,
    fileName
  )

  return {
    shared: false,
    downloaded: true,
    fileName,
  }
}

/* =====================================================
   DEFAULT EXPORT
===================================================== */

export default generateBillPDF