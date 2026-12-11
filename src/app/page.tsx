import { Wordmark } from "@/components/ui";

const RINGS = [
  { r: 62, label: "LocalVerse", sub: "5 km" },
  { r: 112, label: "CityVerse", sub: "Indore" },
  { r: 162, label: "StateVerse", sub: "Madhya Pradesh" },
  { r: 212, label: "IndiaVerse", sub: "" },
  { r: 258, label: "GlobalVerse", sub: "" },
];
// Ads sitting on the rings: where each one is reaching right now.
const DOTS = [
  { ring: 0, a: 35, t: "Free cookie at Chai Point" }, { ring: 1, a: 160, t: "Gym trial week" },
  { ring: 2, a: 290, t: "Ujjain saree sale" }, { ring: 3, a: 210, t: "D2C sneakers" },
];

function HeroRings() {
  const c = 280;
  return (
    <div className="rings-wrap" aria-hidden="true">
      <svg viewBox="0 0 560 560">
        {RINGS.map((x, i) => (
          <circle key={x.label} className={`ring${i === 0 ? " on" : ""}`} cx={c} cy={c} r={x.r} style={{ animationDelay: `${i * 0.12}s` }} />
        ))}
        {RINGS.map((x, i) => (
          <text key={x.label + "t"} className="ring-label" x={c} y={c - x.r - 8} textAnchor="middle" style={{ opacity: 0, animation: `fade .4s ${0.6 + i * 0.1}s forwards`, fill: i === 0 ? "#FFB627" : undefined }}>
            {x.label}{x.sub ? <tspan style={{ fontWeight: 500, fill: "#8a86b3" }}>{`  ${x.sub}`}</tspan> : null}
          </text>
        ))}
        {DOTS.map((d, i) => {
          const r = RINGS[d.ring].r, rad = (d.a * Math.PI) / 180, x = c + r * Math.cos(rad), y = c + r * Math.sin(rad);
          return (
            <g key={d.t} style={{ opacity: 0, animation: `fade .4s ${1.1 + i * 0.15}s forwards` }}>
              <circle cx={x} cy={y} r="7" fill="#FFB627" />
              <rect x={x + 12} y={y - 14} rx="8" width={d.t.length * 7.4 + 18} height="28" fill="#1b1740" stroke="#3a3480" />
              <text x={x + 21} y={y + 5} style={{ font: "600 13px var(--body)", fill: "#f1efff" }}>{d.t}</text>
            </g>
          );
        })}
        <circle cx={c} cy={c} r="13" fill="#6D4AFF" />
        <circle cx={c} cy={c} r="22" fill="none" stroke="#6D4AFF" strokeOpacity=".35" strokeWidth="8" />
      </svg>
    </div>
  );
}

export default function Landing() {
  return (
    <div className="land">
      <header className="land-nav">
        <span style={{ color: "#fff" }}><Wordmark /></span>
        <nav><a className="plain hide-sm" href="/feed">Browse</a><a className="plain" href="/login">Sign in</a><a className="btn sm" href="/register">Join free</a></nav>
      </header>

      <main>
        <section className="hero">
          <div>
            <h1>No followers needed. Just reach.</h1>
            <p className="lede">Adiverse is the social app built for ads people actually want. A café reaches everyone within 5 km. A student gets paid for the reel they make about it. You get the deal.</p>
            <div className="ctas">
              <a className="btn deal" href="/register?role=business">Advertise my business</a>
              <a className="btn ghost" href="/register?role=creator">Earn as a creator</a>
              <a className="btn ghost" href="/feed">See deals near me</a>
            </div>
          </div>
          <HeroRings />
        </section>

        <section className="band">
          <div className="inner">
            <h2>One feed. Three ways in. Nobody needs an audience to start.</h2>
            <div className="three">
              <div>
                <div className="who-mark" style={{ background: "#fff3d6" }}>🏪</div>
                <h3>Businesses</h3>
                <p>Upload a reel, pick a radius on the map, set a budget from ₹500. Your ad goes straight to the people in that area. No page to grow, no followers to buy.</p>
              </div>
              <div>
                <div className="who-mark" style={{ background: "#ece8ff" }}>🎬</div>
                <h3>Creators</h3>
                <p>Browse open brand briefs, make a video, get paid for verified views, clicks or sales. A brand-new account enters the feed on exactly the same terms as a famous one.</p>
              </div>
              <div>
                <div className="who-mark" style={{ background: "#e2f7ef" }}>🛍️</div>
                <h3>Everyone else</h3>
                <p>Scroll real offers from places you can walk to. Claim a deal, show the code at the counter, and get cashback once the shop confirms your visit.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="band" style={{ background: "#fff" }}>
          <div className="inner split">
            <div>
              <h2>Start on your street. Grow as far as people care.</h2>
              <p className="muted" style={{ marginTop: 18, fontSize: 18, maxWidth: "32em" }}>
                Every ad starts with a small test audience inside its first Verse. If people watch, save, share and claim, Adiverse widens it to the next ring, but never past the limit the business set.
              </p>
            </div>
            <ol className="list" style={{ listStyle: "none", margin: 0, padding: 0 }}>
              <li><b>Day 1: LocalVerse</b><p className="muted small">A new café in Indore shows its reel to people within 5 km.</p></li>
              <li><b>Day 3: CityVerse</b><p className="muted small">People claimed the deal and shared it. The reel reaches all of Indore.</p></li>
              <li><b>Day 6: StateVerse</b><p className="muted small">It keeps performing and opens up to Bhopal and Ujjain, because the owner allowed Madhya Pradesh.</p></li>
              <li><b>Any day: stop</b><p className="muted small">Budget used up, or the owner pauses it. Unused money goes back to their wallet.</p></li>
            </ol>
          </div>
        </section>

        <section className="band">
          <div className="inner split">
            <div>
              <h2>Every rupee, accounted for.</h2>
              <p className="muted" style={{ marginTop: 18, fontSize: 18, maxWidth: "32em" }}>
                Businesses see exactly where their budget went: ads shown, creators paid, cashback given, and our fees. Fake views, bots and repeat taps are filtered out before anyone is charged.
              </p>
            </div>
            <div className="panel">
              <p><b>A ₹10,000 campaign, for example</b></p>
              <div className="money-bar">
                <div style={{ flex: 60, background: "#6D4AFF", color: "#fff" }}>Ads ₹6,000</div>
                <div style={{ flex: 25, background: "#FFB627", color: "#3d2700" }}>Creators ₹2,500</div>
                <div style={{ flex: 15, background: "#12a877", color: "#fff" }}>Cashback</div>
              </div>
              <ul className="small muted stack" style={{ paddingLeft: 18, margin: 0 }}>
                <li>Ads are charged per 1,000 genuine views (₹40 by default), only inside your chosen area.</li>
                <li>Creators receive 85% of what they earn. Adiverse keeps 15% for running the marketplace.</li>
                <li>Cashback reaches customers only after your shop confirms the visit. A 10% fee applies.</li>
                <li>Whatever isn&apos;t spent comes back to your wallet when the campaign ends.</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="hero" style={{ gridTemplateColumns: "1fr", textAlign: "left", paddingBottom: 40 }}>
          <div>
            <h2 style={{ fontSize: "clamp(34px, 5vw, 60px)", letterSpacing: "-0.04em", maxWidth: "14em" }}>Your first customer is probably 2 km away.</h2>
            <div className="ctas"><a className="btn deal" href="/register?role=business">Launch a campaign</a><a className="btn ghost" href="/register">Create a free account</a></div>
          </div>
        </section>
      </main>

      <footer className="foot">
        <span>© {new Date().getFullYear()} Adiverse. Made in India.</span>
        <span className="row" style={{ gap: 18 }}><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="/ad-policy">Ad policy</a><a href="mailto:hello@adiverse.app">Contact</a></span>
      </footer>
    </div>
  );
}
