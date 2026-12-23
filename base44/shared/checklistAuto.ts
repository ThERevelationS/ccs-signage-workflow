// Templates that add themselves: when a job is created, or reaches a stage. The
// gateways that save jobs call this right after saving, and nothing here can
// fail that save, because by then the job is already stored.
import { startsOn } from './checklistModel.ts';
import { addBySelf } from './checklists.ts';
import { defaultCompany, listCompanies } from './companyScope.ts';
import { createMediaContext } from './mediaContext.ts';
import { readAll } from './readAll.ts';

// True when something was added, so the caller can answer with the job as it is
// now. `actor` is whoever made the change; an automation has none.
export async function startChecklists(base44: any, job: any, events: ('new' | 'stage')[], actor?: any): Promise<boolean> {
  try {
    const companies = await listCompanies(base44);
    const company = companies.find((one) => one.id === job?.company_id) || defaultCompany(companies);
    if (!company?.id || !job?.id || job.deleted) return false;
    const templates = await readAll(base44.asServiceRole.entities.ChecklistTemplate, { company_id: company.id, status: 'active', auto_when: { $in: events } });
    const due = templates.filter((template) => events.some((event) => startsOn(template, job, event)));
    if (!due.length) return false;
    const ctx = await createMediaContext(base44, { ...(actor || {}), company_id: company.id, company_name: company.name });
    let added = false;
    for (const template of due) added = await addBySelf(ctx, template, job, template.auto_when) || added;
    return added;
  } catch (error: any) {
    console.error('A checklist could not be added to this job:', error?.message);
    return false;
  }
}