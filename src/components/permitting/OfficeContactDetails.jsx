import { ExternalLink, MapPin, Phone, Mail } from "lucide-react";

/**
 * Full contact details for a permitting office. The address opens Google Maps,
 * the phone number opens the computer's calling software, the email opens the
 * default mail client (Outlook), and every web address is a live link.
 */
const webHref = (value) => {
  const v = String(value || "").trim();
  if (!v) return "";
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
};
const mapsHref = (value) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(String(value || "").trim())}`;
const telHref = (value) => `tel:${String(value || "").replace(/[^\d+]/g, "")}`;
const mailHref = (value) => `mailto:${String(value || "").trim()}`;

const buildRows = (rec) => {
  const rows = [];
  const add = (label, value, href, external) => {
    const text = String(value ?? "").trim();
    if (!text) return;
    rows.push({ label, text, href: href ? href(text) : "", external: Boolean(external) });
  };
  add("Contact", rec.contact_person);
  add("Phone", rec.contact_phone, telHref);
  add("Email", rec.contact_email, mailHref);
  add("Address", rec.contact_address, mapsHref, true);
  add("Website", rec.contact_website, webHref, true);
  add("Hours", rec.hours);
  add("Prefers", rec.preferred_contact_method);
  add("Review Time", rec.typical_review_time);
  add("Submit Via", Array.isArray(rec.submission_methods) ? rec.submission_methods.join(", ") : rec.submission_methods);
  add("Inspection", rec.inspection_contact);
  add("Application", rec.application_form_name || (rec.application_form_url ? "Open Application Form" : ""), rec.application_form_url ? webHref : null, true);
  add("Fee Schedule", rec.fee_schedule_url ? "View Fee Schedule" : rec.fee_schedule_text, rec.fee_schedule_url ? webHref : null, true);
  add("Ordinance", rec.ordinance_url ? "View Sign Ordinance" : "", rec.ordinance_url ? webHref : null, true);
  add("Notes", rec.contact_notes);
  return rows;
};

const RowIcon = ({ label }) => {
  if (label === "Address") return <MapPin className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />;
  if (label === "Phone") return <Phone className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />;
  if (label === "Email") return <Mail className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />;
  return null;
};

export default function OfficeContactDetails({ office }) {
  const rec = office?.contact || office || {};
  const rows = buildRows(rec);

  if (!rows.length) {
    return (
      <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-500">
        No Contact Information On File
      </p>
    );
  }

  return (
    <div className="mt-2 divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
      {rows.map((row) => (
        <div key={row.label} className="grid grid-cols-[88px_minmax(0,1fr)] items-start gap-2 px-2.5 py-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{row.label}</span>
          <span className="flex min-w-0 items-start gap-1 break-words text-xs text-slate-800">
            <RowIcon label={row.label} />
            {row.href ? (
              <a href={row.href}
                {...(row.external ? { target: "_blank", rel: "noreferrer" } : {})}
                className="inline-flex min-w-0 items-start gap-1 font-medium text-sky-800 underline underline-offset-2 hover:text-sky-950">
                <span className="break-words">{row.text}</span>
                {row.external && <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" />}
              </a>
            ) : (
              <span className="min-w-0">{row.text}</span>
            )}
          </span>
        </div>
      ))}
    </div>
  );
}