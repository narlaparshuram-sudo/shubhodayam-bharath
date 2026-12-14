import { useEffect, useState } from "react"
import { Link, useParams } from "react-router-dom"

import Header from "../../components/Header"
import NewspaperViewer from "../../components/NewspaperViewer/NewspaperViewer"
import PageFooter from "../../components/PageFooter"

import { supabase } from "../../lib/supabase"
import "./Newspaper.css"

const SITE_URL = "https://shubhodayam-bharath.vercel.app"
const SITE_NAME = "Shubhodayam Bharath"

function Newspaper() {
  const { date } = useParams()

  const [edition, setEdition] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  // LOAD NEWSPAPER EDITION

  useEffect(() => {
    let cancelled = false

    async function loadEdition() {
      try {
        setLoading(true)
        setError("")
        setEdition(null)

        if (!date) {
          throw new Error("Newspaper date is missing.")
        }

        const { data, error } = await supabase
          .from("editions")
          .select("*")
          .eq("date", date)
          .maybeSingle()

        if (error) throw error

        if (!data) {
          throw new Error(
            "This newspaper edition is not available."
          )
        }

        let pdfUrl = data.pdf_url || ""

        if (
          typeof data.pdf_path === "string" &&
          /^https?:\/\//i.test(data.pdf_path)
        ) {
          pdfUrl = data.pdf_path
        } else if (data.pdf_path) {
          const { data: publicData } = supabase.storage
            .from("newspapers")
            .getPublicUrl(data.pdf_path)

          pdfUrl = publicData?.publicUrl || pdfUrl
        }

        const { data: thumbnailData } = supabase.storage
          .from("newspapers")
          .getPublicUrl(`thumbnails/${date}.jpg`)

        if (cancelled) return

        setEdition({
          ...data,
          pdf_url: pdfUrl,
          thumbnail_url: thumbnailData?.publicUrl || "",
        })
      } catch (err) {
        console.error("NEWSPAPER EDITION ERROR:", err)

        if (!cancelled) {
          setError(
            err?.message ||
            "Unable to load this newspaper edition."
          )
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    loadEdition()

    return () => {
      cancelled = true
    }
  }, [date])

  // SEO METADATA

  useEffect(() => {
    const title =
      `${SITE_NAME} – Newspaper Edition ${date || ""}`

    const description =
      `Read the ${date || ""} edition of Shubhodayam Bharath Telugu and English daily newspaper online.`

    const pageUrl =
      `${SITE_URL}/newspaper/${date || ""}`

    document.title = title

    function setMeta(attribute, key, content) {
      let element = document.head.querySelector(
        `meta[${attribute}="${key}"]`
      )

      if (!element) {
        element = document.createElement("meta")
        element.setAttribute(attribute, key)
        document.head.appendChild(element)
      }

      element.setAttribute("content", content)
    }

    setMeta("name", "description", description)
    setMeta("property", "og:type", "article")
    setMeta("property", "og:site_name", SITE_NAME)
    setMeta("property", "og:title", title)
    setMeta("property", "og:description", description)
    setMeta("property", "og:url", pageUrl)

    setMeta("name", "twitter:card", "summary_large_image")
    setMeta("name", "twitter:title", title)
    setMeta("name", "twitter:description", description)

    let canonical = document.head.querySelector(
      'link[rel="canonical"]'
    )

    if (!canonical) {
      canonical = document.createElement("link")
      canonical.rel = "canonical"
      document.head.appendChild(canonical)
    }

    canonical.href = pageUrl

    return () => {
      document.title =
        `${SITE_NAME} – Daily Telugu & English Newspaper`
    }
  }, [date])

  // PAGE

  return (
    <>
      <Header />

      <main className="newspaper-page">

        {loading ? (
          <div className="newspaper-page-message">
            Loading newspaper edition...
          </div>
        ) : error ? (
          <div className="newspaper-page-error">
            <h3>Newspaper Not Available</h3>
            <p>{error}</p>

            <Link to="/calendar">
              Go to Calendar
            </Link>
          </div>
        ) : edition ? (
          <>
            <NewspaperViewer edition={edition} />

            {/* WANTED REPORTERS POSTER */}

            <section className="newspaper-reporters-section">
              <img
                src="/wanted-reporters.jpg"
                alt="Wanted Reporters - Shubhodayam Bharath"
                loading="lazy"
              />
            </section>
          </>
        ) : null}

      </main>

      <PageFooter />
    </>
  )
}

export default Newspaper