import "./PageFooter.css"

export default function PageFooter() {
  const currentYear = new Date().getFullYear()

  function preventPlaceholder(event) {
    event.preventDefault()
  }

  return (
    <footer className="page-footer">

      <div className="page-footer-inner">

        {/* BRAND */}

        <div className="page-footer-brand">

          <img
            src="/logo.png"
            alt="Shubhodayam Bharath logo"
          />

          <h2>SHUBHODAYAM BHARATH</h2>

          <p>
            Your daily newspaper, bringing news and
            information to readers in a simple digital format.
          </p>

        </div>

        {/* QUICK LINKS */}

        <div className="page-footer-column">

          <h3>QUICK LINKS</h3>

          <a href="/">
            Home
          </a>

          <a href="/calendar">
            Newspaper Archive
          </a>

          <a href="/#home-about">
            About Us
          </a>

        </div>

        {/* CONTACT */}

        <div className="page-footer-column">

          <h3>CONTACT</h3>

          <span>Contact Us</span>
          <span>Privacy Policy</span>

        </div>

        {/* SOCIAL LINKS */}

        <div className="page-footer-column">

          <h3>FOLLOW US</h3>

          <a href="#" onClick={preventPlaceholder}>
            Facebook
          </a>

          <a href="#" onClick={preventPlaceholder}>
            YouTube
          </a>

          <a href="#" onClick={preventPlaceholder}>
            Instagram
          </a>

          <a href="#" onClick={preventPlaceholder}>
            WhatsApp
          </a>

          <small>Social links coming soon</small>

        </div>

      </div>

      {/* COPYRIGHT */}

      <div className="page-footer-bottom">

        <p>
          © {currentYear} Shubhodayam Bharath.
          All rights reserved.
        </p>

        <span>
          Your daily newspaper, available digitally.
        </span>

      </div>

    </footer>
  )
}