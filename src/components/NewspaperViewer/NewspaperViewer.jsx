import { useEffect, useRef, useState } from "react"
import * as pdfjsLib from "pdfjs-dist/build/pdf.mjs"

import CropEditor from "./CropEditor"
import "./NewspaperViewer.css"

const PDFJS_VERSION = "6.2.108"

const PDF_WORKER_URL =
  `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.worker.min.mjs`

const PDF_WASM_URL =
  `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/wasm/`

pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER_URL

// Canvas safety limits
const MAX_RENDER_PIXELS = 24000000
const MAX_RENDER_WIDTH = 5000
const MAX_RENDER_HEIGHT = 9000

const MIN_ZOOM = 0.6
const MAX_ZOOM = 2.5

// High-quality PDF rendering
const MIN_RENDER_SCALE = 2.5
const MAX_DEVICE_PIXEL_RATIO = 3

const SITE_URL = "https://shubhodayam-bharath.vercel.app"

function getPdfUrl(edition) {
  if (!edition) return ""

  if (
    typeof edition.pdf_path === "string" &&
    /^https?:\/\//i.test(edition.pdf_path)
  ) {
    return edition.pdf_path
  }

  return edition.pdf_url || edition.pdfUrl || edition.url || ""
}

function formatEditionDate(date) {
  if (!date) return ""

  const parts = date.split("-")
  if (parts.length !== 3) return date

  const [year, month, day] = parts

  const parsedDate = new Date(
    Number(year),
    Number(month) - 1,
    Number(day)
  )

  if (Number.isNaN(parsedDate.getTime())) return date

  return parsedDate.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  })
}

const SOCIAL_PLATFORMS = [
  {
    name: "Facebook",
    icon: "f",
    className: "facebook",
    url: (url) =>
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
  },
  {
    name: "X",
    icon: "𝕏",
    className: "twitter",
    url: (url, text) =>
      `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`,
  },
  {
    name: "WhatsApp",
    icon: "◉",
    className: "whatsapp",
    url: (url, text) =>
      `https://api.whatsapp.com/send?text=${encodeURIComponent(`${text} ${url}`)}`,
  },
  {
    name: "LinkedIn",
    icon: "in",
    className: "linkedin",
    url: (url) =>
      `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`,
  },
  {
    name: "Telegram",
    icon: "➤",
    className: "telegram",
    url: (url, text) =>
      `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`,
  },
]

function NewspaperViewer({ edition }) {
  const containerRef = useRef(null)
  const canvasRef = useRef(null)
  const pdfRef = useRef(null)
  const renderTaskRef = useRef(null)

  // Pinch zoom references
  const touchStartDistanceRef = useRef(null)
  const touchStartZoomRef = useRef(1)
  const pendingPinchZoomRef = useRef(1)
  const zoomRef = useRef(1)

  const [pdfDocument, setPdfDocument] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  const [currentPage, setCurrentPage] = useState(1)
  const [totalPages, setTotalPages] = useState(0)
  const [zoom, setZoom] = useState(1)

  const [cropOpen, setCropOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [sharePreview, setSharePreview] = useState("")
  const [shareMessage, setShareMessage] = useState("")

  const [containerSize, setContainerSize] = useState({
    width: 0,
    height: 0,
  })

  // Keep the latest zoom available to native touch listeners.
  zoomRef.current = zoom

  const editionDate = edition?.date || ""

  const editionTitle =
    edition?.title || "SHUBHODAYAM BHARATH"

  const displayDate = formatEditionDate(editionDate)
  const pdfUrl = getPdfUrl(edition)

  const shareUrl = editionDate
    ? `${SITE_URL}/share/${editionDate}`
    : SITE_URL

  const shareText =
    `Read the ${displayDate || editionDate} edition of Shubhodayam Bharath.`

  // =========================================================
  // LOAD PDF
  // =========================================================

  useEffect(() => {
    let cancelled = false
    let loadingTask = null

    async function loadPdf() {
      try {
        setLoading(true)
        setError("")
        setPdfDocument(null)
        setCurrentPage(1)
        setTotalPages(0)
        setZoom(1)

        if (!edition) {
          setError("Newspaper edition is not available.")
          setLoading(false)
          return
        }

        const url = getPdfUrl(edition)

        if (!url) {
          setError(
            "The PDF for this edition has not been uploaded yet."
          )
          setLoading(false)
          return
        }

        console.log("NEWSPAPER PDF URL:", url)

        pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER_URL

        loadingTask = pdfjsLib.getDocument({
          url,
          rangeChunkSize: 65536,
          disableAutoFetch: false,
          disableStream: false,
          wasmUrl: PDF_WASM_URL,
          httpHeaders: {},
          withCredentials: false,
        })

        const pdf = await loadingTask.promise

        if (cancelled) {
          try {
            await pdf.destroy()
          } catch {
            // Ignore cleanup errors.
          }

          return
        }

        console.log("PDF LOADED. TOTAL PAGES:", pdf.numPages)

        pdfRef.current = pdf
        setPdfDocument(pdf)
        setTotalPages(pdf.numPages)
        setCurrentPage(1)
        setLoading(false)
      } catch (err) {
        console.error("NEWSPAPER PDF LOAD ERROR:", err)

        if (cancelled) return

        setPdfDocument(null)
        setLoading(false)

        setError(
          err?.message || "Unable to load the newspaper PDF."
        )
      }
    }

    loadPdf()

    return () => {
      cancelled = true

      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel()
        } catch {
          // Ignore.
        }

        renderTaskRef.current = null
      }

      const oldPdf = pdfRef.current
      pdfRef.current = null

      if (oldPdf && typeof oldPdf.destroy === "function") {
        try {
          const result = oldPdf.destroy()

          if (result?.catch) {
            result.catch(() => {})
          }
        } catch {
          // Ignore.
        }
      }

      if (
        loadingTask &&
        typeof loadingTask.destroy === "function"
      ) {
        try {
          loadingTask.destroy()
        } catch {
          // Ignore.
        }
      }
    }
  }, [edition])

  // =========================================================
  // WATCH CONTAINER SIZE
  // =========================================================

  useEffect(() => {
    const element = containerRef.current

    if (!element) return

    function updateSize() {
      const rect = element.getBoundingClientRect()

      setContainerSize({
        width: rect.width,
        height: rect.height,
      })
    }

    updateSize()

    const resizeObserver = new ResizeObserver(updateSize)

    resizeObserver.observe(element)

    window.addEventListener("resize", updateSize)

    return () => {
      resizeObserver.disconnect()
      window.removeEventListener("resize", updateSize)
    }
  }, [])

  // =========================================================
  // NATIVE TOUCH HANDLING
  //
  // One finger: normal webpage scrolling.
  // Two fingers: smooth visual pinch preview.
  // After releasing: PDF is rendered again at final zoom.
  // =========================================================

  useEffect(() => {
    const element = containerRef.current

    if (!element) return

    function getTouchDistance(touch1, touch2) {
      const dx = touch1.clientX - touch2.clientX
      const dy = touch1.clientY - touch2.clientY

      return Math.sqrt(dx * dx + dy * dy)
    }

    function handleNativeTouchStart(event) {
      if (event.touches.length !== 2) return

      touchStartDistanceRef.current = getTouchDistance(
        event.touches[0],
        event.touches[1]
      )

      touchStartZoomRef.current = zoomRef.current
      pendingPinchZoomRef.current = zoomRef.current

      const canvas = canvasRef.current

      if (canvas) {
        canvas.style.transition = "none"
        canvas.style.transformOrigin = "center center"
        canvas.style.transform = "scale(1)"
      }
    }

    function handleNativeTouchMove(event) {
      // Preserve normal one-finger webpage scrolling.
      if (event.touches.length !== 2) return

      const startDistance = touchStartDistanceRef.current

      if (!startDistance) return

      const currentDistance = getTouchDistance(
        event.touches[0],
        event.touches[1]
      )

      if (!currentDistance) return

      // Prevent browser zoom during our two-finger gesture.
      if (event.cancelable) {
        event.preventDefault()
      }

      const ratio = currentDistance / startDistance

      const newZoom = touchStartZoomRef.current * ratio

      const clampedZoom = Math.min(
        MAX_ZOOM,
        Math.max(MIN_ZOOM, newZoom)
      )

      // Store zoom without repeatedly restarting PDF rendering.
      pendingPinchZoomRef.current = clampedZoom

      // Smooth preview using the existing canvas.
      const previewScale =
        clampedZoom / touchStartZoomRef.current

      const canvas = canvasRef.current

      if (canvas) {
        canvas.style.transformOrigin = "center center"
        canvas.style.transform = `scale(${previewScale})`
      }
    }

    function finishPinchZoom() {
      if (touchStartDistanceRef.current === null) return

      touchStartDistanceRef.current = null

      const canvas = canvasRef.current

      if (canvas) {
        canvas.style.transform = "none"
        canvas.style.transition = "none"
      }

      // Start a new high-quality PDF render after the gesture.
      setZoom(pendingPinchZoomRef.current)
    }

    function handleNativeTouchEnd(event) {
      if (event.touches.length < 2) {
        finishPinchZoom()
      }
    }

    element.addEventListener(
      "touchstart",
      handleNativeTouchStart,
      { passive: true }
    )

    element.addEventListener(
      "touchmove",
      handleNativeTouchMove,
      { passive: false }
    )

    element.addEventListener(
      "touchend",
      handleNativeTouchEnd,
      { passive: true }
    )

    element.addEventListener(
      "touchcancel",
      finishPinchZoom,
      { passive: true }
    )

    return () => {
      element.removeEventListener(
        "touchstart",
        handleNativeTouchStart
      )

      element.removeEventListener(
        "touchmove",
        handleNativeTouchMove
      )

      element.removeEventListener(
        "touchend",
        handleNativeTouchEnd
      )

      element.removeEventListener(
        "touchcancel",
        finishPinchZoom
      )
    }
  }, [])

  // =========================================================
  // CENTER CANVAS
  // =========================================================

  function centerCanvas() {
    const container = containerRef.current
    const canvas = canvasRef.current

    if (!container || !canvas) return

    const left = Math.max(
      0,
      (container.clientWidth - canvas.clientWidth) / 2
    )

    const top = Math.max(
      0,
      (container.clientHeight - canvas.clientHeight) / 2
    )

    canvas.style.marginLeft = `${left}px`
    canvas.style.marginTop = `${top}px`
  }

  // =========================================================
  // RENDER PDF PAGE AT HIGH RESOLUTION
  // =========================================================

  useEffect(() => {
    let cancelled = false

    async function renderPage() {
      const pdf = pdfRef.current
      const canvas = canvasRef.current

      if (!pdf || !canvas || !totalPages) return

      if (currentPage < 1 || currentPage > totalPages) {
        return
      }

      try {
        // Cancel previous rendering.
        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel()
          } catch {
            // Ignore.
          }

          renderTaskRef.current = null
        }

        const page = await pdf.getPage(currentPage)

        if (cancelled) return

        const baseViewport = page.getViewport({
          scale: 1,
        })

        const pageWidth = baseViewport.width
        const pageHeight = baseViewport.height

        const availableWidth =
          containerSize.width > 20
            ? containerSize.width - 20
            : window.innerWidth - 20

        const availableHeight =
          containerSize.height > 20
            ? containerSize.height - 20
            : window.innerHeight * 0.75

        const widthScale = availableWidth / pageWidth
        const heightScale = availableHeight / pageHeight

        const isMobile = window.innerWidth <= 600

        let fitScale = isMobile
          ? widthScale
          : Math.min(widthScale, heightScale)

        if (!Number.isFinite(fitScale)) {
          fitScale = 1
        }

        fitScale = Math.max(fitScale, 0.1)

        // Actual visible page size.
        const visualScale = fitScale * zoom

        // Device pixel density.
        const devicePixelRatio = Math.min(
          MAX_DEVICE_PIXEL_RATIO,
          Math.max(1, window.devicePixelRatio || 1)
        )

        const qualityScale = Math.max(
          MIN_RENDER_SCALE,
          devicePixelRatio
        )

        // High-resolution rendering scale.
        let renderScale = visualScale * qualityScale

        let renderWidth = pageWidth * renderScale
        let renderHeight = pageHeight * renderScale

        // Maximum total canvas pixels.
        const totalPixels = renderWidth * renderHeight

        if (totalPixels > MAX_RENDER_PIXELS) {
          const reduction = Math.sqrt(
            MAX_RENDER_PIXELS / totalPixels
          )

          renderScale *= reduction
        }

        // Maximum canvas width.
        renderWidth = pageWidth * renderScale

        if (renderWidth > MAX_RENDER_WIDTH) {
          renderScale *= MAX_RENDER_WIDTH / renderWidth
        }

        // Maximum canvas height.
        renderHeight = pageHeight * renderScale

        if (renderHeight > MAX_RENDER_HEIGHT) {
          renderScale *= MAX_RENDER_HEIGHT / renderHeight
        }

        const displayViewport = page.getViewport({
          scale: visualScale,
        })

        const renderViewport = page.getViewport({
          scale: renderScale,
        })

        // Clear pinch preview before drawing the new page.
        canvas.style.transform = "none"
        canvas.style.transformOrigin = "center center"

        // High-resolution canvas dimensions.
        canvas.width = Math.max(
          1,
          Math.ceil(renderViewport.width)
        )

        canvas.height = Math.max(
          1,
          Math.ceil(renderViewport.height)
        )

        // Actual visible dimensions.
        canvas.style.width =
          `${displayViewport.width}px`

        canvas.style.height =
          `${displayViewport.height}px`

        const context = canvas.getContext("2d", {
          alpha: false,
        })

        if (!context) {
          throw new Error("Unable to create PDF canvas.")
        }

        context.fillStyle = "#ffffff"

        context.fillRect(
          0,
          0,
          canvas.width,
          canvas.height
        )

        const renderTask = page.render({
          canvasContext: context,
          viewport: renderViewport,
          intent: "display",
        })

        renderTaskRef.current = renderTask

        await renderTask.promise

        if (cancelled) return

        renderTaskRef.current = null

        console.log("PDF PAGE RENDERED:", {
          page: currentPage,
          zoom,
          devicePixelRatio,
          renderScale,
          canvasWidth: canvas.width,
          canvasHeight: canvas.height,
        })

        requestAnimationFrame(() => {
          if (!cancelled) {
            centerCanvas()
          }
        })
      } catch (err) {
        if (
          err?.name === "RenderingCancelledException"
        ) {
          return
        }

        console.error("PDF PAGE RENDER ERROR:", err)

        if (!cancelled) {
          setError(
            err?.message ||
              "Unable to display this newspaper page."
          )
        }
      }
    }

    renderPage()

    return () => {
      cancelled = true

      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel()
        } catch {
          // Ignore.
        }

        renderTaskRef.current = null
      }
    }
  }, [
    pdfDocument,
    currentPage,
    zoom,
    totalPages,
    containerSize.width,
    containerSize.height,
  ])

  // =========================================================
  // PAGE NAVIGATION
  // =========================================================

  function previousPage() {
    setCurrentPage((page) => Math.max(1, page - 1))
  }

  function nextPage() {
    setCurrentPage((page) =>
      Math.min(totalPages, page + 1)
    )
  }

  function selectPage(event) {
    const page = Number(event.target.value)

    if (Number.isInteger(page)) {
      setCurrentPage(
        Math.min(totalPages, Math.max(1, page))
      )
    }
  }

  // =========================================================
  // KEYBOARD NAVIGATION
  // =========================================================

  useEffect(() => {
    function handleKeyDown(event) {
      if (cropOpen || shareOpen) return

      if (
        event.target instanceof HTMLElement &&
        ["INPUT", "SELECT", "TEXTAREA"].includes(
          event.target.tagName
        )
      ) {
        return
      }

      if (event.key === "ArrowLeft") previousPage()
      if (event.key === "ArrowRight") nextPage()
      if (event.key === "Escape") setShareOpen(false)
    }

    window.addEventListener("keydown", handleKeyDown)

    return () => {
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [cropOpen, shareOpen, totalPages])

  // =========================================================
  // ZOOM CONTROLS
  // =========================================================

  function zoomOut() {
    setZoom((value) =>
      Math.max(
        MIN_ZOOM,
        Number((value - 0.1).toFixed(2))
      )
    )
  }

  function zoomIn() {
    setZoom((value) =>
      Math.min(
        MAX_ZOOM,
        Number((value + 0.1).toFixed(2))
      )
    )
  }

  function resetView() {
    setZoom(1)
    setCurrentPage(1)

    requestAnimationFrame(centerCanvas)
  }

  // =========================================================
  // CROP EDITOR
  // =========================================================

  function openCropEditor() {
    if (pdfDocument) {
      setCropOpen(true)
    }
  }

  function closeCropEditor() {
    setCropOpen(false)
  }

  // =========================================================
  // OPEN PDF
  // =========================================================

  function openNewspaperPdf() {
    if (!pdfUrl) return

    window.open(
      pdfUrl,
      "_blank",
      "noopener,noreferrer"
    )
  }

  // =========================================================
  // DOWNLOAD PDF
  // =========================================================

  function downloadNewspaper() {
    if (!pdfUrl) return

    const link = document.createElement("a")

    link.href = pdfUrl

    link.download =
      `${editionDate}-shubhodayam-bharath.pdf`

    link.target = "_blank"
    link.rel = "noopener noreferrer"

    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // =========================================================
  // PRINT NEWSPAPER
  // =========================================================

  function printNewspaper() {
    if (!pdfUrl) return

    window.open(
      pdfUrl,
      "_blank",
      "noopener,noreferrer"
    )
  }

  // =========================================================
  // EMAIL NEWSPAPER
  // =========================================================

  function emailNewspaper() {
    const subject = encodeURIComponent(
      `Shubhodayam Bharath - ${displayDate || editionDate}`
    )

    const body = encodeURIComponent(
      `${shareText}\n\nRead the newspaper here:\n${shareUrl}`
    )

    window.location.href =
      `mailto:?subject=${subject}&body=${body}`
  }

  // =========================================================
  // SOCIAL SHARING
  // =========================================================

  function shareOnPlatform(platform) {
    const platformUrl = platform.url(
      shareUrl,
      shareText
    )

    window.open(
      platformUrl,
      "_blank",
      "noopener,noreferrer,width=700,height=600"
    )
  }

  // =========================================================
  // COPY NEWSPAPER LINK
  // =========================================================

  async function copyNewspaperLink() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl)

        setShareMessage("Newspaper link copied!")

        setTimeout(() => {
          setShareMessage("")
        }, 2500)
      } else {
        window.prompt(
          "Copy newspaper link:",
          shareUrl
        )
      }
    } catch (err) {
      console.error("COPY LINK ERROR:", err)

      window.prompt(
        "Copy newspaper link:",
        shareUrl
      )
    }
  }

  // =========================================================
  // OPEN SHARE POPUP
  // =========================================================

  function openSharePopup() {
    try {
      const canvas = canvasRef.current

      if (canvas && canvas.width > 0) {
        setSharePreview(
          canvas.toDataURL("image/jpeg", 0.8)
        )
      } else {
        setSharePreview("")
      }
    } catch (err) {
      console.error("SHARE PREVIEW ERROR:", err)
      setSharePreview("")
    }

    setShareOpen(true)
  }

  function closeSharePopup() {
    setShareOpen(false)
  }

  // =========================================================
  // LOADING
  // =========================================================

  if (loading) {
    return (
      <section className="newspaper-viewer">
        <div className="newspaper-viewer-loading">
          <div className="newspaper-spinner"></div>
          <h3>Loading newspaper...</h3>
          <p>Shubhodayam Bharath</p>
        </div>
      </section>
    )
  }

  // =========================================================
  // ERROR
  // =========================================================

  if (error) {
    return (
      <section className="newspaper-viewer">
        <div className="newspaper-viewer-error">
          <div className="newspaper-error-icon">!</div>

          <h3>Unable to load newspaper</h3>

          <p>{error}</p>

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="newspaper-retry-button"
          >
            Try Again
          </button>
        </div>
      </section>
    )
  }

  // =========================================================
  // CROP EDITOR
  // =========================================================

  if (cropOpen) {
    return (
      <CropEditor
        pdfDocument={pdfDocument}
        pdf={pdfDocument}
        edition={edition}
        pageNumber={currentPage}
        onClose={closeCropEditor}
      />
    )
  }

  // =========================================================
  // MAIN VIEWER
  // =========================================================

  return (
    <section className="newspaper-viewer">

      {/* PDF VIEWER */}

      <div
        ref={containerRef}
        className="newspaper-pdf-container"
      >
        <canvas
          ref={canvasRef}
          className="newspaper-pdf-canvas"
        />

        <button
          type="button"
          onClick={previousPage}
          disabled={currentPage <= 1}
          className="newspaper-paper-nav newspaper-paper-nav-prev"
          aria-label="Previous newspaper page"
          title="Previous page"
        >
          <span className="paper-nav-arrow">‹</span>
        </button>

        <button
          type="button"
          onClick={nextPage}
          disabled={currentPage >= totalPages}
          className="newspaper-paper-nav newspaper-paper-nav-next"
          aria-label="Next newspaper page"
          title="Next page"
        >
          <span className="paper-nav-arrow">›</span>
        </button>
      </div>

      <div className="newspaper-page-indicator">
        Showing page {currentPage} of {totalPages}
      </div>

      {shareMessage && (
        <div className="newspaper-share-message">
          {shareMessage}
        </div>
      )}

      {/* ZOOM CONTROLS */}

      <div className="newspaper-toolbar">
        <div className="viewer-toolbar-label">
          VIEW CONTROLS
        </div>

        <button
          type="button"
          onClick={zoomOut}
          disabled={zoom <= MIN_ZOOM}
          className="viewer-nav-button"
          aria-label="Zoom out"
          title="Zoom out"
        >
          −
        </button>

        <span className="viewer-zoom-value">
          {Math.round(zoom * 100)}%
        </span>

        <button
          type="button"
          onClick={zoomIn}
          disabled={zoom >= MAX_ZOOM}
          className="viewer-nav-button"
          aria-label="Zoom in"
          title="Zoom in"
        >
          +
        </button>

        <button
          type="button"
          onClick={resetView}
          className="viewer-reset-button"
        >
          Reset
        </button>
      </div>

      {/* PDF ACTIONS */}

      <div className="newspaper-action-bar">

        <div className="newspaper-page-control">
          <label htmlFor="newspaper-page-select">
            Page
          </label>

          <select
            id="newspaper-page-select"
            value={currentPage}
            onChange={selectPage}
            aria-label="Select newspaper page"
          >
            {Array.from(
              { length: totalPages },
              (_, index) => index + 1
            ).map((page) => (
              <option key={page} value={page}>
                Page {page}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={previousPage}
          disabled={currentPage <= 1}
          className="newspaper-action-button page-action"
          title="Previous page"
        >
          <span className="newspaper-action-icon">‹</span>
          <span className="action-label">Previous</span>
        </button>

        <button
          type="button"
          onClick={nextPage}
          disabled={currentPage >= totalPages}
          className="newspaper-action-button page-action"
          title="Next page"
        >
          <span className="newspaper-action-icon">›</span>
          <span className="action-label">Next</span>
        </button>

        <button
          type="button"
          onClick={openNewspaperPdf}
          className="newspaper-action-button pdf-action"
          disabled={!pdfUrl}
          title="Open original PDF"
        >
          <span className="newspaper-action-icon">▣</span>
          <span className="action-label">View PDF</span>
        </button>

        <button
          type="button"
          onClick={downloadNewspaper}
          className="newspaper-action-button pdf-action"
          disabled={!pdfUrl}
          title="Download newspaper"
        >
          <span className="newspaper-action-icon">↓</span>
          <span className="action-label">Download</span>
        </button>

        <button
          type="button"
          onClick={openCropEditor}
          className="newspaper-action-button crop-action"
          disabled={!pdfDocument}
          title="Crop newspaper"
        >
          <span className="newspaper-action-icon">✂</span>
          <span className="action-label">Crop</span>
        </button>

        <a
          href="/calendar"
          className="newspaper-action-button calendar-action"
          title="Open calendar"
        >
          <span className="newspaper-action-icon">▦</span>
          <span className="action-label">Calendar</span>
        </a>

        <button
          type="button"
          onClick={openSharePopup}
          className="newspaper-action-button share-action"
          title="Share newspaper"
        >
          <span className="newspaper-action-icon">↗️</span>
          <span className="action-label">Share</span>
        </button>
      </div>

      {/* SOCIAL MEDIA */}

      <div className="newspaper-social-section">
        <span className="newspaper-social-heading">
          Share this newspaper
        </span>

        <div className="newspaper-social-row">
          {SOCIAL_PLATFORMS.map((platform) => (
            <button
              key={platform.name}
              type="button"
              className={`newspaper-social-button ${platform.className}`}
              onClick={() => shareOnPlatform(platform)}
              aria-label={`Share on ${platform.name}`}
              title={platform.name}
            >
              <span className="social-brand-icon">
                {platform.icon}
              </span>

              <span className="social-brand-name">
                {platform.name}
              </span>
            </button>
          ))}

          <button
            type="button"
            className="newspaper-social-button print"
            onClick={printNewspaper}
            aria-label="Print newspaper"
            title="Print"
          >
            <span className="social-brand-icon">▣</span>
            <span className="social-brand-name">Print</span>
          </button>

          <button
            type="button"
            className="newspaper-social-button email"
            onClick={emailNewspaper}
            aria-label="Email newspaper"
            title="Email"
          >
            <span className="social-brand-icon">✉</span>
            <span className="social-brand-name">Email</span>
          </button>
        </div>
      </div>

      {/* SHARE POPUP */}

      {shareOpen && (
        <div
          className="newspaper-share-overlay"
          onClick={closeSharePopup}
        >
          <div
            className="newspaper-share-popup"
            role="dialog"
            aria-modal="true"
            aria-labelledby="newspaper-share-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="share-popup-header">
              <div>
                <h2 id="newspaper-share-title">
                  Share Newspaper
                </h2>

                <p>Shubhodayam Bharath</p>
              </div>

              <button
                type="button"
                onClick={closeSharePopup}
                className="share-popup-close"
                aria-label="Close share popup"
              >
                ×
              </button>
            </div>

            <div className="share-popup-preview">
              {sharePreview ? (
                <img
                  src={sharePreview}
                  alt="Newspaper page preview"
                />
              ) : (
                <div className="share-preview-placeholder">
                  SHUBHODAYAM BHARATH
                </div>
              )}

              <div className="share-preview-details">
                <h3>{editionTitle}</h3>

                <p>
                  Edition: {displayDate || editionDate}
                </p>

                <span>{totalPages} Pages</span>
              </div>
            </div>

            <div className="share-popup-link-section">
              <label>Newspaper link</label>

              <div className="share-popup-link-row">
                <input
                  type="text"
                  value={shareUrl}
                  readOnly
                  aria-label="Newspaper sharing link"
                  onFocus={(event) => event.target.select()}
                />

                <button
                  type="button"
                  onClick={copyNewspaperLink}
                  className="share-copy-button"
                >
                  Copy Link
                </button>
              </div>
            </div>

            <div className="share-popup-social-section">
              <h3>Share with friends</h3>

              <div className="share-popup-social-grid">
                {SOCIAL_PLATFORMS.map((platform) => (
                  <button
                    key={platform.name}
                    type="button"
                    className={`share-popup-social-button ${platform.className}`}
                    onClick={() => shareOnPlatform(platform)}
                  >
                    <span>{platform.icon}</span>
                    {platform.name}
                  </button>
                ))}

                <button
                  type="button"
                  className="share-popup-social-button email"
                  onClick={emailNewspaper}
                >
                  <span>✉</span>
                  Email
                </button>
              </div>
            </div>

            <div className="share-popup-footer">
              <button
                type="button"
                onClick={openNewspaperPdf}
                className="share-popup-open-button"
                disabled={!pdfUrl}
              >
                <span>↗️</span>
                Open Newspaper
              </button>

              <button
                type="button"
                onClick={downloadNewspaper}
                className="share-popup-download-button"
                disabled={!pdfUrl}
              >
                <span>↓</span>
                Download PDF
              </button>
            </div>

            <button
              type="button"
              onClick={closeSharePopup}
              className="share-popup-done-button"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

export default NewspaperViewer