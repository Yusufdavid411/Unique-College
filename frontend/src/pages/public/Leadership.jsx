import { useEffect, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import LeadershipImageLightbox from "../../components/LeadershipImageLightbox.jsx";
import LeadershipProfileCard from "../../components/LeadershipProfileCard.jsx";
import Seo from "../../components/Seo.jsx";
import { useLeadershipDirectory } from "../../api/leadership.js";

const leadershipCategories = {
  executive: {
    group: "Executive Leadership",
    label: "Executive Leadership",
    title: "Executive Leadership",
    text: "Meet the executive officer providing the college's institutional vision, strategic direction, and commitment to academic excellence."
  },
  board: {
    group: "Board Members",
    label: "Governing Board",
    title: "Governing Board",
    text: "Council and board leaders providing governance, advisory strength, policy direction, and institutional oversight."
  },
  management: {
    group: "Management Staff",
    label: "Management Staff",
    title: "Management Staff",
    text: "Administrative, academic, assessment, student affairs, research, IT, and coordination officers supporting daily institutional service."
  },
  hods: {
    group: "Departmental HODs",
    label: "Heads of Departments (HODs)",
    title: "Heads of Departments",
    text: "Heads of department coordinating teaching, practical learning, welcome guidance, and student professional readiness."
  }
};

export default function Leadership() {
  const { category } = useParams();
  const { profiles, loading, error, retry } = useLeadershipDirectory();
  const [selectedPortrait, setSelectedPortrait] = useState(null);
  const selectedCategory = leadershipCategories[category];

  useEffect(() => {
    setSelectedPortrait(null);
  }, [category]);

  if (!selectedCategory) return <Navigate to="/leadership/executive" replace />;

  const selectedProfiles = profiles.filter((profile) => profile.group === selectedCategory.group);

  return (
    <>
      <Seo
        title={`${selectedCategory.title} | Leadership`}
        description={`Meet the ${selectedCategory.title.toLowerCase()} of Unique College of Health Science and Technology.`}
      />
      <section className="page-hero compact leadership-hero">
        <span className="eyebrow">Leadership & Administration</span>
        <h1>{selectedCategory.title}</h1>
        <p>{selectedCategory.text}</p>
      </section>

      <section className="section leadership-directory-section">
        <div className="leadership-results" key={category}>
          <div className="leadership-results-heading">
            <div>
              <span className="eyebrow">Leadership Directory</span>
              <h2>Meet Our {selectedCategory.title}</h2>
              <p>Open a profile for more details, or select a portrait to view the full leadership gallery.</p>
            </div>
          </div>
          {loading && <p role="status">Loading leadership profiles…</p>}
          {error && <p role="status">Leadership profiles could not be loaded. <button type="button" className="button secondary" onClick={retry}>Retry</button></p>}
          {!loading && !error && !selectedProfiles.length && <p>No published profiles in this category yet.</p>}
          <div className="leadership-grid">
            {selectedProfiles.map((profile, index) => (
              <LeadershipProfileCard
                profile={profile}
                onOpenPortrait={() => setSelectedPortrait(index)}
                key={profile.id}
              />
            ))}
          </div>
        </div>
      </section>

      {selectedPortrait !== null && selectedProfiles[selectedPortrait] && (
        <LeadershipImageLightbox
          profiles={selectedProfiles}
          currentIndex={selectedPortrait}
          onChange={setSelectedPortrait}
          onClose={() => setSelectedPortrait(null)}
        />
      )}
    </>
  );
}
