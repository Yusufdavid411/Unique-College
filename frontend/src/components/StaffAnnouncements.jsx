import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, apiErrorMessage } from "../api/client.js";
import { portalPath } from "../api/portalLinks.js";
import { notify } from "../api/notifications.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useStaffWorkspace } from "../context/StaffWorkspaceContext.jsx";
import "../styles/staff-announcements.css";

const pollInterval = 30000;
const inboxChanged = "staff-announcements-changed";
const dateFormat = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" });
function label(item) {
  return item.source === "GENERAL" ? "Administration" : "Department notice · " + item.department.name;
}

export function useStaffAnnouncementUnread({ enabled = true } = {}) {
  const [count, setCount] = useState(null);
  useEffect(() => {
    if (!enabled) { setCount(null); return; }
    const controller = new AbortController();
    let pending = false;
    const refresh = async () => {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const { data } = await api.get("/announcements/staff/unread-count", { signal: controller.signal, notifyOnError: false });
        if (!controller.signal.aborted) setCount(data.data.unreadCount);
      } catch { if (!controller.signal.aborted) setCount(null); }
      finally { pending = false; }
    };
    refresh();
    const timer = window.setInterval(refresh, pollInterval);
    window.addEventListener("focus", refresh);
    window.addEventListener(inboxChanged, refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort(); window.clearInterval(timer); window.removeEventListener("focus", refresh);
      window.removeEventListener(inboxChanged, refresh); document.removeEventListener("visibilitychange", refresh);
    };
  }, [enabled]);
  return count;
}

export function StaffAnnouncementIndicator() {
  const count = useStaffAnnouncementUnread();
  return <Link to={portalPath("/staff/announcements")} className="button secondary">Announcements{count != null && count > 0 ? " · " + count + " unread" : ""}</Link>;
}

export default function StaffAnnouncements({ compact = false }) {
  const { user } = useAuth();
  const workspace = useStaffWorkspace();
  const canCompose = Boolean(workspace?.record?.departments?.some(department => department.canManage));
  const canPublishStudents = user?.permissions?.includes("announcements.manage");
  const [cursors, setCursors] = useState([null]);
  const cursor = compact ? null : cursors[cursors.length - 1];
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const lastCount = useRef(null);
  const refresh = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function load(initial = false) {
      if (pending || (!initial && document.hidden)) return;
      pending = true;
      if (initial) { setLoading(true); setError(""); setResult(null); }
      try {
        const { data } = await api.get("/announcements/staff/inbox", { signal: controller.signal, params: cursor ? { cursor } : {}, notifyOnError: false });
        if (!controller.signal.aborted) {
          const next = data.data;
          if (lastCount.current !== null && next.unreadCount > lastCount.current && !document.hidden) {
            notify({ title: "New staff announcement", message: "You have " + next.unreadCount + " unread staff " + (next.unreadCount === 1 ? "announcement." : "announcements."), type: "info" });
          }
          lastCount.current = next.unreadCount;
          setResult(next); setError("");
        }
      } catch (failure) {
        if (!controller.signal.aborted) { setResult(null); setError(apiErrorMessage(failure, "Announcements could not be loaded.")); }
      } finally { pending = false; if (!controller.signal.aborted) setLoading(false); }
    }
    const check = () => load();
    load(true);
    const timer = window.setInterval(check, pollInterval);
    window.addEventListener("focus", check); document.addEventListener("visibilitychange", check);
    return () => {
      controller.abort(); window.clearInterval(timer);
      window.removeEventListener("focus", check); document.removeEventListener("visibilitychange", check);
    };
  }, [cursor, revision]);

  async function markRead(item) {
    if (busyId) return;
    const key = item.source + item.id;
    setBusyId(key); setError("");
    try {
      await api.post("/announcements/staff/read", { source: item.source, id: item.id, version: item.version });
      setResult(current => current && ({
        ...current, unreadCount: Math.max(0, current.unreadCount - (item.isRead ? 0 : 1)),
        items: current.items.map(row => row.source === item.source && row.id === item.id && row.version === item.version ? { ...row, isRead: true } : row)
      }));
      if (lastCount.current != null) lastCount.current = Math.max(0, lastCount.current - (item.isRead ? 0 : 1));
      window.dispatchEvent(new Event(inboxChanged));
    } catch (failure) {
      setError(apiErrorMessage(failure));
      refresh();
    } finally { setBusyId(""); }
  }

  const entries = compact ? result?.items.slice(0, 3) : result?.items;
  return <section className={compact ? "student-card staff-announcements" : "portal-page staff-announcements"}>
    {compact ? <h2>Latest announcements</h2> : <header className="admin-header"><span className="eyebrow">Staff communication</span><h1>Announcements</h1><p>Receive school-wide, targeted and department notices in one inbox.</p></header>}
    {result && <p role="status" className="staff-announcements-count">{result.unreadCount === 0 ? "No unread announcements" : result.unreadCount + " unread " + (result.unreadCount === 1 ? "announcement" : "announcements")}</p>}
    {!compact && <div className="portal-form-actions">
      <button type="button" className="button secondary" disabled={loading || Boolean(busyId)} onClick={refresh}>Refresh</button>
      {canCompose && <Link className="button secondary" to={portalPath("/staff/departments")}>Post a department notice</Link>}
      {canPublishStudents && <Link className="button secondary" to={portalPath("/staff/student-announcements")}>Manage student announcements</Link>}
    </div>}
    {loading && <p role="status">Loading announcements…</p>}
    {error && <p role="alert">{error}</p>}
    {!loading && result && !entries?.length && <p>No announcements on this page.</p>}
    {entries?.length > 0 && <div className="staff-announcement-items">
      {entries.map(item => <article className="staff-announcement-item" key={item.source + item.id}>
        <div className="staff-announcement-meta"><strong>{label(item)}</strong>{!item.isRead && <span className="staff-announcement-new">Unread</span>}</div>
        <h3>{item.title}</h3>
        <p className="staff-announcement-date">{item.source === "DEPARTMENT" ? item.senderName + " · " : ""}{dateFormat.format(new Date(item.timestamp))} WAT</p>
        {compact ? <p>{item.body.slice(0, 130)}{item.body.length > 130 ? "…" : ""}</p> : <>
          <p className="staff-announcement-body">{item.body}</p>
          {item.timetableFrom && item.department && <Link className="button secondary" to={portalPath("/staff/timetable") + "?" + new URLSearchParams({ from: item.timetableFrom, through: item.timetableThrough, department: item.department.id })}>Open shared timetable</Link>}
          {!item.isRead && <button className="button secondary" type="button" disabled={Boolean(busyId)} onClick={() => markRead(item)}>{busyId === item.source + item.id ? "Saving…" : "Mark as read"}</button>}
        </>}
      </article>)}
    </div>}
    {compact ? <Link className="button secondary" to={portalPath("/staff/announcements")}>Open announcements inbox</Link> : <nav className="portal-form-actions" aria-label="Announcements pages">
      <button type="button" disabled={loading || Boolean(busyId) || cursors.length === 1} onClick={() => setCursors(current => current.slice(0, -1))}>Previous</button>
      <span>Page {cursors.length}</span>
      <button type="button" disabled={loading || Boolean(busyId) || !result?.nextCursor} onClick={() => setCursors(current => [...current, result.nextCursor])}>Next</button>
    </nav>}
  </section>;
}
