import React,{useEffect,useState} from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { AlertTriangle } from 'lucide-react';
import { usePolling } from '@/lib/usePolling';
import { claimPollLeadership, broadcastPollResult, onPollResult } from '@/lib/pollLeader';
import { isFleetCoolingDown } from '@/components/fleet/fleetInvoke';

// The count call used to fire every 30s per open tab. Cache one answer for
// 5 minutes and share an in-flight request so mounted tabs cannot stack calls.
const CONFLICT_COUNT_CACHE_MS = 5 * 60 * 1000;
let conflictCountCache = { token: '', at: 0, value: null };
let conflictCountInFlight = null;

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
  const [ambientGate,setAmbientGate]=useState(false);
  // Gate the poll start — its 60s ticks cluster the mount wave's tail; first
  // call lands ~75s once the gate opens.
  useEffect(()=>{ const t=setTimeout(()=>setAmbientGate(true),15000); return ()=>clearTimeout(t); },[]);
  useEffect(()=>{ if(currentUser?.role!=='admin')setCount(0); },[currentUser?.role]);
  // Cross-tab leader election — the count is a global admin stat, so sibling
  // tabs consume the leader's broadcast instead of polling per tab.
  usePolling(async()=>{
    if(isFleetCoolingDown())return;
    if(!claimPollLeadership('sync-conflicts',60000))return;
    try{const v=await loadConflictCount(sessionToken);setCount(v.count);setRecords(v.records);setError('');broadcastPollResult('sync-conflicts',v);}catch{setError('Conflict alerts unavailable');}
  },60000,{enabled:currentUser?.role==='admin'&&ambientGate});
  useEffect(()=>onPollResult('sync-conflicts',(v)=>{if(v&&typeof v.count==='number'){setCount(v.count);setRecords(v.records||0);setError('');}}),[]);
  if(currentUser?.role!=='admin'||!count&&!error)return null;
  return <Link to="/AdminSettings?tab=sync_conflicts" role="status" className="fixed bottom-20 right-3 z-40 flex min-h-11 max-w-xs items-center gap-2 rounded-xl border bg-card px-4 py-3 text-sm font-medium shadow-lg"><AlertTriangle className="h-4 w-4 shrink-0"/>{error||`${count} field conflict${count===1?'':'s'} on ${records} record${records===1?'':'s'} — choose which value to keep`}</Link>;
}