import React,{useCallback,useEffect,useState} from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { AlertTriangle, X } from 'lucide-react';
import { usePolling } from '@/lib/usePolling';
import { claimPollLeadership, broadcastPollResult, onPollResult } from '@/lib/pollLeader';
import { isFleetCoolingDown } from '@/components/fleet/fleetInvoke';

// The count call used to fire every 30s per open tab. Cache one answer for
// 5 minutes and share an in-flight request so mounted tabs cannot stack calls.
const CONFLICT_COUNT_CACHE_MS = 5 * 60 * 1000;
let conflictCountCache = { token: '', at: 0, value: null };
let conflictCountInFlight = null;

// Resolving a review must clear the badge immediately — the cached answer
// would otherwise keep a stale count on screen for minutes.
const CONFLICT_CHANGED_EVENT = 'ccs-sync-conflict-changed';
export function invalidateSyncConflictCount() {
  conflictCountCache = { token: '', at: 0, value: null };
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CONFLICT_CHANGED_EVENT));
}

async function loadConflictCount(sessionToken) {
  const now = Date.now();
  if (conflictCountCache.token === sessionToken && conflictCountCache.value && now - conflictCountCache.at < CONFLICT_COUNT_CACHE_MS) return conflictCountCache.value;
  if (conflictCountInFlight && conflictCountInFlight.token === sessionToken) return conflictCountInFlight.promise;
  const promise = (async () => {
    const response = await base44.functions.invoke('smartsheetSyncAction', { action: 'conflict_count', session_token: sessionToken });
    const data = response?.data || response || {};
    return { count: data.count || 0, records: data.record_count || 0 };
  })();
  conflictCountInFlight = { token: sessionToken, promise };
  try {
    const value = await promise;
    conflictCountCache = { token: sessionToken, at: Date.now(), value };
    return value;
  } finally {
    if (conflictCountInFlight?.promise === promise) conflictCountInFlight = null;
  }
}

export default function SyncConflictAlert({currentUser,sessionToken}) {
  const [count,setCount]=useState(0),[records,setRecords]=useState(0),[error,setError]=useState('');
  const [dismissedCount,setDismissedCount]=useState(0);
  const [ambientGate,setAmbientGate]=useState(false);
  // Gate the poll start — its 60s ticks cluster the mount wave's tail; first
  // call lands ~75s once the gate opens.
  useEffect(()=>{ const t=setTimeout(()=>setAmbientGate(true),15000); return ()=>clearTimeout(t); },[]);
  useEffect(()=>{ if(currentUser?.role!=='admin')setCount(0); },[currentUser?.role]);

  const applyCount = useCallback((v) => { setCount(v.count); setRecords(v.records||0); setError(''); }, []);
  // Manual re-check: a resolved review or a returning tab asks for the truth
  // now instead of waiting out the cache window.
  const refreshNow = useCallback(async (forceFresh = false) => {
    if (currentUser?.role !== 'admin') return;
    if (forceFresh) conflictCountCache = { token: '', at: 0, value: null };
    try { applyCount(await loadConflictCount(sessionToken)); }
    catch { setError('Conflict alerts unavailable'); }
  }, [currentUser?.role, sessionToken, applyCount]);

  useEffect(() => {
    if (currentUser?.role !== 'admin') return undefined;
    const onChanged = () => { void refreshNow(true); };
    const onFocus = () => { void refreshNow(false); };
    window.addEventListener(CONFLICT_CHANGED_EVENT, onChanged);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener(CONFLICT_CHANGED_EVENT, onChanged);
      window.removeEventListener('focus', onFocus);
    };
  }, [currentUser?.role, refreshNow]);

  // Cross-tab leader election — the count is a global admin stat, so sibling
  // tabs consume the leader's broadcast instead of polling per tab.
  usePolling(async()=>{
    if(isFleetCoolingDown())return;
    if(!claimPollLeadership('sync-conflicts',60000))return;
    try{const v=await loadConflictCount(sessionToken);applyCount(v);broadcastPollResult('sync-conflicts',v);}catch{setError('Conflict alerts unavailable');}
  },60000,{enabled:currentUser?.role==='admin'&&ambientGate});
  useEffect(()=>onPollResult('sync-conflicts',(v)=>{if(v&&typeof v.count==='number'){setCount(v.count);setRecords(v.records||0);setError('');}}),[]);
  if(currentUser?.role!=='admin')return null;
  if(count<=dismissedCount&&!error)return null;
  return (
    <div className="fixed bottom-20 right-3 z-40 flex max-w-xs items-start gap-1">
      <Link to="/AdminSettings?tab=sync_conflicts" role="status" className="flex min-h-11 items-center gap-2 rounded-xl border bg-card px-4 py-3 text-sm font-medium shadow-lg">
        <AlertTriangle className="h-4 w-4 shrink-0"/>
        <span>{error||`${count} field conflict${count===1?'':'s'} on ${records} record${records===1?'':'s'} — choose which value to keep`}</span>
      </Link>
      <button
        type="button"
        onClick={()=>setDismissedCount(count||1)}
        aria-label="Dismiss conflict alert"
        title="Dismiss"
        className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border bg-card text-muted-foreground shadow-lg hover:text-foreground"
      >
        <X className="h-4 w-4"/>
      </button>
    </div>
  );
}