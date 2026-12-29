import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  XCircle,
  Zap,
} from "lucide-react";
import { base44 } from "@/api/base44Client";
import { staffEntities } from "@/components/staff/staffEntities";
import { getSessionToken, getSessionUser } from "@/components/auth/EmailGate";
import { useWorkspacePreferences } from "@/components/layout/WorkspacePreferencesProvider";
import { formatInUserTz } from "@/components/estimator/userDateDisplay";
import { ESTIMATOR_AI_ACTIONS } from "../../base44/shared/estimatorAiGatewayWire.ts";

// X2-04 — admin AI usage + kill-switch surface. EstimatorAiRun rows are
// backend-only records written by estimatorDesignAction; this page reads them
// through staffEntities/staffDataRead's ADMIN_READABLE tier and never invokes
// an LLM. The settings row is read/written through estimatorAiSettingsAction,
// whose service-role singleton helper can bootstrap the row on the first flip.
const WINDOW_LIMIT = 200;
const PAGE_SIZE = 50;
const RUN_FIELDS = [
  "id",
  "run_id",
  "created_at",
  "created_date",
  "user_email",
  "action",
  "module_key",
  "model",
  "status",
  "latency_ms",
  "input_chars",
  "output_chars",
  "credits_estimated",
  "error_message",
  "output_summary",
  "estimate_id",
  "project_id",
];

const STATUS_OPTIONS = ["success", "error", "blocked_killswitch", "blocked_validation"];

const normalizeAiSettings = (raw) => {
  const actions = {};
  for (const def of ESTIMATOR_AI_ACTIONS) {
    if (raw?.actions?.[def.action] === false) actions[def.action] = false;
  }
  return { enabled: raw?.enabled !== false, actions };
};

const actionEnabled = (settings, action) => settings?.actions?.[action] !== false;

const withActionEnabled = (settings, action, enabled) => {
  const actions = { ...(settings?.actions || {}) };
  if (enabled) delete actions[action];
  else actions[action] = false;
  return { enabled: settings?.enabled !== false, actions };
};

const errorText = (err, fallback) =>
  err?.response?.data?.error || err?.data?.error || err?.message || fallback;

const fmtInt = (value) => {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString() : "—";
};

const fmtLatency = (value) => {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return n >= 1000 ? `${(n / 1000).toFixed(1)}s` : `${Math.round(n)}ms`;
};

const fmtChars = (value) => fmtInt(value);

function StatusChip({ status, errorMessage }) {
  const value = String(status || "unknown");
  const meta = value === "success"
    ? { cls: "border-emerald-200 bg-emerald-50 text-emerald-700", Icon: CheckCircle2, label: "success" }
    : value === "error"
      ? { cls: "border-red-200 bg-red-50 text-red-700", Icon: XCircle, label: "error" }
      : value === "blocked_killswitch"
        ? { cls: "border-slate-300 bg-slate-100 text-slate-700", Icon: Ban, label: "blocked · kill switch" }
        : value === "blocked_validation"
          ? { cls: "border-amber-200 bg-amber-50 text-amber-800", Icon: AlertTriangle, label: "blocked · validation" }
          : { cls: "border-gray-200 bg-gray-50 text-gray-600", Icon: AlertTriangle, label: value };
  const { cls, Icon, label } = meta;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${cls}`} title={errorMessage || label}>
      <Icon className="w-3 h-3" aria-hidden="true" />
      {label}
    </span>
  );
}

function SummaryCard({ label, value, tone = "text-gray-900", title }) {
  return (
    <div className="rounded border border-gray-200 bg-white px-3 py-2" title={title}>
      <div className="text-[9px] font-bold uppercase tracking-wide text-gray-400">{label}</div>
      <div className={`mt-0.5 text-lg font-bold ${tone}`}>{value}</div>
    </div>
  );
}

export default function SettingsAiUsage() {
  const sessionUser = getSessionUser();
  const isAdmin = sessionUser?.role === "admin";
  const { prefs } = useWorkspacePreferences();

  const [runs, setRuns] = useState(null);
  const [runsError, setRunsError] = useState("");
  const [loadingRuns, setLoadingRuns] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [actionFilter, setActionFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [userInput, setUserInput] = useState("");
  const [userFilter, setUserFilter] = useState("");
  const [page, setPage] = useState(0);

  const [settingsRecord, setSettingsRecord] = useState(null);
  const [aiSettings, setAiSettings] = useState({ enabled: true, actions: {} });
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [settingsError, setSettingsError] = useState("");
  const [settingsMessage, setSettingsMessage] = useState("");
  const [savingKey, setSavingKey] = useState("");

  // Free-text user filtering is debounced so each keystroke does not consume a
  // service-role entity read. The gateway stores the session email verbatim;
  // staff emails are lowercase in practice, so exact matching stays cheap.
  useEffect(() => {
    const t = window.setTimeout(() => setUserFilter(userInput.trim().toLowerCase()), 350);
    return () => window.clearTimeout(t);
  }, [userInput]);

  useEffect(() => {
    setPage(0);
  }, [actionFilter, statusFilter, userFilter]);

  useEffect(() => {
    if (!isAdmin) {
      setSettingsLoading(false);
      return undefined;
    }
    let live = true;
    const load = async () => {
      setSettingsLoading(true);
      setSettingsError("");
      try {
        const response = await base44.functions.invoke("estimatorAiSettingsAction", {
          session_token: getSessionToken(),
          action: "get",
        });
        const data = response?.data || response;
        if (data?.error) throw new Error(data.error);
        if (!data?.success) throw new Error("Estimator AI settings could not be loaded.");
        if (!live) return;
        setSettingsRecord(data.record || null);
        setAiSettings(normalizeAiSettings(data.settings || data.record?.setting_value));
      } catch (err) {
        if (live) setSettingsError(errorText(err, "Estimator AI settings could not be loaded."));
      } finally {
        if (live) setSettingsLoading(false);
      }
    };
    load();
    return () => { live = false; };
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) {
      setRuns([]);
      return undefined;
    }
    let live = true;
    const load = async () => {
      setLoadingRuns(true);
      setRunsError("");
      try {
        const query = {};
        if (actionFilter) query.action = actionFilter;
        if (statusFilter) query.status = statusFilter;
        if (userFilter) query.user_email = userFilter;
        const rows = await staffEntities.EstimatorAiRun.filter(
          query,
          "-created_at",
          WINDOW_LIMIT,
          0,
          RUN_FIELDS,
        );
        if (live) setRuns(Array.isArray(rows) ? rows : []);
      } catch (err) {
        if (live) {
          setRuns([]);
          setRunsError(errorText(err, "Estimator AI usage rows could not be loaded."));
        }
      } finally {
        if (live) setLoadingRuns(false);
      }
    };
    load();
    return () => { live = false; };
  }, [isAdmin, actionFilter, statusFilter, userFilter, reloadKey]);

  const rows = useMemo(() => (Array.isArray(runs) ? runs : []), [runs]);
  const summary = useMemo(() => {
    const out = { total: rows.length, success: 0, error: 0, blocked: 0 };
    for (const row of rows) {
      if (row?.status === "success") out.success += 1;
      else if (row?.status === "error") out.error += 1;
      else if (String(row?.status || "").startsWith("blocked")) out.blocked += 1;
    }
    return out;
  }, [rows]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const visibleRows = rows.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  const saveSettings = async (nextSettings, key) => {
    if (!isAdmin || savingKey) return;
    const previousSettings = aiSettings;
    setSavingKey(key);
    setSettingsError("");
    setSettingsMessage("");
    setAiSettings(nextSettings);
    try {
      const response = await base44.functions.invoke("estimatorAiSettingsAction", {
        session_token: getSessionToken(),
        action: "save",
        value: nextSettings,
        expected_id: settingsRecord?.id || "",
        expected_updated_date: settingsRecord?.updated_date || "",
      });
      const data = response?.data || response;
      if (data?.error) throw new Error(data.error);
      if (!data?.success) throw new Error("Estimator AI settings could not be verified after saving.");
      setSettingsRecord(data.record || null);
      setAiSettings(normalizeAiSettings(data.settings || data.record?.setting_value));
      setSettingsMessage(
        data.status === "created" || data.status === "recovered_after_create_error"
          ? "Estimator AI settings row created and saved."
          : "Estimator AI settings saved.",
      );
    } catch (err) {
      setAiSettings(previousSettings);
      setSettingsError(errorText(err, "Estimator AI settings could not be saved."));
    } finally {
      setSavingKey("");
    }
  };

  const saveMaster = (enabled) => {
    saveSettings({ enabled, actions: { ...(aiSettings.actions || {}) } }, "master");
  };

  const saveAction = (action, enabled) => {
    saveSettings(withActionEnabled(aiSettings, action, enabled), `action:${action}`);
  };

  const clearFilters = () => {
    setActionFilter("");
    setStatusFilter("");
    setUserInput("");
    setUserFilter("");
  };

  return (
    <div className="clay-scope min-h-full bg-gradient-to-br from-rose-50 to-orange-50">
      <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-3">
        <div className="bg-white px-4 py-3 flex items-center gap-2">
          <Link to="/EstimatorSettings" className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-500 hover:text-red-600">
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" /> Settings
          </Link>
          <Zap className="w-4 h-4 text-red-500 ml-2" aria-hidden="true" />
          <h1 className="text-xs font-bold tracking-wide text-gray-600">AI USAGE</h1>
          <span className="ml-auto text-[10px] text-gray-400">Estimator AI gateway audit</span>
        </div>

        {!isAdmin ? (
          <div className="bg-white px-4 py-8 text-center">
            <ShieldCheck className="w-8 h-8 mx-auto text-gray-300" aria-hidden="true" />
            <div className="mt-2 text-sm font-semibold text-gray-700">Admin access required</div>
            <p className="mt-1 text-[11px] text-gray-500">
              Estimator AI usage metadata and kill switches are admin-only. Non-admin users do not see the toggles.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <SummaryCard label="Total calls" value={fmtInt(summary.total)} title="Rows in the current filtered window (newest up to 200)." />
              <SummaryCard label="Success" value={fmtInt(summary.success)} tone="text-emerald-700" />
              <SummaryCard label="Blocked" value={fmtInt(summary.blocked)} tone="text-slate-700" title="blocked_killswitch + blocked_validation" />
              <SummaryCard label="Errors" value={fmtInt(summary.error)} tone="text-red-700" />
              <SummaryCard label="Credits est." value="—" title="credits_estimated is always null until calibrated." />
            </div>

            <div className="bg-white px-4 py-4 border-t-4 border-red-300">
              <div className="flex flex-wrap items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-red-500" aria-hidden="true" />
                <div className="text-xs font-bold tracking-wide text-gray-600">ESTIMATOR AI KILL SWITCH</div>
                {settingsLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-gray-400" aria-hidden="true" />}
                {!settingsRecord && !settingsLoading && (
                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[9px] font-semibold text-amber-800">
                    default: enabled
                  </span>
                )}
                <span className="ml-auto text-[10px] text-gray-400">Flips engage within ~30 seconds per isolate.</span>
              </div>
              <p className="mt-1 text-[11px] text-gray-500">
                Checked means allowed. Unchecking the master switch stops every credit-spending AI call in the app, including the estimator actions and the photo, document and voice tools; per-action switches block only that estimator action. A missing settings row means enabled by default and is created on the first toggle.
              </p>

              {settingsError && <div role="alert" className="mt-2 border border-red-200 bg-red-50 px-3 py-2 text-[10px] text-red-700">{settingsError}</div>}
              {settingsMessage && <div role="status" className="mt-2 border border-emerald-200 bg-emerald-50 px-3 py-2 text-[10px] text-emerald-800">{settingsMessage}</div>}

              <div className="mt-3 rounded border border-gray-200">
                <label className="flex items-center justify-between gap-3 px-3 py-2 border-b border-gray-100 bg-gray-50/60">
                  <span>
                    <span className="block text-[11px] font-bold text-gray-800">Master switch</span>
                    <span className="block text-[10px] text-gray-500">
                      {aiSettings.enabled === false ? "AI is disabled across the app, so no credits are spent." : "AI is enabled app-wide unless an estimator action below is disabled."}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    {savingKey === "master" && <Loader2 className="w-3.5 h-3.5 animate-spin text-gray-400" aria-hidden="true" />}
                    <input
                      type="checkbox"
                      checked={aiSettings.enabled !== false}
                      disabled={settingsLoading || Boolean(savingKey)}
                      onChange={(event) => saveMaster(event.target.checked)}
                      className="w-4 h-4 accent-red-600"
                      aria-label="Master estimator AI switch"
                    />
                  </span>
                </label>

                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-px md:bg-gray-100">
                  {ESTIMATOR_AI_ACTIONS.map((def) => {
                    const enabled = actionEnabled(aiSettings, def.action);
                    const key = `action:${def.action}`;
                    return (
                      <label key={def.action} className="flex items-start justify-between gap-3 px-3 py-2 bg-white">
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-semibold text-gray-800">{def.action}</span>
                            <span className={`rounded-full px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide ${def.moduleScoped ? "bg-sky-100 text-sky-700" : "bg-gray-100 text-gray-500"}`}>
                              {def.moduleScoped ? "module" : "global"}
                            </span>
                            {def.allowFileUrls && <span className="rounded-full bg-violet-100 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide text-violet-700">files</span>}
                          </span>
                          <span className="mt-0.5 block text-[10px] leading-snug text-gray-500">{def.description}</span>
                        </span>
                        <span className="flex items-center gap-2 pt-0.5 shrink-0">
                          {savingKey === key && <Loader2 className="w-3.5 h-3.5 animate-spin text-gray-400" aria-hidden="true" />}
                          <input
                            type="checkbox"
                            checked={enabled}
                            disabled={settingsLoading || Boolean(savingKey)}
                            onChange={(event) => saveAction(def.action, event.target.checked)}
                            className="w-4 h-4 accent-red-600"
                            aria-label={`Allow ${def.action}`}
                          />
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2 text-[9px] text-gray-400">
                <span>{ESTIMATOR_AI_ACTIONS.length} registered actions</span>
                {settingsRecord?.updated_date && <span>last saved {formatInUserTz(settingsRecord.updated_date, prefs, "", "datetime")}</span>}
                {settingsRecord?.id && <span title={settingsRecord.id}>row {String(settingsRecord.id).slice(0, 8)}…</span>}
              </div>
            </div>

            <div className="bg-white px-4 py-4 border-t-4 border-sky-300">
              <div className="flex flex-wrap items-center gap-2">
                <Zap className="w-4 h-4 text-red-500" aria-hidden="true" />
                <div className="text-xs font-bold tracking-wide text-gray-600">RECENT AI RUNS</div>
                <span className="text-[10px] text-gray-400">newest first · up to {WINDOW_LIMIT} matching rows</span>
                <button
                  type="button"
                  onClick={() => setReloadKey((v) => v + 1)}
                  disabled={loadingRuns}
                  className="ml-auto inline-flex items-center gap-1 rounded border border-gray-200 px-2 py-1 text-[10px] font-semibold text-gray-600 hover:border-sky-300 disabled:opacity-40"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingRuns ? "animate-spin" : ""}`} aria-hidden="true" />
                  Refresh
                </button>
              </div>

              <div className="mt-3 flex flex-wrap items-end gap-2">
                <label className="text-[9px] font-bold uppercase tracking-wide text-gray-500">
                  Action
                  <select
                    value={actionFilter}
                    onChange={(event) => setActionFilter(event.target.value)}
                    className="mt-1 block h-[30px] w-44 rounded border border-gray-300 px-2 text-[11px] font-normal text-gray-800"
                  >
                    <option value="">All actions</option>
                    {ESTIMATOR_AI_ACTIONS.map((def) => <option key={def.action} value={def.action}>{def.action}</option>)}
                  </select>
                </label>
                <label className="text-[9px] font-bold uppercase tracking-wide text-gray-500">
                  Status
                  <select
                    value={statusFilter}
                    onChange={(event) => setStatusFilter(event.target.value)}
                    className="mt-1 block h-[30px] w-44 rounded border border-gray-300 px-2 text-[11px] font-normal text-gray-800"
                  >
                    <option value="">All statuses</option>
                    {STATUS_OPTIONS.map((status) => <option key={status} value={status}>{status}</option>)}
                  </select>
                </label>
                <label className="text-[9px] font-bold uppercase tracking-wide text-gray-500">
                  User email
                  <input
                    value={userInput}
                    onChange={(event) => setUserInput(event.target.value)}
                    placeholder="exact email"
                    className="mt-1 block h-[30px] w-52 rounded border border-gray-300 px-2 text-[11px] font-normal text-gray-800"
                  />
                </label>
                {(actionFilter || statusFilter || userInput) && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="h-[30px] rounded border border-gray-200 px-2 text-[10px] font-semibold text-gray-500 hover:border-red-300"
                  >
                    Clear
                  </button>
                )}
              </div>

              {runsError && <div role="alert" className="mt-2 border border-red-200 bg-red-50 px-3 py-2 text-[10px] text-red-700">{runsError}</div>}

              <div className="mt-3 overflow-x-auto rounded border border-gray-200">
                <table className="min-w-full divide-y divide-gray-100 text-[10px]">
                  <thead className="bg-gray-50 text-left text-[9px] uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="px-2 py-2 font-bold">Created</th>
                      <th className="px-2 py-2 font-bold">User</th>
                      <th className="px-2 py-2 font-bold">Action</th>
                      <th className="px-2 py-2 font-bold">Module</th>
                      <th className="px-2 py-2 font-bold">Model</th>
                      <th className="px-2 py-2 font-bold">Status</th>
                      <th className="px-2 py-2 font-bold text-right">Latency</th>
                      <th className="px-2 py-2 font-bold text-right">Input chars</th>
                      <th className="px-2 py-2 font-bold text-right">Output chars</th>
                      <th className="px-2 py-2 font-bold text-right">credits_estimated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50 bg-white">
                    {loadingRuns && runs === null ? (
                      <tr><td colSpan="10" className="px-3 py-8 text-center text-gray-400"><Loader2 className="inline w-3.5 h-3.5 animate-spin mr-1" /> Loading AI usage…</td></tr>
                    ) : visibleRows.length === 0 ? (
                      <tr><td colSpan="10" className="px-3 py-8 text-center text-gray-400">No EstimatorAiRun rows match this window.</td></tr>
                    ) : visibleRows.map((row) => (
                      <tr key={row.id || row.run_id} className="align-top hover:bg-sky-50/40">
                        <td className="px-2 py-2 whitespace-nowrap text-gray-600" title={row.created_at || row.created_date || ""}>
                          {formatInUserTz(row.created_at || row.created_date, prefs, "", "datetime") || "—"}
                        </td>
                        <td className="px-2 py-2 whitespace-nowrap text-gray-700">{row.user_email || "—"}</td>
                        <td className="px-2 py-2 whitespace-nowrap font-semibold text-gray-800" title={row.run_id || ""}>{row.action || "—"}</td>
                        <td className="px-2 py-2 whitespace-nowrap text-gray-600">{row.module_key || "—"}</td>
                        <td className="px-2 py-2 whitespace-nowrap text-gray-600">{row.model || "—"}</td>
                        <td className="px-2 py-2 whitespace-nowrap">
                          <StatusChip status={row.status} errorMessage={row.error_message} />
                          {row.error_message && <div className="mt-0.5 max-w-[220px] truncate text-[9px] text-red-500" title={row.error_message}>{row.error_message}</div>}
                        </td>
                        <td className="px-2 py-2 text-right whitespace-nowrap text-gray-600">{fmtLatency(row.latency_ms)}</td>
                        <td className="px-2 py-2 text-right whitespace-nowrap text-gray-600">{fmtChars(row.input_chars)}</td>
                        <td className="px-2 py-2 text-right whitespace-nowrap text-gray-600" title={row.output_summary || ""}>{fmtChars(row.output_chars)}</td>
                        <td className="px-2 py-2 text-right whitespace-nowrap text-gray-400">{row.credits_estimated == null ? "—" : fmtInt(row.credits_estimated)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-gray-500">
                <span>
                  Showing {visibleRows.length} of {rows.length} matching rows
                  {rows.length >= WINDOW_LIMIT ? " (window cap reached)" : ""}
                </span>
                <span className="text-gray-400">Staff read caching can make brand-new runs appear after a short delay.</span>
                <span className="ml-auto inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setPage((v) => Math.max(0, v - 1))}
                    disabled={safePage <= 0}
                    className="rounded border border-gray-200 px-2 py-1 font-semibold disabled:opacity-35"
                  >
                    Prev
                  </button>
                  <span>page {safePage + 1} / {pageCount}</span>
                  <button
                    type="button"
                    onClick={() => setPage((v) => Math.min(pageCount - 1, v + 1))}
                    disabled={safePage >= pageCount - 1}
                    className="rounded border border-gray-200 px-2 py-1 font-semibold disabled:opacity-35"
                  >
                    Next
                  </button>
                </span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}