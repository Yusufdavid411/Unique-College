import { useEffect, useState } from "react";
import { api, assetUrl } from "./client.js";

// Every consumer uses the same approved public document, never account or appointment data.
export function useLeadershipDirectory() {
  const [state, setState] = useState({ profiles: [], welcome: null, loading: true, error: false });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let sequence = 0;
    async function refresh() {
      const request = ++sequence;
      try {
        const { data } = await api.get("/leadership/public", { signal: controller.signal, notifyOnError: false });
        if (controller.signal.aborted || sequence !== request) return;
        const profiles = data.data.profiles.map((profile) => ({ ...profile, image: assetUrl(profile.image) }));
        const welcome = profiles.find((profile) => profile.id === data.data.welcome?.id) || null;
        setState({ profiles, welcome, loading: false, error: false });
      } catch {
        if (!controller.signal.aborted && sequence === request) setState({ profiles: [], welcome: null, loading: false, error: true });
      }
    }
    refresh();
    const focus = () => { if (!document.hidden) refresh(); };
    window.addEventListener("focus", focus);
    const timer = window.setInterval(focus, 60000);
    return () => { controller.abort(); window.removeEventListener("focus", focus); window.clearInterval(timer); };
  }, [revision]);
  return { ...state, retry: () => setRevision((value) => value + 1) };
}
