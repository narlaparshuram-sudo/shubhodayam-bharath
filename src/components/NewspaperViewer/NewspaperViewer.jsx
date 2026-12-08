import { useEffect, useRef, useState } from "react"
import * as pdfjsLib from "pdfjs-dist/build/pdf.mjs"

import CropEditor from "./CropEditor"
import "./NewspaperViewer.css"

// ==========================================================
// PDF.JS WORKER
// ==========================================================

const PDFJS_VERSION = "6.2.108"

const PDF_WORKER_URL =
  `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.worker.min.mjs`

const PDF_WASM_URL =
  `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/wasm/`

pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER_URL

// ==========================================================
// CONSTANTS
// ==========================================================

const MAX_RENDER_PIXELS = 24000000
const MAX_RENDER_WIDTH = 5000
const MAX_RENDER_HEIGHT = 9000

const MIN_ZOOM = 0.6
const MAX_ZOOM = 2.5
const HIGH_QUALITY_SCALE = 2.5

const SITE_URL = "https://shubhodayam-bharath.vercel.app"

// ==========================================================
// HELPER
// ==========================================================

function getPdfUrl(edition) {
  if (!edition) return ""

  if (
    typeof edition.pdf_path === "string" &&
    /^https?:\/\//i.test(edition.pdf_path)
  ) {
    return edition.pdf_path
  }

  return (
    edition.pdf_url ||
    edition.pdfUrl ||
    edition.url ||
    ""
  )
}

// ==========================================================
// COMPONENT
// ==========================================================

function NewspaperViewer({ edition }) {
  const containerRef = useRef(null)
  const canvasRef = useRef(null)

  const pdfRef = useRef(null)
  const renderTaskRef = useRef(null)

  const [pdfDocument, setPdfDocument] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  const [currentPage, setCurrentPage] = useState(1)
  const [totalPages, setTotalPages] = useState(0)

  const [zoom, setZoom] = useState(1)
  const [cropOpen, setCropOpen] = useState(false)

  const [containerSize, setContainerSize] = useState({
    width: 0,
    height: 0,
  })

  const [shareMessage, setShareMessage] = useState("")

  const editionDate = edition?.date || ""
  const pdfUrl = getPdfUrl(edition)

  const shareUrl = editionDate
    ? `${SITE_URL}/share/${editionDate}`
    : SITE_URL

  // ========================================================
  // LOAD PDF
  // ========================================================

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

        pdfjsLib.GlobalWorkerOptions.workerSrc =
          PDF_WORKER_URL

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

        console.log(
          "PDF LOADED. TOTAL PAGES:",
          pdf.numPages
        )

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
          err?.message ||
            "Unable to load the newspaper PDF."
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
          if (result?.catch) result.catch(() => {})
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

  // ========================================================
  // WATCH CONTAINER SIZE
  // ========================================================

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

  // ========================================================
  // CENTER CANVAS
  // ========================================================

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

  // ========================================================
  // RENDER CURRENT PAGE
  // ========================================================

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

        const baseViewport = page.getViewport({ scale: 1 })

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

        let fitScale = Math.min(widthScale, heightScale)

        if (!Number.isFinite(fitScale)) {
          fitScale = 1
        }

        fitScale = Math.max(fitScale, 0.1)

        const visualScale = fitScale * zoom

        let renderScale = visualScale * HIGH_QUALITY_SCALE

        let renderWidth = pageWidth * renderScale
        let renderHeight = pageHeight * renderScale

        const totalPixels = renderWidth * renderHeight

        if (totalPixels > MAX_RENDER_PIXELS) {
          const reduction = Math.sqrt(
            MAX_RENDER_PIXELS / totalPixels
          )

          renderScale *= reduction
          renderWidth = pageWidth * renderScale
          renderHeight = pageHeight * renderScale
        }

        if (renderWidth > MAX_RENDER_WIDTH) {
          renderScale *= MAX_RENDER_WIDTH / renderWidth
        }

        if (renderHeight > MAX_RENDER_HEIGHT) {
          renderScale *= MAX_RENDER_HEIGHT / renderHeight
        }

        const displayViewport = page.getViewport({
          scale: visualScale,
        })

        const renderViewport = page.getViewport({
          scale: renderScale,
        })

        canvas.width = Math.max(
          1,
          Math.floor(renderViewport.width)
        )

        canvas.height = Math.max(
          1,
          Math.floor(renderViewport.height)
        )

        canvas.style.width = `${displayViewport.width}px`
        canvas.style.height = `${displayViewport.height}px`

        const context = canvas.getContext("2d", {
          alpha: false,
        })

        if (!context) {
          throw new Error("Unable to create PDF canvas.")
        }

        context.fillStyle = "#ffffff"
        context.fillRect(0, 0, canvas.width, canvas.height)

        const renderTask = page.render({
          canvasContext: context,
          viewport: renderViewport,
          intent: "display",
        })

        renderTaskRef.current = renderTask

        await renderTask.promise

        if (cancelled) return

        renderTaskRef.current = null

        requestAnimationFrame(() => {
          if (!cancelled) centerCanvas()
        })
      } catch (err) {
        if (err?.name === "RenderingCancelledException") {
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

  // ========================================================
  // PAGE NAVIGATION
  // ========================================================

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

  // ========================================================
  // KEYBOARD NAVIGATION
  // ========================================================

  useEffect(() => {
    function handleKeyDown(event) {
      if (cropOpen) return

      if (event.key === "ArrowLeft") previousPage()
      if (event.key === "ArrowRight") nextPage()
    }

    window.addEventListener("keydown", handleKeyDown)

    return () => {
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [cropOpen, totalPages])

  // ========================================================
  // TOUCH PINCH ZOOM
  // ========================================================

  const touchStartDistanceRef = useRef(null)
  const touchStartZoomRef = useRef(1)

  function getTouchDistance(touch1, touch2) {
    const dx = touch1.clientX - touch2.clientX
    const dy = touch1.clientY - touch2.clientY

    return Math.sqrt(dx * dx + dy * dy)
  }

  function handleTouchStart(event) {
    if (event.touches.length !== 2) return

    touchStartDistanceRef.current = getTouchDistance(
      event.touches[0],
      event.touches[1]
    )

    touchStartZoomRef.current = zoom
  }

  function handleTouchMove(event) {
    if (event.touches.length !== 2) return

    const startDistance = touchStartDistanceRef.current

    if (!startDistance) return

    const currentDistance = getTouchDistance(
      event.touches[0],
      event.touches[1]
    )

    if (!currentDistance) return

    const ratio = currentDistance / startDistance

    const newZoom = touchStartZoomRef.current * ratio

    const clampedZoom = Math.min(
      MAX_ZOOM,
      Math.max(MIN_ZOOM, newZoom)
    )

    setZoom(clampedZoom)
    event.preventDefault()
  }

  function handleTouchEnd() {
    touchStartDistanceRef.current = null
  }

  // ========================================================
  // CROP
  // ========================================================

  function openCropEditor() {
    if (pdfDocument) {
      setCropOpen(true)
    }
  }

  function closeCropEditor() {
    setCropOpen(false)
  }

  // ========================================================
  // RESET VIEW
  // ========================================================

  function resetView() {
    setZoom(1)
    setCurrentPage(1)

    requestAnimationFrame(() => {
      centerCanvas()
    })
  }

  // ========================================================
  // ZOOM CONTROLS
  // ========================================================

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

  // ========================================================
  // OPEN PDF
  // ========================================================

  function viewPdf() {
    if (!pdfUrl) return

    window.open(
      pdfUrl,
      "_blank",
      "noopener,noreferrer"
    )
  }

  // ========================================================
  // SOCIAL SHARING
  // ========================================================

  function openShareWindow(url) {
    window.open(
      url,
      "_blank",
      "noopener,noreferrer,width=700,height=600"
    )
  }

  function shareFacebook() {
    openShareWindow(
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`
    )
  }

  function shareX() {
    openShareWindow(
      `https://twitter.com/intent/tweet?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent("Shubhodayam Bharath Newspaper")}`
    )
  }

  function shareWhatsApp() {
    openShareWindow(
      `https://wa.me/?text=${encodeURIComponent(`Shubhodayam Bharath Newspaper ${shareUrl}`)}`
    )
  }

  function shareLinkedIn() {
    openShareWindow(
      `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`
    )
  }

  function shareTelegram() {
    openShareWindow(
      `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent("Shubhodayam Bharath Newspaper")}`
    )
  }

  function shareEmail() {
    window.location.href =
      `mailto:?subject=${encodeURIComponent("Shubhodayam Bharath Newspaper")}&body=${encodeURIComponent(shareUrl)}`
  }

  async function shareNewspaper() {
    try {
      if (navigator.share) {
        await navigator.share({
          title: "Shubhodayam Bharath Newspaper",
          text: "Read today's newspaper",
          url: shareUrl,
        })
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl)

        setShareMessage("Newspaper link copied.")

        setTimeout(() => {
          setShareMessage("")
        }, 2500)
      } else {
        window.prompt("Copy newspaper link:", shareUrl)
      }
    } catch (err) {
      if (err?.name !== "AbortError") {
        console.error("SHARE ERROR:", err)
      }
    }
  }

  // ========================================================
  // PRINT
  // ========================================================

  function printNewspaper() {
    if (!pdfUrl) return

    // Opens the PDF in a new tab.
    // Use the browser's Print button to print the newspaper.
    window.open(
      pdfUrl,
      "_blank",
      "noopener,noreferrer"
    )
  }

  // ========================================================
  // CALENDAR
  // ========================================================

  function openCalendar() {
    window.location.href = "/calendar"
  }

  // ========================================================
  // LOADING
  // ========================================================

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

  // ========================================================
  // ERROR
  // ========================================================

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

  // ========================================================
  // CROP EDITOR
  // ========================================================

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

  // ========================================================
  // MAIN VIEWER
  // ========================================================

  return (
    <section className="newspaper-viewer">

      {/* NEWSPAPER HEADING */}

      <div className="newspaper-heading">
        <h1>SHUBHODAYAM BHARATH</h1>

        <p>
          Newspaper Edition: {editionDate}
        </p>
      </div>

      {/* SOCIAL SHARE BUTTONS */}

      <div className="newspaper-social-bar">
        <button
          type="button"
          onClick={shareFacebook}
          className="social-button"
        >
          Facebook
        </button>

        <button
          type="button"
          onClick={shareX}
          className="social-button"
        >
          X
        </button>

        <button
          type="button"
          onClick={shareWhatsApp}
          className="social-button"
        >
          WhatsApp
        </button>

        <button
          type="button"
          onClick={shareLinkedIn}
          className="social-button"
        >
          LinkedIn
        </button>

        <button
          type="button"
          onClick={shareTelegram}
          className="social-button"
        >
          Telegram
        </button>

        <button
          type="button"
          onClick={printNewspaper}
          className="social-button"
        >
          Print
        </button>

        <button
          type="button"
          onClick={shareEmail}
          className="social-button"
        >
          Email
        </button>
      </div>

      {/* ZOOM TOOLBAR */}

      <div className="newspaper-toolbar">

        <button
          type="button"
          onClick={zoomOut}
          disabled={zoom <= MIN_ZOOM}
          className="viewer-nav-button"
          aria-label="Zoom out"
        >
          −
        </button>

        <div className="viewer-page-info">
          Page {currentPage} / {totalPages}
        </div>

        <button
          type="button"
          onClick={zoomIn}
          disabled={zoom >= MAX_ZOOM}
          className="viewer-nav-button"
          aria-label="Zoom in"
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

      {/* PDF VIEWING AREA */}

      <div
        ref={containerRef}
        className="newspaper-pdf-container"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      >
        <canvas
          ref={canvasRef}
          className="newspaper-pdf-canvas"
        />
      </div>

      {/* SHARE MESSAGE */}

      {shareMessage && (
        <div className="newspaper-share-message">
          {shareMessage}
        </div>
      )}

      {/* BOTTOM TOOLBAR */}

      <div className="newspaper-bottom-toolbar">

        <select
          value={currentPage}
          onChange={selectPage}
          className="newspaper-page-select"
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

        <button
          type="button"
          onClick={previousPage}
          disabled={currentPage <= 1}
          className="bottom-nav-button"
          aria-label="Previous page"
        >
          ‹
        </button>

        <button
          type="button"
          onClick={nextPage}
          disabled={currentPage >= totalPages}
          className="bottom-nav-button"
          aria-label="Next page"
        >
          ›
        </button>

        <button
          type="button"
          onClick={viewPdf}
          className="bottom-action-button view-pdf-button"
        >
          <span>▣</span>
          View PDF
        </button>

        <button
          type="button"
          onClick={openCropEditor}
          disabled={!pdfDocument}
          className="bottom-action-button crop-button"
        >
          <span>✂</span>
          Crop
        </button>

        <button
          type="button"
          onClick={openCalendar}
          className="bottom-action-button calendar-button"
        >
          <span>▦</span>
          Calendar
        </button>
      </div>

    </section>
  )
}

export default NewspaperViewer