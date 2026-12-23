import { useEffect, useMemo, useState } from "react";
import { Search, FileText, DollarSign, ListChecks, Scale, Loader2, Phone, Mail, Globe, MapPin, ChevronDown, ChevronRight, Calculator, Signpost, RefreshCw } from "lucide-react";
import { loadResearchData, evaluateSign, estimateFee, LAYER_LABELS, LAYER_COLORS, ROLE_LABELS, collectRules } from "@/lib/permitResearch";

// PermitResearch — in-app view of the research fleet's layered intelligence.
// Reads only bundled static data (zero integration credits). The data is as
// fresh as the last fleet export + deploy; the header says exactly when.

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const PAGE_SIZE = 25;

const fmtDate = (ts) => {
  if (!ts) return '—';
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

function Badge({ className = '', children }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${className}`}>{children}</span>;
}

function Bar({ value, color, label }) {
  if (value == null) return null;
  return (
    <div className="flex items-center gap-1.5" title={label}>
      <div className="w-14 h-1.5 bg-slate-200 rounded-full overflow-hidden">
        <div className={`h-full ${color}`} style={{ width: `${Math.min(100, value)}%` }} />
      </div>
      <span className="text-[10px] text-slate-500 tabular-nums">{Math.round(value)}%</span>
    </div>
  );
}

export default function PermitResearch() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState('');
  const [layer, setLayer] = useState('');
  const [need, setNeed] = useState('');
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState({});

  useEffect(() => {
    loadResearchData().then((d) => (d ? setData(d) : setFailed(true))).catch(() => setFailed(true));
  }, []);

  const rows = useMemo(() => {
    if (!data) return [];
    let out = data.rows;
    const t = q.trim().toLowerCase();
    if (t) out = out.filter((r) => [r.jur, r.co, r.off, r.st].join(' ').toLowerCase().includes(t));
    if (layer) out = out.filter((r) => r.layer === layer);
    if (need === 'documents') out = out.filter((r) => r.rd?.docs?.length);
    else if (need === 'fees') out = out.filter((r) => r.rd?.fees?.length);
    else if (need === 'calculable') out = out.filter((r) => r.rd?.fees?.some((f) => f.unit && f.unit !== 'manual' && f.rate != null));
    else if (need === 'checklist') out = out.filter((r) => r.rd?.chk?.length);
    else if (need === 'rules') out = out.filter((r) => r.rd?.rules?.length);
    else if (need === 'active') out = out.filter((r) => r.ap);
    else if (need === 'no-contact') out = out.filter((r) => !r.phone && !r.email && !r.web);
    return out;
  }, [data, q, layer, need]);

  useEffect(() => { setPage(0); }, [q, layer, need]);

  if (failed) {
    return (
      <div className="p-8 max-w-2xl mx-auto text-center space-y-3">
        <Signpost className="w-10 h-10 mx-auto text-slate-300" />
        <h1 className="text-xl font-semibold text-slate-800">Research data not yet available</h1>
        <p className="text-sm text-slate-500">
          The permitting research fleet hasn't published data into the app yet. Once the first export ships with a deploy,
          coverage, documents, fees, checklists, and sign regulations will appear here — no manual steps.
        </p>
      </div>
    );
  }
  if (!data) {
    return <div className="p-12 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-slate-400" /><p className="text-sm text-slate-500 mt-2">Loading research data…</p></div>;
  }

  const paged = rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const pages = Math.ceil(rows.length / PAGE_SIZE);
  const layers = [...new Set(data.rows.map((r) => r.layer))];

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Permit research</h1>
          <p className="text-sm text-slate-500">
            {data.jurisdictions?.toLocaleString()} jurisdictions · {data.rows.length.toLocaleString()} office records
          </p>
        </div>
        <div className="text-right">
          <Badge className="bg-slate-100 text-slate-700"><RefreshCw className="w-3 h-3 mr-1" />Data as of {fmtDate(data.generated)}</Badge>
          <p className="text-[11px] text-slate-400 mt-1">
            {data.index?.withRules ?? 0} with regulations · {data.index?.withDocuments ?? 0} with documents · {data.index?.withFees ?? 0} with fees
          </p>
        </div>
      </div>

      <SignEvaluator rows={data.rows} />
      <FeeCalculator rows={data.rows} />

      <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm flex flex-wrap gap-2 items-center">
        <div className="relative flex-1 min-w-52">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search jurisdiction, county, or office…"
            className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
        </div>
        <select value={layer} onChange={(e) => setLayer(e.target.value)} className="border border-slate-200 rounded-lg px-2 py-2 text-sm">
          <option value="">All layers</option>
          {layers.map((l) => <option key={l} value={l}>{LAYER_LABELS[l] || l}</option>)}
        </select>
        <select value={need} onChange={(e) => setNeed(e.target.value)} className="border border-slate-200 rounded-lg px-2 py-2 text-sm">
          <option value="">Everything</option>
          <option value="active">Active projects</option>
          <option value="documents">Has documents</option>
          <option value="fees">Has fee evidence</option>
          <option value="calculable">Calculable fees</option>
          <option value="checklist">Has checklist</option>
          <option value="rules">Has regulations</option>
          <option value="no-contact">No contact info</option>
        </select>
        <span className="text-xs text-slate-500 ml-auto">{rows.length.toLocaleString()} records</span>
      </div>

      <div className="space-y-2">
        {paged.map((r) => (
          <RowCard key={r.cid} row={r} open={!!open[r.cid]} onToggle={() => setOpen((o) => ({ ...o, [r.cid]: !o[r.cid] }))} />
        ))}
        {!paged.length && <p className="text-center text-sm text-slate-400 py-8">No records match.</p>}
      </div>

      {pages > 1 && (
        <div className="flex justify-center gap-2 items-center text-sm">
          <button disabled={!page} onClick={() => setPage(page - 1)} className="px-3 py-1.5 border rounded-lg disabled:opacity-40">Previous</button>
          <span className="text-slate-500">Page {page + 1} of {pages}</span>
          <button disabled={page >= pages - 1} onClick={() => setPage(page + 1)} className="px-3 py-1.5 border rounded-lg disabled:opacity-40">Next</button>
        </div>
      )}
    </div>
  );
}

function RowCard({ row: r, open, onToggle }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm">
      <button type="button" onClick={onToggle} className="w-full text-left p-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        {open ? <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" /> : <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}
        <div className="min-w-40">
          <div className="font-medium text-slate-900 text-sm">{r.jur}, {r.st}</div>
          <div className="text-xs text-slate-500 truncate">{[r.co, r.off].filter(Boolean).join(' · ') || 'Office not identified'}</div>
        </div>
        <Badge className={LAYER_COLORS[r.layer] || 'bg-slate-100 text-slate-600'}>{LAYER_LABELS[r.layer] || r.layer}</Badge>
        <span className="text-xs text-slate-500">{ROLE_LABELS[r.role] || r.role}</span>
        <div className="flex gap-3 ml-auto items-center">
          <Bar value={r.comp} color="bg-blue-500" label={`Information completeness ${r.comp}%`} />
          <Bar value={r.conf} color="bg-emerald-500" label={`Authority confidence ${r.conf}/100`} />
          {r.ap ? <Badge className="bg-orange-100 text-orange-800">Active project</Badge> : null}
          {r.rd?.docs?.length ? <FileText className="w-4 h-4 text-slate-400" /> : null}
          {r.rd?.fees?.length ? <DollarSign className="w-4 h-4 text-slate-400" /> : null}
          {r.rd?.rules?.length ? <Scale className="w-4 h-4 text-slate-400" /> : null}
          {r.rd?.chk?.length ? <ListChecks className="w-4 h-4 text-slate-400" /> : null}
        </div>
      </button>
      {open && <RowDetail row={r} />}
    </div>
  );
}

function RowDetail({ row: r }) {
  return (
    <div className="border-t border-slate-100 p-4 grid gap-4 md:grid-cols-2 text-sm">
      <div className="space-y-2">
        <h4 className="font-semibold text-slate-800 text-xs uppercase tracking-wide">Contact & next step</h4>
        <div className="space-y-1 text-slate-600">
          {r.phone && <div className="flex items-center gap-2"><Phone className="w-3.5 h-3.5 text-slate-400" /><a className="hover:underline" href={`tel:${r.phone}`}>{r.phone}</a></div>}
          {r.email && <div className="flex items-center gap-2"><Mail className="w-3.5 h-3.5 text-slate-400" /><a className="hover:underline" href={`mailto:${r.email}`}>{r.email}</a></div>}
          {r.web && <div className="flex items-center gap-2"><Globe className="w-3.5 h-3.5 text-slate-400" /><a className="text-blue-600 hover:underline truncate" target="_blank" rel="noreferrer" href={r.web}>{r.web}</a></div>}
          {r.addr && <div className="flex items-center gap-2"><MapPin className="w-3.5 h-3.5 text-slate-400" />{r.addr}</div>}
          {!r.phone && !r.email && !r.web && <p className="text-slate-400 italic">No direct contact information yet.</p>}
        </div>
        {r.step && <p className="text-slate-600"><span className="font-medium text-slate-700">Next step:</span> {r.step}</p>}
        {r.missing?.length > 0 && (
          <p className="text-xs text-slate-500">Still missing: {r.missing.join(', ')}</p>
        )}
        {r.rq && <blockquote className="text-xs text-slate-500 border-l-2 border-slate-200 pl-2">{r.rq}{r.rurl && <> — <a className="text-blue-600 hover:underline" target="_blank" rel="noreferrer" href={r.rurl}>source</a></>}</blockquote>}
        {r.ccs && (
          <div className="bg-emerald-50 border border-emerald-100 rounded-lg p-2 text-xs text-emerald-900">
            <span className="font-semibold">CCS experience:</span> {r.ccs.n} successful permit{r.ccs.n > 1 ? 's' : ''}
            {r.ccs.paid != null && <> · paid {money.format(r.ccs.paid)}</>}
            {r.ccs.days != null && <> · {r.ccs.days} days</>}
            {r.ccs.method && <> · {r.ccs.method}</>}
          </div>
        )}
      </div>
      <div className="space-y-3">
        {r.rd?.docs?.length > 0 && (
          <div>
            <h4 className="font-semibold text-slate-800 text-xs uppercase tracking-wide mb-1">Documents & portals</h4>
            <ul className="space-y-1">
              {r.rd.docs.map((d, i) => (
                <li key={i} className="flex items-center gap-2 text-xs">
                  <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <a className="text-blue-600 hover:underline truncate" target="_blank" rel="noreferrer" href={d.url}>{d.title}</a>
                  <span className="text-slate-400 shrink-0">{d.kind}{d.revision ? ` · rev. ${String(d.revision).slice(0, 16)}` : ''}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {r.rd?.fees?.length > 0 && (
          <div>
            <h4 className="font-semibold text-slate-800 text-xs uppercase tracking-wide mb-1">Fee evidence</h4>
            <ul className="space-y-1 text-xs text-slate-600">
              {r.rd.fees.slice(0, 8).map((f, i) => (
                <li key={i} className="flex gap-1.5">
                  <span className={`shrink-0 font-medium ${f.unit === 'manual' ? 'text-amber-600' : 'text-emerald-700'}`}>
                    {f.unit === 'manual' ? 'review' : f.unit === 'flat' ? money.format(f.rate) : `${money.format(f.rate)}/${{ area: 'sq ft', sign: 'sign', percent: '%', thousand: '$1k' }[f.unit] || f.unit}`}
                  </span>
                  <span className="truncate" title={f.quote}>{f.quote}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {r.rd?.chk?.length > 0 && (
          <div>
            <h4 className="font-semibold text-slate-800 text-xs uppercase tracking-wide mb-1">Submission checklist</h4>
            <ul className="space-y-0.5 text-xs text-slate-600">
              {r.rd.chk.slice(0, 10).map((c, i) => (
                <li key={i} className="flex gap-1.5">
                  <span className={`shrink-0 ${{ required: 'text-red-600', conditional: 'text-amber-600' }[c.classification] || 'text-slate-400'}`}>•</span>
                  <span>{c.item} {c.classification && c.classification !== 'required' && <em className="text-slate-400">({c.classification})</em>}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {r.rd?.rules?.length > 0 && (
          <div>
            <h4 className="font-semibold text-slate-800 text-xs uppercase tracking-wide mb-1">Sign regulations</h4>
            <ul className="space-y-1 text-xs text-slate-600">
              {r.rd.rules.slice(0, 10).map((x, i) => (
                <li key={i} className="flex gap-1.5 items-start">
                  <Scale className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>
                    <span className="font-medium text-slate-700">{ruleLabel(x)}</span>
                    {x.type !== 'general' && <span className="text-slate-400"> ({x.type})</span>}
                    <span className="block text-slate-400" title={x.quote}>{x.quote}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

function ruleLabel(x) {
  const v = x.value;
  switch (x.rule) {
    case 'max_area': return `Max area ${v} sq ft`;
    case 'max_height': return `Max height ${v} ft`;
    case 'area_per_frontage': return `${v} sq ft per ft of frontage`;
    case 'wall_coverage_pct': return `Max ${v}% of wall area`;
    case 'setback': return `Setback ${v} ft minimum`;
    case 'max_count': return `Max ${v} sign${v > 1 ? 's' : ''}`;
    case 'illumination': return v ? 'Illumination permitted' : 'Illumination prohibited';
    case 'permit_required': return v ? 'Permit required' : 'Permit exempt';
    case 'prohibited': return `${x.detail === 'sign' ? 'Signs' : x.detail} prohibited`;
    default: return x.rule;
  }
}

function SignEvaluator({ rows }) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState('wall');
  const [area, setArea] = useState('');
  const [height, setHeight] = useState('');
  const [illuminated, setIlluminated] = useState(false);
  const [electronic, setElectronic] = useState(false);
  const [setback, setSetback] = useState('');
  const [count, setCount] = useState('');
  const [results, setResults] = useState(null);

  const run = () => {
    const proposal = {
      type, area_sqft: parseFloat(area) || undefined, height_ft: parseFloat(height) || undefined,
      illuminated, electronic, setback_ft: parseFloat(setback) || undefined, count: parseInt(count, 10) || undefined,
    };
    const byJur = new Map();
    for (const r of rows) {
      if (!r.rd?.rules?.length) continue;
      const key = `${r.jur}|${r.st}`;
      if (!byJur.has(key)) byJur.set(key, { jur: r.jur, st: r.st, rows: [] });
      byJur.get(key).rows.push(r);
    }
    const out = [];
    for (const g of byJur.values()) {
      const rules = collectRules(g.rows);
      const res = evaluateSign(rules, proposal);
      if (res.verdicts.length) out.push({ ...g, ...res, n: rules.length });
    }
    const order = { noncompliant: 0, review: 1, unknown: 2 };
    out.sort((a, b) => (order[a.verdict] ?? 3) - (order[b.verdict] ?? 3));
    setResults(out);
  };

  const VERDICT_STYLE = {
    noncompliant: 'bg-red-100 text-red-800', review: 'bg-amber-100 text-amber-800',
    unknown: 'bg-slate-100 text-slate-600', compliant: 'bg-emerald-100 text-emerald-800',
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm">
      <button type="button" onClick={() => setOpen(!open)} className="w-full p-3 flex items-center gap-2 text-left">
        {open ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
        <Signpost className="w-4 h-4 text-blue-500" />
        <span className="font-semibold text-slate-800 text-sm">Evaluate a proposed sign against discovered regulations</span>
      </button>
      {open && (
        <div className="border-t border-slate-100 p-4 space-y-3">
          <div className="flex flex-wrap gap-2 items-end text-sm">
            <label className="text-xs text-slate-500">Type
              <select value={type} onChange={(e) => setType(e.target.value)} className="block border rounded-lg px-2 py-1.5 mt-0.5">
                <option value="wall">Wall</option><option value="monument">Monument</option><option value="freestanding">Freestanding</option>
                <option value="pole">Pole</option><option value="temporary">Temporary/banner</option><option value="general">General</option>
              </select>
            </label>
            <label className="text-xs text-slate-500">Area (sq ft)<input value={area} onChange={(e) => setArea(e.target.value)} type="number" className="block border rounded-lg px-2 py-1.5 mt-0.5 w-24" /></label>
            <label className="text-xs text-slate-500">Height (ft)<input value={height} onChange={(e) => setHeight(e.target.value)} type="number" className="block border rounded-lg px-2 py-1.5 mt-0.5 w-20" /></label>
            <label className="text-xs text-slate-500">Setback (ft)<input value={setback} onChange={(e) => setSetback(e.target.value)} type="number" className="block border rounded-lg px-2 py-1.5 mt-0.5 w-20" /></label>
            <label className="text-xs text-slate-500">Count<input value={count} onChange={(e) => setCount(e.target.value)} type="number" className="block border rounded-lg px-2 py-1.5 mt-0.5 w-16" /></label>
            <label className="flex items-center gap-1.5 text-xs text-slate-600 pb-1.5"><input type="checkbox" checked={illuminated} onChange={(e) => setIlluminated(e.target.checked)} />Illuminated</label>
            <label className="flex items-center gap-1.5 text-xs text-slate-600 pb-1.5"><input type="checkbox" checked={electronic} onChange={(e) => setElectronic(e.target.checked)} />Electronic message</label>
            <button onClick={run} className="px-4 py-1.5 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700">Evaluate</button>
          </div>
          {results && (
            <div className="space-y-1.5 max-h-96 overflow-y-auto">
              {!results.length && <p className="text-sm text-slate-400 py-2">No jurisdiction has enough regulation data yet to evaluate this sign.</p>}
              {results.map((r) => (
                <details key={`${r.jur}|${r.st}`} className="border border-slate-100 rounded-lg">
                  <summary className="p-2 flex items-center gap-2 cursor-pointer text-sm">
                    <span className="font-medium text-slate-800">{r.jur}, {r.st}</span>
                    <Badge className={VERDICT_STYLE[r.verdict]}>{r.verdict.toUpperCase()}</Badge>
                    <span className="text-xs text-slate-400 ml-auto">{r.n} rules</span>
                  </summary>
                  <ul className="px-3 pb-2 space-y-1 text-xs">
                    {r.verdicts.map((v, i) => (
                      <li key={i} className="flex gap-2">
                        <span className={`shrink-0 font-medium ${['prohibited', 'exceeds', 'violates'].includes(v.verdict) ? 'text-red-600' : v.verdict === 'compliant' ? 'text-emerald-700' : 'text-amber-700'}`}>{v.verdict}</span>
                        <span className="text-slate-600">{v.check}{v.limit != null ? ` — ${v.actual} vs limit ${v.limit}` : ''}</span>
                        {v.quote && <span className="text-slate-400 truncate" title={v.quote}>&ldquo;{v.quote}&rdquo;</span>}
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
              <p className="text-[11px] text-slate-400 pt-1">Verdicts reflect only the regulations discovered so far — confirm with the jurisdiction before relying on them. &ldquo;Review&rdquo; means evidence indicates a permit or review is needed; it is not a legal approval.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function FeeCalculator({ rows }) {
  const [open, setOpen] = useState(false);
  const [area, setArea] = useState('');
  const [valuation, setValuation] = useState('');
  const [signs, setSigns] = useState('');

  const calculable = useMemo(() => {
    const out = [];
    for (const r of rows) {
      for (const f of r.rd?.fees || []) {
        if (f.unit && f.unit !== 'manual' && f.rate != null) out.push({ ...f, jur: r.jur, st: r.st, off: r.off });
      }
    }
    return out;
  }, [rows]);

  const inputs = { area: parseFloat(area) || undefined, valuation: parseFloat(valuation) || undefined, signs: parseInt(signs, 10) || undefined };

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm">
      <button type="button" onClick={() => setOpen(!open)} className="w-full p-3 flex items-center gap-2 text-left">
        {open ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
        <Calculator className="w-4 h-4 text-emerald-500" />
        <span className="font-semibold text-slate-800 text-sm">Permit fee calculator</span>
        <span className="text-xs text-slate-400 ml-auto">{calculable.length} calculable rates</span>
      </button>
      {open && (
        <div className="border-t border-slate-100 p-4 space-y-3">
          <div className="flex flex-wrap gap-2 items-end text-sm">
            <label className="text-xs text-slate-500">Sign area (sq ft)<input value={area} onChange={(e) => setArea(e.target.value)} type="number" className="block border rounded-lg px-2 py-1.5 mt-0.5 w-24" /></label>
            <label className="text-xs text-slate-500">Project valuation ($)<input value={valuation} onChange={(e) => setValuation(e.target.value)} type="number" className="block border rounded-lg px-2 py-1.5 mt-0.5 w-28" /></label>
            <label className="text-xs text-slate-500">Number of signs<input value={signs} onChange={(e) => setSigns(e.target.value)} type="number" className="block border rounded-lg px-2 py-1.5 mt-0.5 w-20" /></label>
          </div>
          {!calculable.length ? (
            <p className="text-sm text-slate-400">No unambiguous published rates discovered yet — ambiguous fee schedules are deliberately held for human review rather than guessed.</p>
          ) : (
            <ul className="space-y-1 text-sm max-h-64 overflow-y-auto">
              {calculable.map((f, i) => {
                const est = estimateFee(f, inputs);
                return (
                  <li key={i} className="flex flex-wrap gap-2 items-baseline border-b border-slate-50 py-1">
                    <span className="font-medium text-slate-700">{f.jur}, {f.st}</span>
                    <span className="text-xs text-slate-400">{f.category}</span>
                    <span className="text-xs text-slate-500 truncate max-w-96" title={f.quote}>{f.quote}</span>
                    <span className="ml-auto font-semibold text-emerald-700">{est != null ? money.format(est) : 'enter inputs'}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
