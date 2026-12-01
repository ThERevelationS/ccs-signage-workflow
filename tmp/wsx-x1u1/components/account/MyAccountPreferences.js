import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth/EmailGate";
import { useWorkspacePreferences } from "@/components/layout/WorkspacePreferencesProvider";
import WorkspaceSettingsCenter from "@/components/timeclock/WorkspaceSettingsCenter";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  loadNotificationPrefs,
  saveNotificationPrefs,
  subscribeNotificationPrefs,
  getCachedNotificationPrefs
} from "@/components/workflow/notificationClient";
import {
  SUBSCRIBABLE_EVENTS
} from "../../../base44/shared/alertSubscriptionsModel.ts";
import {
  IANA_TIMEZONE_SUGGESTIONS,
  ACCOUNT_QUEUE_LENSES,
  normalizeTimezone,
  timezoneFromPrefs,
  resolveTimezoneChoice,
  queuePrefsFromWorkspace,
  queueDefaultsPatch,
  notificationPrefsPatch,
  accountSubscriptionsFor,
  accountSubscriptionUpsert,
  normalizeSubEventKey
} from "./userPrefsModel";
import {
  MonitorCog,
  Globe2,
  ListFilter,
  Bell,
  BellRing,
  Volume2,
  MailOpen,
  Loader2,
  AlertCircle,
  Check,
  Layers
} from "lucide-react";
const LENS_LABELS = {
  "": "App default (Design)",
  design: "Design",
  production: "Production",
  fulfillment: "Fulfillment",
  all: "All Active"
};
const DELIVERY_LABELS = { feed: "Feed", digest: "Daily digest", both: "Feed + digest" };
function Card({ icon: Icon, title, hint, children, actions }) {
  return /* @__PURE__ */ jsxs("div", { className: "clay-card p-6", children: [
    /* @__PURE__ */ jsxs("div", { className: "flex items-start justify-between gap-3 mb-2", children: [
      /* @__PURE__ */ jsxs("h2", { className: "text-lg font-semibold flex items-center gap-2", children: [
        /* @__PURE__ */ jsx(Icon, { className: "w-5 h-5 text-purple-600" }),
        title
      ] }),
      actions
    ] }),
    hint && /* @__PURE__ */ jsx("p", { className: "text-xs text-gray-500 mb-3", children: hint }),
    children
  ] });
}
function Row({ label, hint, children }) {
  return /* @__PURE__ */ jsxs("div", { className: "flex items-center justify-between gap-4 py-2", children: [
    /* @__PURE__ */ jsxs("div", { className: "min-w-0", children: [
      /* @__PURE__ */ jsx("div", { className: "text-sm font-medium text-slate-800 dark:text-slate-200", children: label }),
      hint && /* @__PURE__ */ jsx("div", { className: "text-xs text-slate-500 dark:text-slate-400 mt-0.5", children: hint })
    ] }),
    /* @__PURE__ */ jsx("div", { className: "shrink-0", children })
  ] });
}
const selCls = "rounded border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2 py-1 text-xs text-slate-800 dark:text-slate-100";
export default function MyAccountPreferences() {
  const { currentUser, sessionToken } = useAuth();
  const { prefs, patchPrefs, updatePrefs, saving, saveError } = useWorkspacePreferences();
  const [notifPrefs, setNotifPrefs] = useState(() => getCachedNotificationPrefs());
  const [notifLoaded, setNotifLoaded] = useState(false);
  const [notifBusy, setNotifBusy] = useState(false);
  const [notifError, setNotifError] = useState("");
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    const unsub = subscribeNotificationPrefs((p) => {
      if (mountedRef.current) setNotifPrefs(p);
    });
    loadNotificationPrefs(sessionToken).catch(() => null).finally(() => {
      if (mountedRef.current) setNotifLoaded(true);
    });
    return () => {
      mountedRef.current = false;
      unsub();
    };
  }, [sessionToken]);
  const saveNotif = async (patch) => {
    if (!sessionToken) {
      setNotifError("Sign in to save notification preferences.");
      return;
    }
    setNotifBusy(true);
    setNotifError("");
    try {
      await saveNotificationPrefs(sessionToken, notificationPrefsPatch(patch));
    } catch (e) {
      setNotifError(e?.message || "Notification preferences could not be saved.");
    } finally {
      if (mountedRef.current) setNotifBusy(false);
    }
  };
  const storedTz = timezoneFromPrefs(prefs);
  const browserTz = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    } catch {
      return "";
    }
  }, []);
  const [tzDraft, setTzDraft] = useState(storedTz);
  const [tzInvalid, setTzInvalid] = useState(false);
  const tzFocused = useRef(false);
  useEffect(() => {
    if (!tzFocused.current) {
      setTzDraft(storedTz);
      setTzInvalid(false);
    }
  }, [storedTz]);
  const commitTimezone = () => {
    const normalized = normalizeTimezone(tzDraft);
    if (tzDraft.trim() && !normalized) {
      setTzInvalid(true);
      return;
    }
    setTzInvalid(false);
    updatePrefs("locale.timezone", normalized);
    setTzDraft(normalized);
  };
  const effectiveTz = resolveTimezoneChoice(prefs) || browserTz;
  const queuePrefs = queuePrefsFromWorkspace(prefs);
  const setQueue = (patch) => patchPrefs(queueDefaultsPatch({ ...queuePrefs, ...patch }));
  const subs = useMemo(() => accountSubscriptionsFor(notifPrefs), [notifPrefs]);
  const generalSubByEvent = useMemo(() => {
    const map = /* @__PURE__ */ new Map();
    for (const s of subs) {
      if (!Object.keys(s.criteria || {}).length && !map.has(s.event_key)) map.set(s.event_key, s);
    }
    return map;
  }, [subs]);
  const scopedCount = useMemo(
    () => subs.filter((s) => Object.keys(s.criteria || {}).length > 0).length,
    [subs]
  );
  const groupedEvents = useMemo(() => {
    const groups = /* @__PURE__ */ new Map();
    for (const ev of SUBSCRIBABLE_EVENTS) {
      const g = groups.get(ev.entity) || [];
      g.push(ev);
      groups.set(ev.entity, g);
    }
    return [...groups.entries()];
  }, []);
  const toggleEvent = async (eventKey, checked, delivery) => {
    const key = normalizeSubEventKey(eventKey);
    if (!key) return;
    const existing = generalSubByEvent.get(key);
    const next = checked ? accountSubscriptionUpsert(subs, {
      event_key: key,
      criteria: {},
      delivery: delivery || existing?.delivery || "feed",
      enabled: true
    }) : accountSubscriptionUpsert(subs, {
      event_key: key,
      criteria: {},
      delivery: existing?.delivery || "feed",
      enabled: false
    });
    await saveNotif({ subscriptions: next });
  };
  const changeDelivery = async (eventKey, delivery) => {
    const key = normalizeSubEventKey(eventKey);
    const existing = generalSubByEvent.get(key);
    if (!existing) return;
    await saveNotif({
      subscriptions: accountSubscriptionUpsert(subs, { ...existing, delivery, enabled: existing.enabled })
    });
  };
  const notifSaving = notifBusy || saving;
  return /* @__PURE__ */ jsxs("div", { className: "space-y-6", children: [
    /* @__PURE__ */ jsx(
      Card,
      {
        icon: MonitorCog,
        title: "Workspace & Display",
        hint: "Theme, density, taskbar layout, navigation labels and saved view profiles \u2014 the same settings the workspace Settings Center manages. Everything here is yours only.",
        children: /* @__PURE__ */ jsx(WorkspaceSettingsCenter, {})
      }
    ),
    /* @__PURE__ */ jsxs(
      Card,
      {
        icon: Globe2,
        title: "Timezone",
        hint: "Dates and times across the app display in this zone (work orders, queues, calendars). Leave blank to use this device's timezone.",
        children: [
          /* @__PURE__ */ jsx(Row, { label: "Your timezone", hint: effectiveTz ? `Showing times in ${effectiveTz}` : "Showing times in the browser timezone", children: /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2", children: [
            /* @__PURE__ */ jsx(
              Input,
              {
                value: tzDraft,
                list: "ccs-tz-suggestions",
                placeholder: browserTz || "e.g. America/Chicago",
                className: "w-56",
                onFocus: () => {
                  tzFocused.current = true;
                },
                onBlur: () => {
                  tzFocused.current = false;
                  commitTimezone();
                },
                onChange: (e) => {
                  setTzDraft(e.target.value);
                  setTzInvalid(false);
                },
                onKeyDown: (e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    commitTimezone();
                  }
                }
              }
            ),
            /* @__PURE__ */ jsx("datalist", { id: "ccs-tz-suggestions", children: IANA_TIMEZONE_SUGGESTIONS.map((tz) => /* @__PURE__ */ jsx("option", { value: tz }, tz)) })
          ] }) }),
          tzInvalid && /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2 text-xs text-rose-600 mt-1", children: [
            /* @__PURE__ */ jsx(AlertCircle, { className: "w-3.5 h-3.5" }),
            "That is not a recognized timezone name \u2014 try a suggestion or leave blank."
          ] }),
          storedTz && storedTz !== browserTz && /* @__PURE__ */ jsxs(
            "button",
            {
              type: "button",
              className: "text-xs text-purple-600 hover:underline mt-1",
              onClick: () => {
                updatePrefs("locale.timezone", "");
                setTzDraft("");
              },
              children: [
                "Use this device's timezone (",
                browserTz || "browser local",
                ")"
              ]
            }
          )
        ]
      }
    ),
    /* @__PURE__ */ jsx(
      Card,
      {
        icon: ListFilter,
        title: "Estimator",
        hint: "How the estimator opens for you. Guided keeps the surface simple with field help; Pro shows every control.",
        children: /* @__PURE__ */ jsx(Row, { label: "Estimator mode", hint: "Default for my role gives admins Pro and everyone else Guided", children: /* @__PURE__ */ jsxs(
          "select",
          {
            className: selCls,
            value: prefs?.estimator?.mode || "",
            onChange: (e) => patchPrefs({ estimator: { mode: e.target.value } }),
            children: [
              /* @__PURE__ */ jsx("option", { value: "", children: "Default for my role" }),
              /* @__PURE__ */ jsx("option", { value: "guided", children: "Guided" }),
              /* @__PURE__ */ jsx("option", { value: "pro", children: "Pro" })
            ]
          }
        ) })
      }
    ),
    /* @__PURE__ */ jsxs(
      Card,
      {
        icon: ListFilter,
        title: "Queue Defaults",
        hint: "How the Product Queues page opens for you. A shared or bookmarked queue link always wins over these defaults.",
        children: [
          /* @__PURE__ */ jsx(Row, { label: "Open queue tab", hint: "The lens Product Queues opens with when no tab is specified", children: /* @__PURE__ */ jsx(
            "select",
            {
              className: selCls,
              value: queuePrefs.defaultLens,
              onChange: (e) => setQueue({ defaultLens: e.target.value }),
              children: ["", ...ACCOUNT_QUEUE_LENSES].map((k) => /* @__PURE__ */ jsx("option", { value: k, children: LENS_LABELS[k] || k }, k || "default"))
            }
          ) }),
          /* @__PURE__ */ jsx(
            Row,
            {
              label: "Only show my work",
              hint: "Queue pages open filtered to rows assigned to you (same as the \u201CAssigned to me\u201D filter \u2014 you can always clear it on the page)",
              children: /* @__PURE__ */ jsx(
                Switch,
                {
                  checked: queuePrefs.myQueueOnly,
                  onCheckedChange: (v) => setQueue({ myQueueOnly: v === true })
                }
              )
            }
          )
        ]
      }
    ),
    /* @__PURE__ */ jsxs(
      Card,
      {
        icon: Bell,
        title: "Notifications",
        hint: "Sounds, the daily digest, and which events land in your attention feed. Stored on your own notification preference record \u2014 nobody else's settings change.",
        actions: notifBusy ? /* @__PURE__ */ jsx(Loader2, { className: "w-4 h-4 animate-spin text-purple-600" }) : null,
        children: [
          !notifLoaded ? /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2 text-sm text-gray-500 py-3", children: [
            /* @__PURE__ */ jsx(Loader2, { className: "w-4 h-4 animate-spin" }),
            " Loading notification preferences\u2026"
          ] }) : /* @__PURE__ */ jsxs(Fragment, { children: [
            /* @__PURE__ */ jsx(Row, { label: "Notification sound", hint: "Play a sound when a new notification arrives", children: /* @__PURE__ */ jsx(
              Switch,
              {
                checked: notifPrefs?.sound_on !== false,
                disabled: !sessionToken,
                onCheckedChange: (v) => saveNotif({ sound_on: v === true })
              }
            ) }),
            /* @__PURE__ */ jsx(Row, { label: "Daily digest", hint: "One end-of-day summary notification of what needs attention", children: /* @__PURE__ */ jsx(
              Switch,
              {
                checked: notifPrefs?.digest_opt_in === true,
                disabled: !sessionToken,
                onCheckedChange: (v) => saveNotif({ digest_opt_in: v === true })
              }
            ) }),
            /* @__PURE__ */ jsxs("div", { className: "mt-4 mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200", children: [
              /* @__PURE__ */ jsx(BellRing, { className: "w-4 h-4 text-purple-600" }),
              "Event subscriptions",
              scopedCount > 0 && /* @__PURE__ */ jsxs(Badge, { variant: "outline", className: "text-[10px] font-normal", children: [
                /* @__PURE__ */ jsx(Layers, { className: "w-3 h-3 mr-1" }),
                scopedCount,
                " scoped ",
                scopedCount === 1 ? "subscription" : "subscriptions",
                " managed elsewhere"
              ] })
            ] }),
            /* @__PURE__ */ jsx("p", { className: "text-xs text-gray-500 mb-2", children: "Subscribe to event types for your own feed \u2014 pick whether they post immediately, collect into the daily digest, or both." }),
            /* @__PURE__ */ jsx("div", { className: "divide-y divide-slate-100 dark:divide-slate-800", children: groupedEvents.map(([entity, events]) => /* @__PURE__ */ jsxs("div", { className: "py-2", children: [
              /* @__PURE__ */ jsx("div", { className: "text-[10px] uppercase tracking-wide text-slate-400 font-semibold mb-1", children: entity.replace(/_/g, " ") }),
              events.map((ev) => {
                const sub = generalSubByEvent.get(ev.key);
                const on = sub?.enabled === true;
                return /* @__PURE__ */ jsxs("div", { className: "flex items-center justify-between gap-3 py-1.5", children: [
                  /* @__PURE__ */ jsx("div", { className: "min-w-0 text-sm text-slate-700 dark:text-slate-300", children: ev.label }),
                  /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2 shrink-0", children: [
                    on && /* @__PURE__ */ jsx(
                      "select",
                      {
                        className: selCls,
                        value: sub.delivery,
                        disabled: !sessionToken || notifBusy,
                        onChange: (e) => changeDelivery(ev.key, e.target.value),
                        children: ["feed", "digest", "both"].map((d) => /* @__PURE__ */ jsx("option", { value: d, children: DELIVERY_LABELS[d] }, d))
                      }
                    ),
                    /* @__PURE__ */ jsx(
                      Switch,
                      {
                        checked: on,
                        disabled: !sessionToken || notifBusy,
                        onCheckedChange: (v) => toggleEvent(ev.key, v === true)
                      }
                    )
                  ] })
                ] }, ev.key);
              })
            ] }, entity)) })
          ] }),
          notifError && /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2 text-xs text-rose-600 mt-2", children: [
            /* @__PURE__ */ jsx(AlertCircle, { className: "w-3.5 h-3.5" }),
            notifError
          ] })
        ]
      }
    ),
    (notifSaving || saveError) && /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2 text-xs", children: [
      notifSaving && /* @__PURE__ */ jsxs(Fragment, { children: [
        /* @__PURE__ */ jsx(Loader2, { className: "w-3.5 h-3.5 animate-spin text-purple-600" }),
        /* @__PURE__ */ jsx("span", { className: "text-gray-500", children: "Saving\u2026" })
      ] }),
      !notifSaving && saveError && /* @__PURE__ */ jsxs(Fragment, { children: [
        /* @__PURE__ */ jsx(AlertCircle, { className: "w-3.5 h-3.5 text-rose-600" }),
        /* @__PURE__ */ jsx("span", { className: "text-rose-600", children: saveError })
      ] }),
      !notifSaving && !saveError && /* @__PURE__ */ jsxs(Fragment, { children: [
        /* @__PURE__ */ jsx(Check, { className: "w-3.5 h-3.5 text-emerald-600" }),
        /* @__PURE__ */ jsx("span", { className: "text-gray-500", children: "Saved" })
      ] })
    ] }),
    /* @__PURE__ */ jsx("div", { className: "p-4 bg-sky-50 dark:bg-slate-800/60 rounded-lg border border-sky-200 dark:border-slate-700", children: /* @__PURE__ */ jsxs("p", { className: "text-sm text-sky-800 dark:text-sky-200 flex items-center gap-2", children: [
      /* @__PURE__ */ jsx(MailOpen, { className: "w-4 h-4 shrink-0" }),
      /* @__PURE__ */ jsxs("span", { children: [
        "These preferences are tied to your sign-in",
        currentUser?.email ? ` (${currentUser.email})` : "",
        " and follow you across devices."
      ] })
    ] }) })
  ] });
}
