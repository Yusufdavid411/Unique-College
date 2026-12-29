import { useEffect, useState } from "react";
import Seo from "../../components/Seo.jsx";
import FallbackImage from "../../components/FallbackImage.jsx";
import { api, assetUrl } from "../../api/client.js";
import { officialGallery } from "../../data/siteData.js";

const official = officialGallery.map(([title, category, image], index) => ({
  id: "official-" + index, title, category, imagePath: image
}));

function groupByCategory(items) {
  const groups = new Map();
  for (const item of items) {
    const category = item.category.trim();
    const key = category.toLocaleLowerCase();
    if (!groups.has(key)) groups.set(key, { category, items: [] });
    groups.get(key).items.push(item);
  }
  return [...groups.values()];
}

export default function Gallery() {
  const [items, setItems] = useState([]);
  const [state, setState] = useState("loading");
  const [selectedCategory, setSelectedCategory] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    api.get("/gallery/public", { signal: controller.signal })
      .then((res) => { if (!controller.signal.aborted) { setItems(res.data.data); setState("ready"); } })
      .catch(() => { if (!controller.signal.aborted) setState("error"); });
    return () => controller.abort();
  }, []);

  const categories = groupByCategory([...official, ...items]);
  const visibleCategories = categories.filter(({ category }) => !selectedCategory || selectedCategory === category);

  return (
    <>
      <Seo title="Gallery" description="Medical, academic, and laboratory gallery for Unique College." />
      <section className="page-hero compact"><span className="eyebrow">Gallery</span><h1>Campus Life, Academic Learning, And Student Activities.</h1></section>
      <section className="section">
        <label className="gallery-album-selector">Browse gallery albums
          <select value={selectedCategory} onChange={(event) => setSelectedCategory(event.target.value)}>
            <option value="">All albums</option>
            {categories.map(({ category }) => <option key={category} value={category}>{category}</option>)}
          </select>
        </label>
        {state === "loading" && <p role="status">Loading the latest gallery photos…</p>}
        {state === "error" && <p role="alert">Latest gallery photos could not be loaded. Please try again shortly.</p>}
        {visibleCategories.map(({ category, items: album }) => (
          <section className="gallery-album" key={category} aria-label={category + " gallery album"}>
            <div className="section-heading"><h2>{category}</h2></div>
            <div className="gallery-grid">
              {album.map((item) => (
                <article className="gallery-card" key={item.id}>
                  <FallbackImage src={assetUrl(item.imagePath)} unavailableLabel="Image unavailable" alt={item.title} loading="lazy" />
                  <div><strong>{item.title}</strong><span>{category}</span>{item.description && <p className="gallery-description">{item.description}</p>}</div>
                </article>
              ))}
            </div>
          </section>
        ))}
      </section>
    </>
  );
}
