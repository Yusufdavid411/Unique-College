import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, ArrowRight, BookOpen, BriefcaseBusiness, GraduationCap, Microscope, ShieldCheck, UsersRound } from "lucide-react";
import { api, assetUrl } from "../../api/client.js";
import ResponsiveCarousel from "../../components/ResponsiveCarousel.jsx";
import Seo from "../../components/Seo.jsx";
import LeadershipWelcome from "../../components/LeadershipWelcome.jsx";
import EventsPreview from "../../components/EventsPreview.jsx";
import { useAdmissions } from "../../context/AdmissionsContext.jsx";
import ApplyLink from "../../components/ApplyLink.jsx";
import { assetPaths, heroSlides, stats } from "../../data/siteData.js";
import { useSchool } from "../../context/SchoolContext.jsx";
import { usePublicProgrammes } from "../../api/publicProgrammes.js";
import { publicPortals } from "../../api/portalLinks.js";

export default function Home() {
  const { schoolInfo } = useSchool();
  const { programmes, state: programmesState } = usePublicProgrammes();
  const displayStats = stats.map(([value, label]) => [label === "Registered Institution" ? schoolInfo.registrationNumber : label === "Admission Open" ? schoolInfo.admissionSession.replace(/ Academic Session$/i, "") : value, label === "Admission Open" ? "Academic session" : label]).filter(([, label]) => !["Programmes", "Programme Duration"].includes(label));
  if (programmesState === "ready") {
    displayStats.push([String(programmes.length), "Programmes"]);
    const durations = [...new Set(programmes.map((programme) => programme.duration))];
    if (durations.length) displayStats.push([durations.length === 1 ? durations[0] : "Varies", "Programme Duration"]);
  }
  const { policy } = useAdmissions();
  const [news, setNews] = useState([]);
  const [newsLoading, setNewsLoading] = useState(true);
  const [hiddenNewsImages, setHiddenNewsImages] = useState([]);
  const [activeHeroSlide, setActiveHeroSlide] = useState(0);
  const [leavingHeroSlide, setLeavingHeroSlide] = useState(null);

  useEffect(() => {
    api
      .get("/news/public")
      .then((res) => setNews(res.data.data.slice(0, 2)))
      .catch(() => setNews([]))
      .finally(() => setNewsLoading(false));
  }, []);


  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setActiveHeroSlide((current) => {
        setLeavingHeroSlide(current);
        return (current + 1) % heroSlides.length;
      });
    }, 5000);

    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    if (leavingHeroSlide === null) return undefined;
    const timeoutId = window.setTimeout(() => setLeavingHeroSlide(null), 1250);
    return () => window.clearTimeout(timeoutId);
  }, [leavingHeroSlide]);

  return (
    <>
      <Seo title="Home" description="Unique College of Health Science and Technology official website and admission portal." />
      <section className="hero">
        <div className="hero-slider" aria-hidden="true">
          {heroSlides.map((image, index) => {
            const stateClass = index === activeHeroSlide ? "is-active" : index === leavingHeroSlide ? "is-leaving" : "";
            return <div className={`hero-slide ${stateClass}`} key={image} style={{ backgroundImage: `url(${image})` }} />;
          })}
        </div>
        <div className="hero-overlay" />
        <div className="hero-content">
          <span className="eyebrow">{policy ? policy.open ? "Admissions are open" : "Admissions are closed" : "Welcome to Unique College"}</span>
          <h1>{schoolInfo.name} {schoolInfo.location}</h1>
          <p>{schoolInfo.motto}. Practical healthcare education for community health, pharmacy technology, medical laboratory technology, health information management, public health, and health promotion.</p>
          <div className="hero-actions">
            <ApplyLink className="button primary">Apply now <ArrowRight size={18} /></ApplyLink>
            <Link className="button ghost" to="/courses">Explore Courses</Link>
          </div>
        </div>
      </section>

      <LeadershipWelcome />

      <section className="section split-section">
        <div>
          <span className="eyebrow">About The Institution</span>
          <h2>Transforming Lives Through Quality Healthcare Education.</h2>
          <p>{schoolInfo.profile}</p>
          <Link className="text-link" to="/about">Read about our mission <ArrowRight size={16} /></Link>
        </div>
        <img src={assetPaths.campusGate} alt="Unique College campus entrance" loading="lazy" />
      </section>

      <EventsPreview />

      <section className="section feature-grid">
        {[
          [Microscope, "Medical Laboratory Training", "Diagnostic support skills and safe laboratory practice."],
          [Activity, "Primary Health Care Focus", "Health personnel prepared for meaningful service in communities."],
          [BookOpen, programmesState === "ready" ? `${programmes.length} Programmes` : "Academic Programmes", "Explore our published academic options and official admission requirements."],
          [ShieldCheck, "Approval and registration", `${schoolInfo.registrationNumber}. ${schoolInfo.approval}`]
        ].map(([Icon, title, text]) => (
          <article className="feature-card" key={title}>
            <Icon size={26} />
            <h3>{title}</h3>
            <p>{text}</p>
          </article>
        ))}
      </section>

      <section className="section">
        <div className="section-heading">
          <span className="eyebrow">Courses</span>
          <h2>Available Programmes</h2>
        </div>
        {programmesState === "loading" && <p role="status">Loading programmes…</p>}
        {programmesState === "error" && <p role="alert">Programmes could not be loaded. Please try again shortly.</p>}
        {programmesState === "ready" && !programmes.length && <p>No programmes are currently published.</p>}
        <ResponsiveCarousel
          items={programmes.slice(0, 3)}
          getKey={(program) => program.title}
          ariaLabel="Featured programmes"
          renderItem={(program) => (
            <article className="program-card" key={program.title}>
              <h3>{program.title}</h3>
              <p>{program.summary}</p>
              <span>{program.duration}</span>
            </article>
          )}
        />
        <div className="section-action">
          <Link className="text-link" to="/courses">See all courses <ArrowRight size={16} /></Link>
        </div>
      </section>

      <section className="section public-portals" aria-labelledby="public-portals-heading">
        <div className="section-heading"><span className="eyebrow">Online services</span><h2 id="public-portals-heading">College Portals</h2></div>
        <div className="cards-grid public-portal-grid">
          {publicPortals().map(({ id, label, href, description }) => {
            const Icon = { staff: BriefcaseBusiness, student: GraduationCap, parents: UsersRound }[id];
            return <article className="feature-card" key={id}>
              <Icon size={26} aria-hidden="true" /><h3>{label}</h3><p>{description}</p>
              {href ? <a className="text-link" href={href} target="_blank" rel="noopener noreferrer">Open portal <ArrowRight size={16} aria-hidden="true" /></a> : <span className="portal-coming-soon">Coming soon</span>}
            </article>;
          })}
        </div>
      </section>

      <section className="stats-band">
        {displayStats.map(([value, label]) => (
          <div key={label}>
            <strong>{value}</strong>
            <span>{label}</span>
          </div>
        ))}
      </section>

      <section className="section">
        <div className="section-heading">
          <span className="eyebrow">News</span>
          <h2>Latest Institutional Updates</h2>
        </div>
        {!newsLoading && !news.length && (
          <div className="empty-state">No published news yet. Updates added from the admin dashboard will appear here.</div>
        )}
        <ResponsiveCarousel
          items={news}
          getKey={(item) => item.id}
          ariaLabel="Latest institutional updates"
          renderItem={(item) => (
            <article className="news-card news-card-media" key={item.id}>
              {item.imagePath && !hiddenNewsImages.includes(item.id) && (
                <img
                  src={assetUrl(item.imagePath)}
                  alt={item.title}
                  loading="lazy"
                  onError={() => setHiddenNewsImages((current) => [...current, item.id])}
                />
              )}
              <h3>{item.title}</h3>
              <p>{item.excerpt}</p>
            </article>
          )}
        />
        <div className="section-action">
          <Link className="text-link" to="/news">See more news <ArrowRight size={16} /></Link>
        </div>
      </section>

      <section className="cta-band">
        <h2>{policy?.open ? "Start your admission journey" : "Explore admissions at Unique College"}</h2>
        <Link className="button primary" to="/admission">Admissions information</Link>
      </section>
    </>
  );
}
