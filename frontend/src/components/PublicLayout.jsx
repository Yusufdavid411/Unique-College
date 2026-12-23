import { NavLink, Outlet, Link, useLocation } from "react-router-dom";
import { BriefcaseBusiness, ChevronDown, Crown, GraduationCap, Landmark, Mail, MapPin, Menu, Phone, UsersRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { assetPaths } from "../data/siteData.js";
import { useSchool } from "../context/SchoolContext.jsx";
import ApplyLink from "./ApplyLink.jsx";
import PublicVisitorTracker from "./PublicVisitorTracker.jsx";
import { publicPortals, studentPortalHref } from "../api/portalLinks.js";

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
        <div className="footer-identity">
          <img src={assetPaths.logo} alt="Unique College logo" loading="lazy" />
          <div>
            <strong>{schoolInfo.name}</strong>
            <p>{schoolInfo.motto}. Transforming Lives Through Quality Healthcare Education.</p>
          </div>
        </div>
        <div className="footer-contact-list">
          <a href={studentPortalHref()} target="_blank" rel="noopener noreferrer">Student portal</a>
          <Link to="/privacy">Website privacy</Link>
          <span><MapPin size={18} />{schoolInfo.address}</span>
          <span><Mail size={18} />{schoolInfo.email}</span>
          <span><Phone size={18} />{schoolInfo.phoneDisplay}</span>
        </div>
      </footer>
    </div>
  );
}
