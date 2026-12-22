import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { jobDetail } from "../jobs";
import JobPicker from "../JobPicker";
import { copyChoices, Pick, primaryChoices, Section } from "./SettingsPieces";
import { companyRoute, FILE_KINDS, setCompanyRoute, withRoute } from "./storageRules";

const ROW = "grid items-center gap-2 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)]";

function AddException({ onAdd, onClose }) {
  const [job, setJob] = useState(null);
  const add = (scope, scope_id, scope_label) => onAdd({ scope, scope_id, scope_label, category: "*", provider: "app", copy_to: "" });
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add an exception</DialogTitle>
          <DialogDescription>{job ? "What should it cover?" : "Choose a job. You can apply it to the whole customer next."}</DialogDescription>
        </DialogHeader>
        {!job ? <JobPicker onPick={setJob} /> : (
          <div className="grid gap-2">
            <Button variant="outline" className="h-auto min-h-12 whitespace-normal" onClick={() => add("job", job.id, [job.client_name, jobDetail(job)].filter(Boolean).join(" · "))}>Only this job: {[job.client_name, jobDetail(job)].filter(Boolean).join(" · ")}</Button>
            <Button variant="outline" className="h-auto min-h-12 whitespace-normal" disabled={!job.customer_id} onClick={() => add("customer", job.customer_id, job.client_name)}>Every job for {job.client_name}</Button>
            {!job.customer_id && <p className="text-sm text-muted-foreground">This job isn&apos;t linked to a customer record, so only the job itself can be used.</p>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function RoutingRules({ rules, providers, roots, rootKey, onRules, onRoot }) {
  const [adding, setAdding] = useState(false);
  const exceptions = rules.filter((rule) => rule.scope !== "company");
  const change = (target, values) => onRules(rules.map((rule) => (rule === target ? withRoute(rule, values) : rule)));
  const toServer = rules.some((rule) => rule.copy_to === "shop_server");
  return (
    <Section title="Where new files go" text="Changes apply to files added from now on. Files already stored stay where they are.">
      <div className={`${ROW} text-xs font-medium text-muted-foreground max-sm:hidden`} aria-hidden="true"><span>Kind of file</span><span>Stored in</span><span>Second copy</span></div>
      {FILE_KINDS.map(({ value, label }) => {
        const route = companyRoute(rules, value);
        return (
          <div key={value} className={ROW}>
            <span className="text-sm font-medium">{label}</span>
            <Pick label={`${label} stored in`} value={route.provider} options={primaryChoices(providers)} onChange={(provider) => onRules(setCompanyRoute(rules, value, { provider }))} />
            {value === "preview" ? <span className="px-3 text-sm text-muted-foreground max-sm:hidden">Can be made again, so not copied</span> : <Pick label={`${label} second copy`} value={route.copy_to} options={copyChoices(providers, route.provider)} onChange={(copy_to) => onRules(setCompanyRoute(rules, value, { copy_to }))} />}
          </div>
        );
      })}
      {toServer && (
        <div className={ROW}>
          <span className="text-sm font-medium">Shop server folder for copies</span>
          {roots.length ? <Pick label="Shop server folder" value={rootKey} options={[{ value: "", label: "Choose a folder" }, ...roots.map((root) => ({ value: root.root_key, label: root.name }))]} onChange={onRoot} /> : <p className="text-sm text-amber-700 dark:text-amber-400 sm:col-span-2">No shared folders are set up on the shop server yet, so copies can&apos;t be saved there.</p>}
        </div>
      )}
      <div className="border-t pt-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-semibold">Exceptions for a job or customer</h4>
          <Button variant="outline" size="sm" onClick={() => setAdding(true)}><Plus />Add</Button>
        </div>
        {!exceptions.length && <p className="mt-1 text-sm text-muted-foreground">None. Every job follows the choices above.</p>}
        <ul className="mt-2 space-y-3">
          {exceptions.map((rule) => (
            <li key={`${rule.scope}:${rule.scope_id}:${rule.category}`} className="rounded-lg border p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="min-w-0 text-sm"><span className="font-medium">{rule.scope_label || rule.scope_id}</span> <span className="text-muted-foreground">{rule.scope === "job" ? "This job" : "Every job"}</span></p>
                <Button variant="ghost" size="icon" aria-label={`Remove the exception for ${rule.scope_label}`} onClick={() => onRules(rules.filter((item) => item !== rule))}><Trash2 /></Button>
              </div>
              <div className={ROW}>
                <Pick label="Kind of file" value={rule.category} options={[{ value: "*", label: "Everything" }, ...FILE_KINDS]} onChange={(category) => change(rule, { category })} />
                <Pick label="Stored in" value={rule.provider} options={primaryChoices(providers)} onChange={(provider) => change(rule, { provider })} />
                <Pick label="Second copy" value={rule.copy_to} options={copyChoices(providers, rule.provider)} onChange={(copy_to) => change(rule, { copy_to })} disabled={rule.category === "preview"} />
              </div>
            </li>
          ))}
        </ul>
      </div>
      {adding && <AddException onClose={() => setAdding(false)} onAdd={(rule) => { onRules([...rules.filter((item) => item.scope !== rule.scope || item.scope_id !== rule.scope_id || item.category !== "*"), rule]); setAdding(false); }} />}
    </Section>
  );
}