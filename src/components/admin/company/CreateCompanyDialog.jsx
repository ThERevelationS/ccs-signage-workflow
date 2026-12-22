import { useState } from "react";
import { Building2, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/use-toast";
import { companyAdmin, companyAdminError } from "@/lib/companyAdminClient";

export default function CreateCompanyDialog({ open, onOpenChange, onCreated }) {
  const { toast } = useToast();
  const [form, setForm] = useState({ name: "", contact_email: "", owner_email: "", owner_name: "" });
  const [saving, setSaving] = useState(false);

  const set = (key) => (event) => setForm((previous) => ({ ...previous, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await companyAdmin("create_company", form);
      toast({ title: "Company created", description: `${form.name} is ready with its first owner.` });
      setForm({ name: "", contact_email: "", owner_email: "", owner_name: "" });
      onOpenChange(false);
      await onCreated?.();
    } catch (error) {
      toast({ title: "Company not created", description: companyAdminError(error), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-violet-600" /> New company
          </DialogTitle>
          <DialogDescription>
            The company is created with one owner. That person works for this company only.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="text-sm font-medium text-slate-700" htmlFor="company-name">Company name</label>
            <input
              id="company-name"
              required
              value={form.name}
              onChange={set("name")}
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Acme Signs"
            />
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700" htmlFor="company-contact">Company contact email</label>
            <input
              id="company-contact"
              type="email"
              value={form.contact_email}
              onChange={set("contact_email")}
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="office@acmesigns.com"
            />
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-sm font-semibold text-slate-800">First owner</p>
            <input
              required
              type="email"
              value={form.owner_email}
              onChange={set("owner_email")}
              className="mt-2 min-h-10 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="owner@acmesigns.com"
            />
            <input
              value={form.owner_name}
              onChange={set("owner_name")}
              className="mt-2 min-h-10 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Owner full name"
            />
            <p className="mt-2 text-xs text-slate-500">
              A staff record is created if this email does not have one yet. They can then sign in
              with their own login and invite their staff.
            </p>
          </div>
          <DialogFooter>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Create company
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}