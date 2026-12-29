import { NavLink, Outlet, Link, useLocation } from "react-router-dom";
import { BriefcaseBusiness, ChevronDown, Crown, GraduationCap, Landmark, Mail, MapPin, Menu, Phone, UsersRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { assetPaths } from "../data/siteData.js";
import { useSchool } from "../context/SchoolContext.jsx";
import ApplyLink from "./ApplyLink.jsx";
import PublicVisitorTracker from "./PublicVisitorTracker.jsx";
import { publicPortals } from "../api/portalLinks.js";

const navItems = [
  ["Home", "/"],
  ["About", "/about"],
  ["Courses", "/courses"],
  ["Admission", "/admission"],
  ["Gallery", "/gallery"],
  ["News", "/news"],
  ["Events", "/events"],
  ["Contact", "/contact"]
];

const leadershipLinks = [
  ["Executive Leadership", "/leadership/executive", Crown],
  ["Governing Board", "/leadership/board", Landmark],
  ["Management Staff", "/leadership/management", BriefcaseBusiness],
  ["Heads of Departments", "/leadership/hods", GraduationCap]
];

export default function PublicLayout() {
  const { schoolInfo } = useSchool();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [leadershipOpen, setLeadershipOpen] = useState(false);
  const [portalsOpen, setPortalsOpen] = useState(false);
  const portalsMenuRef = useRef(null);
  const portalIcons = { staff: BriefcaseBusiness, student: GraduationCap, parents: UsersRound };
  const leadershipMenuRef = useRef(null);
  const isLeadershipRoute = location.pathname.startsWith("/leadership");

  useEffect(() => {
    setOpen(false);
    setLeadershipOpen(false);
    setPortalsOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (portalsMenuRef.current && !portalsMenuRef.current.contains(event.target)) setPortalsOpen(false);
      if (leadershipMenuRef.current && !leadershipMenuRef.current.contains(event.target)) {
        setLeadershipOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === "Escape") { setLeadershipOpen(false); setPortalsOpen(false); }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const closeNavigation = () => {
    setOpen(false);
    setLeadershipOpen(false);
    setPortalsOpen(false);
  };

  return (
    <div className="site-shell">
      <PublicVisitorTracker />
      <header className="site-header">
        <Link to="/" className="brand" onClick={closeNavigation}>
          <span className="brand-mark image-mark"><img src={assetPaths.logo} alt="Unique College logo" /></span>
          <span>
            <strong>{schoolInfo.shortName}</strong>
            <small>Health Science & Technology</small>
          </span>
        </Link>
        <button
          className="icon-button menu-button"
          type="button"
          onClick={() => {
            setOpen(!open);
            if (open) { setLeadershipOpen(false); setPortalsOpen(false); }
          }}
          aria-label={open ? "Close navigation" : "Open navigation"}
          aria-expanded={open}
          aria-controls="public-navigation"
        >
          <Menu size={22} />
        </button>
        <nav id="public-navigation" className={open ? "main-nav open" : "main-nav"} aria-label="Main navigation">
          {navItems.slice(0, 2).map(([label, path]) => (
            <NavLink end={path === "/"} key={path} to={path} onClick={closeNavigation}>{label}</NavLink>
          ))}

          <div className={`nav-dropdown ${leadershipOpen ? "open" : ""}`} ref={leadershipMenuRef}>
            <button
              className={`nav-dropdown-toggle ${isLeadershipRoute ? "active" : ""}`}
              type="button"
              onClick={() => { setLeadershipOpen((current) => !current); setPortalsOpen(false); }}
              aria-expanded={leadershipOpen}
              aria-haspopup="menu"
            >
              Leadership <ChevronDown size={15} aria-hidden="true" />
            </button>
            <div className="nav-dropdown-menu" role="menu">
              {leadershipLinks.map(([label, path, Icon]) => (
                <NavLink key={path} to={path} onClick={closeNavigation} role="menuitem">
                  <Icon size={16} aria-hidden="true" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </div>
          </div>

          {navItems.slice(2).map(([label, path]) => (
            <NavLink key={path} to={path} onClick={closeNavigation}>{label}</NavLink>
          ))}
          <div className={`nav-dropdown ${portalsOpen ? "open" : ""}`} ref={portalsMenuRef}>
            <button type="button" className="nav-dropdown-toggle"
              aria-expanded={portalsOpen} aria-haspopup="menu" aria-controls="public-portals-menu"
              onClick={() => { setPortalsOpen((current) => !current); setLeadershipOpen(false); }}>
              Portals <ChevronDown size={15} aria-hidden="true" />
            </button>
            <div id="public-portals-menu" className="nav-dropdown-menu" role="menu">
              {publicPortals().map(({ id, label, href }) => {
                const Icon = portalIcons[id];
                return href ? <a key={id} href={href} role="menuitem" target="_blank" rel="noopener noreferrer" onClick={closeNavigation}><Icon size={16} aria-hidden="true" /><span>{label}</span></a>
                  : <span key={id} className="nav-portal-unavailable" role="menuitem" aria-disabled="true"><Icon size={16} aria-hidden="true" /><span>{label}<small>Coming soon</small></span></span>;
              })}
            </div>
          </div>
          <ApplyLink className="nav-cta" onClick={closeNavigation}>Apply now</ApplyLink>
        </nav>
      </header>
      <main>
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="footer-main">
          <div className="footer-identity">
            <Link to="/" className="footer-brand">
              <img src={assetPaths.logo} alt="" loading="lazy" />
              <strong>{schoolInfo.name}</strong>
            </Link>
            <p>{schoolInfo.motto}. Transforming Lives Through Quality Healthcare Education.</p>
          </div>
          <nav className="footer-section" aria-label="College links">
            <h2>Explore</h2>
            <ul className="footer-link-list">
              <li><Link to="/about">About us</Link></li>
              <li><Link to="/leadership/executive">Leadership</Link></li>
              {navItems.slice(2).map(([label, path]) => (
                <li key={path}><Link to={path}>{label}</Link></li>
              ))}
            </ul>
          </nav>
          <nav className="footer-section" aria-label="College portals">
            <h2>Portals</h2>
            <ul className="footer-link-list">
              {publicPortals().map(({ id, label, href }) => (
                <li key={id}>
                  {href ? <a href={href} target="_blank" rel="noopener noreferrer">{label}</a>
                    : <span className="footer-portal-unavailable" aria-disabled="true">{label}<small>Coming soon</small></span>}
                </li>
              ))}
              <li><ApplyLink label="Applicant Portal">Applicant Portal</ApplyLink></li>
            </ul>
          </nav>
          <section className="footer-section footer-contact" aria-labelledby="footer-contact-heading">
            <h2 id="footer-contact-heading">Contact us</h2>
            <address className="footer-contact-list">
              <div><MapPin size={18} aria-hidden="true" /><span>{schoolInfo.address}</span></div>
              <div><Mail size={18} aria-hidden="true" /><a href={`mailto:${schoolInfo.email}`}>{schoolInfo.email}</a></div>
              <div><Phone size={18} aria-hidden="true" /><span>{schoolInfo.phoneDisplay}</span></div>
            </address>
          </section>
        </div>
        <div className="footer-bottom">
          <small>© {new Date().getFullYear()} {schoolInfo.shortName}. All rights reserved.</small>
          <Link to="/privacy">Website privacy</Link>
        </div>
      </footer>
    </div>
  );
}
