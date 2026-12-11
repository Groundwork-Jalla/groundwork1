import base64
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path('/home/favour-nwachukwu/Desktop/Jalla/groundwork1')
OUT_DIR = ROOT / 'docs/webinar'
ARTIFACT_DIR = Path('/home/favour-nwachukwu/.gemini/antigravity/brain/34d0737e-7a8e-4701-bb68-fd63b67e0732')
_hero_bytes = (ROOT / 'public/images/webinar-contractors-hero.jpg').read_bytes()
HERO_URI = 'data:image/jpeg;base64,' + base64.b64encode(_hero_bytes).decode('ascii')

SHARED_CSS = """
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    background: #F6F5F2;
    color: #111817;
    -webkit-font-smoothing: antialiased;
  }
  .split {
    display: grid;
    grid-template-columns: 1.12fr 0.88fr;
    min-height: 900px;
    width: 1440px;
    background: #FFFFFF;
  }
  /* Left Hero Panel */
  .hero {
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 36px 44px 40px;
    background: #0F2422;
  }
  .hero-img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: 52% 28%;
  }
  .hero-overlay {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      180deg,
      rgba(11, 27, 25, 0.56) 0%,
      rgba(11, 27, 25, 0.08) 32%,
      rgba(11, 27, 25, 0.16) 54%,
      rgba(11, 27, 25, 0.86) 78%,
      rgba(10, 24, 22, 0.97) 100%
    );
  }
  .hero-top, .hero-bottom {
    position: relative;
    z-index: 2;
  }
  .hero-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    background: rgba(15, 36, 34, 0.72);
    backdrop-filter: blur(12px);
    border: 1px solid rgba(255,255,255,0.16);
    padding: 8px 14px;
    border-radius: 999px;
    color: #FFFFFF;
  }
  .brand-mark {
    width: 24px;
    height: 24px;
    border-radius: 7px;
    background: #006B5E;
    display: grid;
    place-items: center;
    font-weight: 800;
    font-size: 13px;
    color: #FFFFFF;
  }
  .brand-name {
    font-weight: 800;
    font-size: 14px;
    letter-spacing: -0.02em;
  }
  .brand-sub {
    font-weight: 500;
    font-size: 11px;
    color: rgba(255,255,255,0.72);
    margin-left: 2px;
  }
  .live-pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    background: rgba(0, 107, 94, 0.90);
    border: 1px solid rgba(255,255,255,0.22);
    color: #FFFFFF;
    padding: 7px 14px;
    border-radius: 999px;
    font-size: 11.5px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .live-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #6EE7B7;
    box-shadow: 0 0 0 3px rgba(110, 231, 183, 0.28);
  }
  .hero-bottom {
    max-width: 620px;
  }
  .hero-kicker {
    display: inline-block;
    font-size: 11.5px;
    font-weight: 700;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    color: #7CE0CE;
    margin-bottom: 10px;
  }
  .hero-title {
    font-size: 40px;
    line-height: 1.09;
    font-weight: 800;
    letter-spacing: -0.03em;
    color: #FFFFFF;
    margin-bottom: 14px;
  }
  .hero-sub {
    font-size: 15.5px;
    line-height: 1.55;
    color: rgba(255,255,255,0.88);
    font-weight: 400;
    margin-bottom: 22px;
  }
  .meta-strip {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .meta-chip {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 9px 14px;
    border-radius: 12px;
    background: rgba(255,255,255,0.12);
    backdrop-filter: blur(12px);
    border: 1px solid rgba(255,255,255,0.18);
    color: #FFFFFF;
    font-size: 12.5px;
    font-weight: 600;
  }
  .meta-chip svg {
    width: 15px;
    height: 15px;
    color: #7CE0CE;
    flex-shrink: 0;
  }

  /* Right Form Panel */
  .panel {
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 48px 56px;
    background: #FAF9F7;
  }
  .card {
    width: 100%;
    max-width: 480px;
    margin: 0 auto;
    background: #FFFFFF;
    border: 1px solid #E4E2DC;
    border-radius: 24px;
    padding: 32px 32px 30px;
    box-shadow: 0 18px 44px rgba(18, 45, 43, 0.06);
  }
  .step-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 20px;
  }
  .step-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #006B5E;
    background: #E7F5F2;
    padding: 5px 11px;
    border-radius: 999px;
  }
  .back-link {
    font-size: 12px;
    font-weight: 600;
    color: #5C6B68;
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  .panel-title {
    font-size: 25px;
    font-weight: 800;
    letter-spacing: -0.025em;
    color: #122D2B;
    line-height: 1.2;
  }
  .panel-subtitle-bi {
    font-size: 16px;
    font-weight: 600;
    color: #5F6E6B;
    margin-top: 4px;
  }
  .panel-hint {
    font-size: 13px;
    line-height: 1.5;
    color: #637370;
    margin-top: 10px;
  }

  /* Language Cards */
  .lang-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin-top: 24px;
  }
  .lang-card {
    border: 2px solid #E4E2DC;
    border-radius: 16px;
    padding: 18px 16px;
    background: #FFFFFF;
    text-align: left;
  }
  .lang-card.active {
    border-color: #006B5E;
    background: #F1FAF8;
    box-shadow: 0 0 0 3px rgba(0, 107, 94, 0.12);
  }
  .lang-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 14px;
  }
  .lang-badge {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.05em;
    padding: 4px 9px;
    border-radius: 8px;
    background: #F2F1ED;
    color: #122D2B;
  }
  .lang-card.active .lang-badge {
    background: #D9EFEA;
    color: #006B5E;
  }
  .radio-dot {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    border: 2px solid #D1D5D3;
    display: grid;
    place-items: center;
  }
  .lang-card.active .radio-dot {
    border-color: #006B5E;
    background: #006B5E;
    color: #FFFFFF;
  }
  .lang-name {
    font-size: 17px;
    font-weight: 800;
    color: #122D2B;
  }
  .lang-desc {
    font-size: 12px;
    color: #5E6E6B;
    margin-top: 4px;
    line-height: 1.4;
  }

  /* Form Fields */
  .form {
    margin-top: 20px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .field-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .field label {
    display: block;
    font-size: 12px;
    font-weight: 700;
    color: #1D3432;
    margin-bottom: 6px;
  }
  .req { color: #DC2626; }
  .input, .select {
    width: 100%;
    height: 44px;
    border-radius: 12px;
    border: 1.5px solid #DCDAD3;
    background: #FFFFFF;
    padding: 0 13px;
    font-size: 13.5px;
    color: #122D2B;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .input.placeholder { color: #8B9794; }
  .input.filled { border-color: #006B5E; background: #FCFEFD; font-weight: 500; }

  .cta {
    margin-top: 22px;
    width: 100%;
    height: 48px;
    border-radius: 13px;
    background: #006B5E;
    color: #FFFFFF;
    font-size: 14.5px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    box-shadow: 0 8px 20px rgba(0, 107, 94, 0.24);
  }
  .footnote {
    margin-top: 14px;
    text-align: center;
    font-size: 11.5px;
    color: #6B7B78;
    line-height: 1.45;
  }

  /* Mobile Layout (390px) */
  .mobile-page {
    width: 390px;
    background: #F6F5F2;
    overflow: hidden;
  }
  .mobile-hero {
    position: relative;
    height: 315px;
    padding: 18px 20px 22px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    background: #0F2422;
  }
  .mobile-hero .hero-img {
    object-position: 50% 22%;
  }
  .mobile-hero .hero-overlay {
    background: linear-gradient(
      180deg,
      rgba(11, 27, 25, 0.55) 0%,
      rgba(11, 27, 25, 0.08) 38%,
      rgba(11, 27, 25, 0.84) 76%,
      rgba(10, 24, 22, 0.98) 100%
    );
  }
  .mobile-hero .brand {
    padding: 6px 11px;
  }
  .mobile-hero .brand-mark { width: 20px; height: 20px; font-size: 11px; }
  .mobile-hero .brand-name { font-size: 12.5px; }
  .mobile-hero .brand-sub { display: none; }
  .mobile-hero .live-pill { padding: 5px 10px; font-size: 10px; }
  .mobile-hero .hero-title {
    font-size: 24px;
    line-height: 1.12;
    margin-bottom: 6px;
  }
  .mobile-hero .hero-sub {
    font-size: 12.5px;
    line-height: 1.45;
    margin-bottom: 0;
  }
  .mobile-body {
    padding: 16px;
    margin-top: -14px;
    position: relative;
    z-index: 3;
  }
  .mobile-card {
    background: #FFFFFF;
    border: 1px solid #E4E2DC;
    border-radius: 20px;
    padding: 20px 18px 22px;
    box-shadow: 0 10px 28px rgba(18, 45, 43, 0.08);
  }
  .mobile-meta {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 14px;
  }
  .mobile-meta-pill {
    font-size: 11px;
    font-weight: 700;
    color: #122D2B;
    background: #F2F5F4;
    padding: 5px 10px;
    border-radius: 9px;
  }
"""

CAL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>'
CLOCK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>'
GLOBE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>'
CHECK_SVG = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2"><polyline points="20 6 9 17 4 12"/></svg>'
CHEVRON_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#637370" stroke-width="2.2"><polyline points="6 9 12 15 18 9"/></svg>'

HERO_BLOCK = f"""
  <section class="hero">
    <img class="hero-img" src="{HERO_URI}" alt="Construction professionals reviewing plans on site" />
    <div class="hero-overlay"></div>
    <div class="hero-top">
      <div class="brand">
        <span class="brand-mark">G</span>
        <span class="brand-name">Groundwork</span>
        <span class="brand-sub">by Jalla</span>
      </div>
      <div class="live-pill">
        <span class="live-dot"></span>
        Live Session · Dec 22
      </div>
    </div>
    <div class="hero-bottom">
      <span class="hero-kicker">Contractor Live Webinar · Free</span>
      <h1 class="hero-title">Winning the job is just the beginning.</h1>
      <p class="hero-sub">
        Learn how to manage projects smarter, protect your business and keep clients confident with Groundwork by Jalla.
      </p>
      <div class="meta-strip">
        <span class="meta-chip">{CAL_ICON} Tue, Dec 22, 2026</span>
        <span class="meta-chip">{CLOCK_ICON} 1 Hour · Google Meet</span>
        <span class="meta-chip">{GLOBE_ICON} English &amp; Français</span>
      </div>
    </div>
  </section>
"""

HTML_DESKTOP_STEP1 = f"""<!doctype html>
<html><head><meta charset="utf-8"><style>{SHARED_CSS}</style></head>
<body>
  <main class="split">
    {HERO_BLOCK}
    <section class="panel">
      <div class="card">
        <div class="step-row">
          <span class="step-pill">Step 1 of 2 · Language</span>
          <span style="font-size:11.5px;font-weight:600;color:#6B7B78;">Free Registration</span>
        </div>
        <h2 class="panel-title">Choose your preferred language</h2>
        <p class="panel-subtitle-bi">Choisissez votre langue préférée</p>
        <p class="panel-hint">
          Select English or Français to continue — this also helps us plan live French interpretation for the session.
        </p>

        <div class="lang-grid">
          <div class="lang-card active">
            <div class="lang-top">
              <span class="lang-badge">EN</span>
              <span class="radio-dot">{CHECK_SVG}</span>
            </div>
            <div class="lang-name">English</div>
            <div class="lang-desc">Register and attend in English</div>
          </div>
          <div class="lang-card">
            <div class="lang-top">
              <span class="lang-badge">FR</span>
              <span class="radio-dot"></span>
            </div>
            <div class="lang-name">Français</div>
            <div class="lang-desc">S’inscrire et participer en français</div>
          </div>
        </div>

        <div class="cta">Continue in English →</div>
        <p class="footnote">Takes 20 seconds · Instant email confirmation with session details.</p>
      </div>
    </section>
  </main>
</body></html>
"""

HTML_DESKTOP_STEP2 = f"""<!doctype html>
<html><head><meta charset="utf-8"><style>{SHARED_CSS}</style></head>
<body>
  <main class="split">
    {HERO_BLOCK}
    <section class="panel">
      <div class="card">
        <div class="step-row">
          <span class="back-link">← Change language (EN)</span>
          <span class="step-pill">Step 2 of 2</span>
        </div>
        <h2 class="panel-title">Register to attend</h2>
        <p class="panel-hint">Enter your details below to reserve your seat for Tuesday, Dec 22.</p>

        <div class="form">
          <div class="field">
            <label>Full name <span class="req">*</span></label>
            <div class="input filled">Jean-Paul Kamga</div>
          </div>

          <div class="field-row">
            <div class="field">
              <label>Phone / WhatsApp <span class="req">*</span></label>
              <div class="input placeholder">+237 6XX XXX XXX</div>
            </div>
            <div class="field">
              <label>Email address <span class="req">*</span></label>
              <div class="input placeholder">you@example.com</div>
            </div>
          </div>

          <div class="field-row">
            <div class="field">
              <label>City / Location <span class="req">*</span></label>
              <div class="input placeholder">e.g. Douala, Yaoundé</div>
            </div>
            <div class="field">
              <label>Your role <span class="req">*</span></label>
              <div class="select"><span>Contractor</span>{CHEVRON_SVG}</div>
            </div>
          </div>
        </div>

        <div class="cta">Register to attend →</div>
        <p class="footnote">Instant confirmation email · Google Meet link delivered ahead of the session.</p>
      </div>
    </section>
  </main>
</body></html>
"""

HTML_MOBILE_STEP2 = f"""<!doctype html>
<html><head><meta charset="utf-8"><style>{SHARED_CSS}</style></head>
<body>
  <main class="mobile-page">
    <section class="mobile-hero">
      <img class="hero-img" src="{HERO_URI}" alt="Construction professionals reviewing plans on site" />
      <div class="hero-overlay"></div>
      <div class="hero-top">
        <div class="brand">
          <span class="brand-mark">G</span>
          <span class="brand-name">Groundwork</span>
        </div>
        <div class="live-pill">
          <span class="live-dot"></span>
          Dec 22 · Free
        </div>
      </div>
      <div class="hero-bottom">
        <h1 class="hero-title">Winning the job is just the beginning.</h1>
        <p class="hero-sub">
          Manage projects smarter, protect your business and keep clients confident with Groundwork by Jalla.
        </p>
      </div>
    </section>

    <div class="mobile-body">
      <div class="mobile-card">
        <div class="step-row" style="margin-bottom:12px;">
          <span class="back-link">← Change language (EN)</span>
          <span class="step-pill">Step 2 of 2</span>
        </div>
        <div class="mobile-meta">
          <span class="mobile-meta-pill">Tue, Dec 22, 2026</span>
          <span class="mobile-meta-pill">1 Hour · Google Meet</span>
        </div>

        <h2 class="panel-title" style="font-size:20px;">Register to attend</h2>

        <div class="form" style="margin-top:14px;gap:12px;">
          <div class="field">
            <label>Full name <span class="req">*</span></label>
            <div class="input filled">Jean-Paul Kamga</div>
          </div>
          <div class="field">
            <label>Phone number / WhatsApp number <span class="req">*</span></label>
            <div class="input placeholder">+237 6XX XXX XXX</div>
          </div>
          <div class="field">
            <label>Email address <span class="req">*</span></label>
            <div class="input placeholder">you@example.com</div>
          </div>
          <div class="field">
            <label>City / Location <span class="req">*</span></label>
            <div class="input placeholder">e.g. Douala, Yaoundé, Buea</div>
          </div>
          <div class="field">
            <label>Your role <span class="req">*</span></label>
            <div class="select"><span>Contractor</span>{CHEVRON_SVG}</div>
          </div>
        </div>

        <div class="cta" style="margin-top:18px;">Register to attend →</div>
        <p class="footnote">Instant email confirmation · Free 1-hour live session.</p>
      </div>
    </div>
  </main>
</body></html>
"""

OUT_DIR.mkdir(parents=True, exist_ok=True)
pages = [
    ('01-webinar-desktop-step1-language.png', HTML_DESKTOP_STEP1, 1440, 900, False),
    ('02-webinar-desktop-step2-form.png', HTML_DESKTOP_STEP2, 1440, 900, False),
    ('03-webinar-mobile-step2-form.png', HTML_MOBILE_STEP2, 390, 920, True),
]

with sync_playwright() as p:
    browser = p.chromium.launch()
    for name, html, w, h, full in pages:
        page = browser.new_page(viewport={'width': w, 'height': h}, device_scale_factor=2)
        page.set_content(html, wait_until='networkidle')
        dest_repo = OUT_DIR / name
        dest_art = ARTIFACT_DIR / name
        page.screenshot(path=str(dest_repo), full_page=full)
        page.screenshot(path=str(dest_art), full_page=full)
        print(f'Rendered {dest_repo} ({dest_repo.stat().st_size} bytes)')
        page.close()
    browser.close()
