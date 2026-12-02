import React from "react";

export default function ProposalPreview({ rows, excluded, onToggle, disabled }) {
  return (
    <fieldset disabled={disabled} className="my-2 min-w-0 rounded border border-slate-200 p-2 text-xs">
      <legend className="px-1 font-semibold text-slate-800">Review proposed changes</legend>
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead className="text-slate-600">
            <tr><th scope="col">Accept</th><th scope="col">Change</th><th scope="col">Before</th><th scope="col">After</th></tr>
          </thead>
          <tbody>
            {rows.map(({ id, label, before, after }) => (
              <tr key={id} className="border-t border-slate-100 align-top">
                <td className="py-1 pr-2"><input type="checkbox" aria-label={`Accept ${label}`} checked={!excluded.has(id)}
                  onChange={(event) => onToggle(id, event.target.checked)} /></td>
                <th scope="row" className="py-1 pr-2 font-medium">{label}</th>
                <td className="py-1 pr-2 text-slate-600">{before}</td>
                <td className="py-1 text-slate-800">{after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </fieldset>
  );
}
