import { useState } from "react";
import { Building2, CheckCircle2, Loader2 } from "lucide-react";
import { SOURCE_LABELS, submitOwnerRegistration } from "@/lib/platformConsoleClient";

// Public owner registration — the front door for a company that does not have
// an account yet. No sign-in required.
export default function OwnerRegistration() {
  const [form, setForm] = useState({
    company_name: "",
    owner_full_name: "",
    owner_email: "",
    owner_phone: "",
    website: "",
    source: "new_company",
    source_software: "",
    notes: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const set = (key) => (event) => setForm((previous) => ({ ...previous, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const data = await submitOwnerRegistration(form);
      setResult(data);
    } catch (submitError) {
      setError(
        String(
          submitError?.response?.data?.error ||
            submitError?.data?.error ||
            submitError?.message ||
            "Your registration could not be submitted.",
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-violet-50 via-white to-sky-50 px-4 py-10">
      <div className="mx-auto w-full max-w-2xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-600 text-white">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Register your company</h1>
            <p className="text-sm text-slate-600">
              Tell us about your sign company. Our team sets up your workspace and imports your data for you.
            </p>
          </div>
        </div>

        {result ? (
          <div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-6 w-6 flex-shrink-0 text-emerald-600" />
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {result.duplicate ? "You are already in the queue" : "Registration received"}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  We have your details. The team will reach out about your parts inventory, client database
                  and reports so we can import them for you.
                </p>
                <p className="mt-3 text-xs text-slate-500">Reference: {result.request_id}</p>
                <p className="text-xs text-slate-500">Status: {result.status || "requested"}</p>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700">
                Company name
                <input required value={form.company_name} onChange={set("company_name")}
                  className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-sm font-medium text-slate-700">
                Your full name
                <input required value={form.owner_full_name} onChange={set("owner_full_name")}
                  className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-sm font-medium text-slate-700">
                Work email
                <input required type="email" value={form.owner_email} onChange={set("owner_email")}
                  className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-sm font-medium text-slate-700">
                Phone
                <input value={form.owner_phone} onChange={set("owner_phone")}
                  className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-sm font-medium text-slate-700">
                Website
                <input value={form.website} onChange={set("website")}
                  className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-sm font-medium text-slate-700">
                Where are you coming from?
                <select value={form.source} onChange={set("source")}
                  className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                  {Object.entries(SOURCE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block text-sm font-medium text-slate-700">
              Software you use today (optional)
              <input value={form.source_software} onChange={set("source_software")}
                placeholder="e.g. CoreBridge 4.2"
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>

            <label className="block text-sm font-medium text-slate-700">
              What should we know? (optional)
              <textarea rows={3} value={form.notes} onChange={set("notes")}
                placeholder="How many staff, how many years of history, anything unusual"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>

            {error && <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Request onboarding
            </button>
            <p className="text-xs text-slate-500">
              We set up your workspace and import your parts inventory, client database and reports with you.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}