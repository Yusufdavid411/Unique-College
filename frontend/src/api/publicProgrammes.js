import { useEffect, useState } from "react";
import { api } from "./client.js";

export function usePublicProgrammes() {
  const [programmes, setProgrammes] = useState([]);
  const [state, setState] = useState("loading");
  useEffect(() => {
    const controller = new AbortController();
    api.get("/settings/public-programmes/public", { signal: controller.signal, notifyOnError: false })
      .then(({ data }) => { if (!controller.signal.aborted) { setProgrammes(data.data); setState("ready"); } })
      .catch(() => { if (!controller.signal.aborted) setState("error"); });
    return () => controller.abort();
  }, []);
  return { programmes, state };
}
