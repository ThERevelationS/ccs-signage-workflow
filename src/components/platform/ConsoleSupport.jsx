import { useCallback, useEffect, useState } from "react";
import { LifeBuoy, Loader2, Plus, Send } from "lucide-react";
import {
  TICKET_CATEGORY_LABELS,
  TICKET_STATUS_LABELS,
  consoleError,
  platformConsole,
} from "@/lib/platformConsoleClient";
import { useToast } from "@/components/ui/use-toast";

const EMPTY = { company_id: "", subject: "", description: "", category: "question", severity: "normal" };

export default function ConsoleSupport({ companies, onChanged }) {
  const { toast } = useToast();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(EMPTY);
  const [showForm, setShowForm] = useState(false);
  const [openId, setOpenId] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await platformConsole("list_tickets");
      setTickets(data?.tickets || []);
    } catch (error) {
      toast({ title: "Tickets could not be loaded", description: consoleError(error), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (key, action, payload, successTitle) => {
    setBusy(key);
    try {
      await platformConsole(action, payload);
      await load();
      onChanged?.();
      toast({ title: successTitle });
      return true;
    } catch (error) {
      toast({ title: "Not saved", description: consoleError(error), variant: "destructive" });
      return false;
    } finally {
      setBusy("");
    }
  };

  const create = async (event) => {
    event.preventDefault();
    const done = await run("create", "create_ticket", form, "Ticket opened");
    if (done) {
      setForm(EMPTY);
      setShowForm(false);
    }
  };

  const addNote = async (ticketId) => {
    const done = await run(`note-${ticketId}`, "add_ticket_note", { id: ticketId, text: note }, "Note added");
    if (done) setNote("");
  };

  const open = tickets.find((ticket) => ticket.id === openId) || null;

  return (
    <div className="space-y-4">
      <section className="clay-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <LifeBuoy className="h-4 w-4 text-violet-600" /> Support desk
            </h2>
            <p className="text-sm text-slate-500">Tickets and bug reports from companies.</p>
          </div>
          <button
            type="button"
            onClick={() => setShowForm((value) => !value)}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-sm font-semibold text-white hover:bg-violet-700"
          >
            <Plus className="h-4 w-4" /> New ticket
          </button>
        </div>

        {showForm && (
          <form onSubmit={create} className="mt-3 grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
            <select required value={form.company_id} onChange={(e) => setForm({ ...form, company_id: e.target.value })}
              className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">Choose a company…</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>{company.name}</option>
              ))}
            </select>
            <input required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })}
              placeholder="Subject" className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="What happened?" rows={3}
              className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm">
              {Object.entries(TICKET_CATEGORY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
            <select value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}
              className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm">
              {["low", "normal", "high", "urgent"].map((value) => (
                <option key={value} value={value}>{value}</option>
              ))}
            </select>
            <div className="sm:col-span-2">
              <button type="submit" disabled={busy === "create"}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">
                {busy === "create" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Open ticket
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="flex items-center gap-2 p-4 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading tickets…
          </div>
        ) : tickets.length === 0 ? (
          <p className="p-4 text-sm text-slate-500">No tickets yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200">
            {tickets.map((ticket) => (
              <li key={ticket.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(ticket.id === openId ? "" : ticket.id)}
                  className={`flex w-full flex-wrap items-center justify-between gap-2 p-3 text-left text-sm ${
                    openId === ticket.id ? "bg-violet-50" : "bg-white hover:bg-slate-50"
                  }`}
                >
                  <span className="min-w-0">
                    <span className="font-semibold text-slate-900">{ticket.subject}</span>
                    <span className="ml-2 text-xs text-slate-500">{ticket.company_name}</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    {ticket.severity === "urgent" && (
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">URGENT</span>
                    )}
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {TICKET_STATUS_LABELS[ticket.status] || ticket.status}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {open && (
        <section className="clay-card p-5">
          <h3 className="text-base font-bold text-slate-900">{open.subject}</h3>
          <p className="text-sm text-slate-500">
            {open.company_name} · {TICKET_CATEGORY_LABELS[open.category] || open.category}
            {open.reporter_email ? ` · ${open.reporter_email}` : ""}
          </p>
          {open.description && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{open.description}</p>}

          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <select value={open.status} onChange={(e) => run("status", "update_ticket", { id: open.id, status: e.target.value }, "Status updated")}
              className="min-h-10 rounded-lg border border-slate-300 px-2 py-2 text-sm">
              {Object.entries(TICKET_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
            <select value={open.severity} onChange={(e) => run("severity", "update_ticket", { id: open.id, severity: e.target.value }, "Severity updated")}
              className="min-h-10 rounded-lg border border-slate-300 px-2 py-2 text-sm">
              {["low", "normal", "high", "urgent"].map((value) => (
                <option key={value} value={value}>{value}</option>
              ))}
            </select>
            <input
              defaultValue={open.assigned_to_email}
              onBlur={(e) => {
                if (e.target.value !== open.assigned_to_email) {
                  run("assign", "update_ticket", { id: open.id, assigned_to_email: e.target.value }, "Assignee updated");
                }
              }}
              placeholder="Assigned to (email)"
              className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <h4 className="mt-4 text-sm font-bold text-slate-800">Notes</h4>
          <ul className="mt-1 space-y-1">
            {(open.notes || []).map((entry, index) => (
              <li key={`${entry.at}-${index}`} className="rounded-lg border border-slate-200 p-2 text-sm">
                <p className="text-slate-700">{entry.text}</p>
                <p className="mt-1 text-[11px] text-slate-400">
                  {entry.author_email} · {entry.at ? new Date(entry.at).toLocaleString() : ""}
                </p>
              </li>
            ))}
            {(open.notes || []).length === 0 && <li className="text-sm text-slate-500">No notes yet.</li>}
          </ul>
          <div className="mt-2 flex items-center gap-2">
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Add a note"
              className="min-h-10 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={() => addNote(open.id)}
              disabled={busy === `note-${open.id}` || !note.trim()}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              {busy === `note-${open.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Add
            </button>
          </div>
        </section>
      )}
    </div>
  );
}