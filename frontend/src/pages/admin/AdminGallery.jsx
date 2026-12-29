import { useEffect, useState } from "react";
import AdminNotice from "../../components/AdminNotice.jsx";
import CmsImage from "../../components/CmsImage.jsx";
import LoadingButton from "../../components/LoadingButton.jsx";
import { api, apiErrorMessage } from "../../api/client.js";
import { officialGallery } from "../../data/siteData.js";

const blank = { title: "", category: "", description: "", isPublished: true };

export default function AdminGallery() {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(blank);
  const [image, setImage] = useState(null);
  const [editing, setEditing] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState({ type: "", message: "" });

  function load() {
    setLoading(true);
    api
      .get("/gallery")
      .then((res) => setItems(res.data.data))
      .catch((error) => setNotice({ type: "error", message: apiErrorMessage(error, "Gallery could not be loaded.") }))
      .finally(() => setLoading(false));
  }

  useEffect(load, []);

  async function submit(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setSubmitting(true);
    setNotice({ type: "", message: "" });
    const data = new FormData();
    Object.entries(form).forEach(([key, value]) => data.append(key, value));
    if (image) data.append("image", image);
    try {
      if (editing) await api.put("/gallery/" + editing, data);
      else await api.post("/gallery", data);
      setEditing("");
      setForm(blank);
      setImage(null);
      formElement.reset();
      setNotice({ type: "success", message: form.isPublished ? `Image published to Gallery / ${form.category.trim()}.` : `Draft saved in Gallery / ${form.category.trim()}. Not visible publicly.` });
      load();
    } catch (error) {
      setNotice({ type: "error", message: apiErrorMessage(error, "Gallery image could not be saved.") });
    } finally {
      setSubmitting(false);
    }
  }

  async function remove(id) {
    setBusyId(id);
    setNotice({ type: "", message: "" });
    try {
      await api.delete(`/gallery/${id}`);
      setNotice({ type: "success", message: "Gallery image deleted." });
      load();
    } catch (error) {
      setNotice({ type: "error", message: apiErrorMessage(error, "Gallery image could not be deleted.") });
    } finally {
      setBusyId("");
    }
  }

  const categories = [...new Set([...officialGallery.map(([, category]) => category), ...items.map((item) => item.category)])].sort();

  return (
    <div className="admin-page admin-two-col">
      <section>
        <header className="admin-header"><span className="eyebrow">Uploads</span><h1>Manage gallery</h1><p>Choose the album or category for each image. Published images appear only in the website Gallery.</p></header>
        <AdminNotice type={notice.type}>{notice.message}</AdminNotice>
        <div className="admin-gallery-list">
          {loading && <div className="empty-state">Loading gallery...</div>}
          {!loading && !items.length && <div className="empty-state">No gallery images have been uploaded yet.</div>}
          {!loading && items.map((item) => (
            <article key={item.id}>
              <CmsImage path={item.imagePath} isPublished={item.isPublished} unavailableLabel="Image unavailable" alt={item.title} />
              <div><strong>{item.title}</strong><span>{item.category} · {item.isPublished ? "Published" : "Draft"}</span></div>
              <button type="button" disabled={submitting} onClick={() => { setEditing(item.id); setImage(null); setForm({ title: item.title, category: item.category, description: item.description || "", isPublished: item.isPublished }); }}>Edit</button>
              <LoadingButton className="list-button" loading={busyId === item.id} loadingText="Deleting..." onClick={() => remove(item.id)}>
                Delete
              </LoadingButton>
            </article>
          ))}
        </div>
      </section>
      <form key={editing || "new"} className="form-panel" onSubmit={submit}>
        <h2>{editing ? "Edit gallery item" : "Upload image"}</h2>
        <label>Photo title<input required placeholder="Title" maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
        <label>Gallery album / category<input required list="gallery-categories" placeholder="Choose an existing category or type a new one" minLength={2} maxLength={120} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></label>
        <datalist id="gallery-categories">{categories.map((category) => <option key={category} value={category} />)}</datalist>
        <label>Description (optional)<textarea rows="4" placeholder="Description" maxLength={2000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        <label className="file-field">{editing ? "Replace image (optional)" : "Image"}<input required={!editing} accept="image/png,image/jpeg,image/webp" type="file" onChange={(e) => setImage(e.target.files?.[0] || null)} /></label>
        <label className="check-field"><input type="checkbox" checked={form.isPublished} onChange={(e) => setForm({ ...form, isPublished: e.target.checked })} /> Published</label>
        <LoadingButton type="submit" loading={submitting} loadingText="Saving image...">Save image</LoadingButton>
        {editing && <button type="button" onClick={() => { setEditing(""); setForm(blank); setImage(null); }}>Cancel edit</button>}
      </form>
    </div>
  );
}
