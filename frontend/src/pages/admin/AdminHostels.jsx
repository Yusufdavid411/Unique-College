import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../../api/client.js";
import { notify } from "../../api/notifications.js";
import { useConfirmation } from "../../context/ConfirmationContext.jsx";
import { ErrorToast } from "../../components/ToastNotifications.jsx";

const dateLabel = (value) => new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeZone: "Africa/Lagos" }).format(new Date(value));
const identityLabel = (record) => record.student.application.fullName + " · " + (record.student.application.studentNumber || "No student number");
const cohortLabel = (record) => record.programme.department.name + " · " + record.programme.name + " · " + record.level.name + " · " + record.session.name;

function Pager({ page, total, change, busy }) {
  return <div className="portal-action-row"><button className="button secondary" type="button" disabled={busy || page <= 1} onClick={() => change(page - 1)}>Previous</button><span>Page {page} of {Math.max(1, Math.ceil(total / 25))} · {total} records</span><button className="button secondary" type="button" disabled={busy || page * 25 >= total} onClick={() => change(page + 1)}>Next</button></div>;
}

function HostelForm({ hostel, busy, save }) {
  return <form className="student-form" onSubmit={(event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    save(hostel ? "/hostels/" + hostel.id : "/hostels", hostel ? "PATCH" : "POST", { ...data, location: data.location || null }, hostel ? null : form);
  }}><fieldset className="student-field-grid" disabled={busy}>
    <label>Hostel code<input name="code" required maxLength={40} defaultValue={hostel?.code || ""} /></label>
    <label>Hostel name<input name="name" required maxLength={120} defaultValue={hostel?.name || ""} /></label>
    <label>Location (optional)<input name="location" maxLength={200} defaultValue={hostel?.location || ""} /></label>
  </fieldset><button className="button primary" type="submit" disabled={busy}>{hostel ? "Update hostel" : "Add hostel"}</button></form>;
}

function RoomForm({ room, hostelId, busy, save }) {
  return <form className="student-form" onSubmit={(event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    save(room ? "/hostels/rooms/" + room.id : "/hostels/" + hostelId + "/rooms", room ? "PATCH" : "POST", { code: data.code, capacity: Number(data.capacity) }, room ? null : form);
  }}><fieldset className="student-field-grid" disabled={busy}>
    <label>Room code or number<input required name="code" maxLength={40} defaultValue={room?.code || ""} /></label>
    <label>Capacity<input required type="number" name="capacity" min={1} max={1000} step={1} defaultValue={room?.capacity || ""} /></label>
  </fieldset><button className="button secondary" type="submit" disabled={busy}>{room ? "Update room" : "Add room"}</button></form>;
}

export default function AdminHostels() {
  const confirm = useConfirmation();
  const [inventory, setInventory] = useState(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), [revision, setRevision] = useState(0);
  const [roomId, setRoomId] = useState(""), [enrolmentId, setEnrolmentId] = useState("");
  const [sessionId, setSessionId] = useState(""), [draftSearch, setDraftSearch] = useState(""), [search, setSearch] = useState(""), [eligiblePage, setEligiblePage] = useState(1), [eligible, setEligible] = useState(null);
  const [allocationFilter, setAllocationFilter] = useState({ roomId: "", status: "ACTIVE" }), [allocationPage, setAllocationPage] = useState(1), [allocations, setAllocations] = useState(null);
  const [eligibleError, setEligibleError] = useState(""), [allocationError, setAllocationError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    api.get("/hostels/inventory", { signal: controller.signal }).then(({ data }) => { if (!controller.signal.aborted) setInventory(data.data); })
      .catch((failure) => { if (!controller.signal.aborted) { setInventory(null); setError(apiErrorMessage(failure)); } });
    return () => controller.abort();
  }, [revision]);
  useEffect(() => {
    const controller = new AbortController();
    setEligible(null); setEligibleError(""); setEnrolmentId("");
    if (sessionId) api.get("/hostels/eligible", { params: { sessionId, search, page: eligiblePage }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setEligible(data.data); })
      .catch((failure) => { if (!controller.signal.aborted) setEligibleError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [sessionId, search, eligiblePage, revision]);
  useEffect(() => {
    const controller = new AbortController();
    setAllocations(null); setAllocationError("");
    api.get("/hostels/allocations", { params: { ...allocationFilter, roomId: allocationFilter.roomId || undefined, page: allocationPage }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setAllocations(data.data); })
      .catch((failure) => { if (!controller.signal.aborted) setAllocationError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [allocationFilter, allocationPage, revision]);

  async function mutate(url, method, data, form) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await api.request({ url, method, data });
      form?.reset(); notify({ title: response.data.message || "Saved", type: "info" });
      setRevision((value) => value + 1);
    } catch (failure) { setError(apiErrorMessage(failure)); }
    finally { setBusy(false); }
  }

  const rooms = (inventory?.hostels || []).flatMap((hostel) => hostel.rooms.map((room) => ({ ...room, hostelName: hostel.name, hostelActive: hostel.isActive })));
  const availableRooms = rooms.filter((room) => room.isActive && room.hostelActive && room.available > 0);
  const chosenRoom = availableRooms.find((record) => record.id === roomId);
  const student = eligible?.records.find((record) => record.id === enrolmentId && !record.hasActiveAllocation);

  return <div className="admin-page hostel-page"><header className="admin-header"><span className="eyebrow">Student services</span><h1>Hostel management</h1><p>Configure official hostel inventory and allocate a confirmed student to an available room. No allocations are made automatically and no hostel fees are calculated here.</p></header><ErrorToast message={error} />
    {!inventory ? <section className="form-panel"><p>{error ? "Hostel inventory could not be loaded." : "Loading hostel inventory…"}</p>{error && <button type="button" className="button" onClick={() => setRevision((value) => value + 1)}>Retry</button>}</section> : <>
      <section className="form-panel"><h2>Hostel inventory</h2>
        <HostelForm busy={busy} save={mutate} />
        {!inventory.hostels.length && <p>No hostels configured.</p>}
        {inventory.hostels.map((hostel) => <details className="settings-panel" key={hostel.id}><summary>{hostel.name} · {hostel.code} · {hostel.isActive ? "Active" : "Disabled"}</summary><div className="form-panel">
          <p>{hostel.location || "No location recorded"}</p><HostelForm hostel={hostel} key={hostel.updatedAt} busy={busy} save={mutate} />
          <button type="button" className="button secondary" disabled={busy} onClick={async () => {
            if (!hostel.isActive || await confirm({ title: "Disable this hostel?", message: "All active allocations must have ended before disabling a hostel.", confirmLabel: "Disable hostel", danger: true })) mutate("/hostels/" + hostel.id, "PATCH", { isActive: !hostel.isActive });
          }}>{hostel.isActive ? "Disable hostel" : "Enable hostel"}</button>
          <h3>Rooms</h3>{hostel.isActive && <RoomForm hostelId={hostel.id} busy={busy} save={mutate} />}
          {!hostel.rooms.length && <p>No rooms configured for this hostel.</p>}
          {hostel.rooms.map((room) => <details className="settings-panel" key={room.id}><summary>Room {room.code} · {room.occupied}/{room.capacity} occupied · {room.isActive ? "Active" : "Disabled"}</summary><div className="form-panel"><RoomForm room={room} key={room.updatedAt} busy={busy} save={mutate} /><button type="button" className="button secondary" disabled={busy} onClick={async () => {
            if (!room.isActive || await confirm({ title: "Disable this room?", message: "All active allocations must have ended before disabling a room.", confirmLabel: "Disable room", danger: true })) mutate("/hostels/rooms/" + room.id, "PATCH", { isActive: !room.isActive });
          }}>{room.isActive ? "Disable room" : "Enable room"}</button></div></details>)}
        </div></details>)}
      </section>
      <section className="form-panel"><h2>Allocate a room</h2><p>Only active, confirmed academic enrolments are eligible. A student may have only one active allocation at a time.</p>
        <div className="student-field-grid">
          <label>Available room<select value={roomId} onChange={(event) => setRoomId(event.target.value)} disabled={busy}><option value="">Choose available room</option>{availableRooms.map((room) => <option key={room.id} value={room.id}>{room.hostelName} · {room.code} ({room.available} spaces left)</option>)}</select></label>
          <label>Academic session<select value={sessionId} disabled={busy} onChange={(event) => { setSessionId(event.target.value); setEligiblePage(1); setEligible(null); setEnrolmentId(""); }}><option value="">Choose session</option>{inventory.sessions.map((session) => <option key={session.id} value={session.id}>{session.name}</option>)}</select></label>
        </div>
        {!availableRooms.length && <p>No active hostel room has remaining capacity.</p>}
        {sessionId && <><form className="student-form" onSubmit={(event) => { event.preventDefault(); setSearch(draftSearch.trim()); setEligiblePage(1); }}><div className="student-field-grid"><label>Search student name or number<input value={draftSearch} onChange={(event) => setDraftSearch(event.target.value)} maxLength={100} /></label><button type="submit" className="button secondary" disabled={busy}>Search</button></div></form>
          <ErrorToast message={eligibleError} />{!eligible ? <p>{eligibleError ? "Student search could not load." : "Loading confirmed students…"}</p> : <>
            {eligible.records.length ? <div className="admin-list">{eligible.records.map((record) => <article className="admin-list-item" key={record.id}>
              <div><strong>{identityLabel(record)}</strong><span>{cohortLabel(record)}</span></div>
              <button type="button" className={enrolmentId === record.id ? "button primary" : "button secondary"} disabled={busy || record.hasActiveAllocation} onClick={() => setEnrolmentId(record.id)}>{record.hasActiveAllocation ? "Already allocated" : enrolmentId === record.id ? "Selected" : "Select student"}</button>
            </article>)}</div> : <p>No confirmed eligible enrolment matches your search.</p>}
            <Pager page={eligiblePage} total={eligible.total} change={setEligiblePage} busy={busy} />
          </>}
        </>}
        {student && chosenRoom && <p>Allocate {identityLabel(student)} to {chosenRoom.hostelName}, room {chosenRoom.code}.</p>}
        <button type="button" className="button primary" disabled={busy || !student || !chosenRoom} onClick={async () => {
          if (await confirm({ title: "Allocate this room?", message: identityLabel(student) + " will be allocated to " + chosenRoom.hostelName + ", room " + chosenRoom.code + ".", confirmLabel: "Confirm allocation" })) mutate("/hostels/allocations", "POST", { roomId: chosenRoom.id, enrolmentId: student.id });
        }}>Allocate room</button>
      </section>
      <section className="form-panel"><h2>Allocation register</h2><div className="student-field-grid">
        <label>Room<select value={allocationFilter.roomId} disabled={busy} onChange={(event) => { setAllocationFilter((value) => ({ ...value, roomId: event.target.value })); setAllocationPage(1); }}><option value="">All rooms</option>{rooms.map((room) => <option key={room.id} value={room.id}>{room.hostelName} · {room.code}</option>)}</select></label>
        <label>Allocation status<select value={allocationFilter.status} disabled={busy} onChange={(event) => { setAllocationFilter((value) => ({ ...value, status: event.target.value })); setAllocationPage(1); }}><option value="ACTIVE">Active</option><option value="ENDED">Ended</option><option value="ALL">All</option></select></label>
      </div><ErrorToast message={allocationError} />{!allocations ? <p>{allocationError ? "Allocation register could not load." : "Loading allocations…"}</p> : <>
        {!allocations.records.length ? <p>No allocations in this selection.</p> : <div className="admin-list">{allocations.records.map((record) => <article className="admin-list-item" key={record.id}><div><strong>{record.hostelName} · Room {record.roomCode}</strong><span>{identityLabel(record.enrolment)}</span><small>{cohortLabel(record.enrolment)} · Allocated {dateLabel(record.assignedAt)}{record.endedAt ? " · Ended " + dateLabel(record.endedAt) : " · Active"}</small></div>{!record.endedAt && <button type="button" className="button secondary" disabled={busy} onClick={async () => {
          if (await confirm({ title: "End this allocation?", message: "Release this room space for another student. The historical record remains.", confirmLabel: "End allocation", danger: true })) mutate("/hostels/allocations/" + record.id + "/end", "POST", {});
        }}>End allocation</button>}</article>)}</div>}
        <Pager page={allocationPage} total={allocations.total} change={setAllocationPage} busy={busy} />
      </>}</section>
    </>}
  </div>;
}
