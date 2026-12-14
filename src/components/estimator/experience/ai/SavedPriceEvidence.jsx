import { safeEvidenceLink } from "./priceEvidencePreview";

export default function SavedPriceEvidence({ rows, title }) {
  if (!Array.isArray(rows) || !rows.length) return null;
  return (
    <details className="mt-1 rounded border p-2 text-xs">
      <summary className="cursor-pointer font-semibold">{title}</summary>
      <ul className="mt-2 space-y-2">
        {rows.map((row, index) => {
          if (!row) return <li key={index}>Source unavailable</li>;
          const link = safeEvidenceLink(row);
          const inventory = row.source_type === "inventory_record";
          const date = typeof row.checked_at === "string" ? row.checked_at.slice(0, 10) : "";
          return (
            <li key={index} className="space-y-1 break-words">
              <p className="font-medium">
                {inventory ? "Master Inventory" : row.source_type === "vendor_page" ? "Vendor page" : "Source"}
                {row.verification_status === "verified" ? " - verified" : " - not verified"}
                {date && ` - checked ${date}`}
              </p>
              {row.currency === "USD" && Number.isSafeInteger(row.unit_cost_cents) && row.unit_label &&
                <p>${(row.unit_cost_cents / 100).toFixed(2)} per {row.unit_label}</p>}
              <blockquote>{row.quoted_text}</blockquote>
              {inventory && <p className="break-all">{row.inventory_entity} / {row.inventory_part_id}</p>}
              {link && <a className="break-all underline" href={link} target="_blank" rel="noreferrer">
                {inventory ? "Open inventory category" : new URL(link).hostname}
              </a>}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
