import { useEffect, useState } from "react";
import Seo from "../../components/Seo.jsx";
import FallbackImage from "../../components/FallbackImage.jsx";
import { api, assetUrl } from "../../api/client.js";

export default function News() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    api
      .get("/news/public")
      .then((res) => setItems(res.data.data))
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  return (
    <>
      <Seo title="News" description="News and announcements from Unique College." />
      <section className="page-hero compact"><span className="eyebrow">News</span><h1>Articles, Announcements, And Academic Updates.</h1></section>
      <section className="section cards-grid">
        {error && <p role="alert">News could not be loaded. Please try again shortly.</p>}
        {!loading && !error && !items.length && (
          <div className="empty-state">No published news yet. Please check back for official school announcements.</div>
        )}
        {items.map((item) => (
          <article className="news-card news-card-media" key={item.id}>
            <FallbackImage
              src={assetUrl(item.imagePath)}
              unavailableLabel="Image unavailable"
              alt={item.title}
              loading="lazy"
            />
            <h2>{item.title}</h2>
            <p>{item.excerpt}</p>
            {item.content && <p>{item.content}</p>}
          </article>
        ))}
      </section>
    </>
  );
}
