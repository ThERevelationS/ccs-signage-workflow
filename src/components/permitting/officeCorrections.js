import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";

export const CORRECTIONS_CHANGED = "permit-office-corrections-changed";

export async function loadOfficeCorrections(session_token) {
  const events = [];
  let offset = 0;
  do {
    const page = (await base44.functions.invoke("permitOfficeAction", {action:"corrections", session_token, offset})).data;
    events.push(...page.events);
    if (page.next != null && page.next <= offset) throw Error("Invalid cursor");
    offset = page.next;
  } while (offset != null);
  return events;
}

export function useOfficeCorrections(sessionToken) {
  const [state, setState] = useState({events:[], failed:false});
  useEffect(() => {
    if (!sessionToken) return;
    let active = true;
    // A failed refresh keeps the last good corrections and says so.
    const load = () => loadOfficeCorrections(sessionToken)
      .then(events => { if (active) setState({events, failed:false}); })
      .catch(() => { if (active) setState(prev => ({...prev, failed:true})); });
    load();
    const timer = setInterval(load, 5 * 60 * 1000);
    window.addEventListener(CORRECTIONS_CHANGED, load);
    return () => { active = false; clearInterval(timer); window.removeEventListener(CORRECTIONS_CHANGED, load); };
  }, [sessionToken]);
  return state;
}
