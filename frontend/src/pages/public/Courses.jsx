import CourseCard from "../../components/CourseCard.jsx";
import Seo from "../../components/Seo.jsx";
import { usePublicProgrammes } from "../../api/publicProgrammes.js";

export default function Courses() {
  const { programmes, state } = usePublicProgrammes();
  return (
    <>
      <Seo title="Courses" description="Health science programmes, duration, and requirements at Unique College." />
      <section className="page-hero compact">
        <span className="eyebrow">Programmes</span>
        <h1>Health Science Programmes Designed For Practical Healthcare Service.</h1>
        <p>Explore each programme at your own pace and open the details only when you need admission information.</p>
      </section>

      <section className="section course-directory-section">
        <div className="section-heading">
          <span className="eyebrow">Academic Programmes</span>
          <h2>Choose Your Area Of Study</h2>
          <p>Review the programme overview first, then expand a card to see its admission requirements and application link.</p>
        </div>
        <div className="course-card-grid">
          {state === "loading" && <p role="status">Loading programmes…</p>}
          {state === "error" && <p role="alert">Programmes could not be loaded. Please try again shortly.</p>}
          {state === "ready" && !programmes.length && <p>No programmes are currently published.</p>}
          {programmes.map((program, index) => (
            <CourseCard program={program} index={index} key={program.id} />
          ))}
        </div>
      </section>
    </>
  );
}
