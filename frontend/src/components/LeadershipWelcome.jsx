import { CheckCircle2 } from "lucide-react";
import { useLeadershipDirectory } from "../api/leadership.js";

export default function LeadershipWelcome({ about = false }) {
  const { welcome: profile } = useLeadershipDirectory();
  if (!profile?.welcome) return null;
  return <section className={`section leadership-section${about ? " about-leadership" : ""}`}>
    <div className="leader-portrait">
      <img src={profile.image} alt={profile.name} loading="lazy" />
      <div><strong>{profile.name}</strong><span>{profile.role}</span></div>
    </div>
    <div className="leader-copy">
      <span className="eyebrow">{profile.welcome.label}</span>
      <h2>{profile.welcome.title}</h2>
      {profile.welcome.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
      {!about && <div className="leader-points">
        {profile.welcome.points.map((point, index) => <span key={index}><CheckCircle2 size={20} />{point}</span>)}
      </div>}
    </div>
  </section>;
}
