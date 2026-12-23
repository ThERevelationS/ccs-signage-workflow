// The top of a report's first page, and the lines that repeat on every page.
import { format } from "date-fns";
import { clip, COLORS, GAP, wrap, write } from "./flow";
import { fit } from "./pictures";

function letterhead(flow, company, logo) {
  const half = flow.width / 2;
  const top = flow.y;
  let low = top;
  if (logo) {
    const [width, height] = fit([logo.width, logo.height], 180, 48);
    flow.put({ kind: "logo", x: flow.left, y: top, width, height });
    low = top + height;
    write(flow, wrap(flow, company.name, half, 11, true), { size: 11, bold: true, right: true });
  } else {
    write(flow, wrap(flow, company.name, half - GAP, 16, true), { size: 16, bold: true });
    low = flow.y;
    flow.y = top;
  }
  for (const detail of [company.address, [company.phone, company.email].filter(Boolean).join(" · "), company.website, company.license].filter(Boolean)) {
    write(flow, wrap(flow, detail, half, 8.5), { size: 8.5, color: COLORS.soft, right: true });
  }
  flow.y = Math.max(flow.y, low) + 10;
  flow.put({ kind: "box", x: flow.left, y: flow.y, width: flow.width, height: 2, fill: flow.accent });
  flow.y += 16;
}

function facts(flow, rows) {
  const columns = flow.wide ? 3 : 2;
  const width = (flow.width - GAP * (columns - 1)) / columns;
  for (let start = 0; start < rows.length; start += columns) {
    const top = flow.y;
    let low = top;
    rows.slice(start, start + columns).forEach(([name, value], place) => {
      const x = flow.left + place * (width + GAP);
      flow.y = top;
      write(flow, [name], { x, size: 8, color: COLORS.soft });
      write(flow, wrap(flow, value, width, 10), { x });
      low = Math.max(low, flow.y);
    });
    flow.y = low + 5;
  }
}

export function cover(flow, { report: { title, look }, parts: { job, company, by }, logo, made }) {
  flow.y = 40;
  if (look.branding) letterhead(flow, company, logo);
  write(flow, wrap(flow, title, flow.width, 22, true), { size: 22, bold: true });
  flow.y += 6;
  facts(flow, [
    ...(look.job_info ? [["Customer", job.client_name], ["Job", job.job_title], ["Job number", job.job_ref], ["Address", job.address]] : []),
    ["Date", format(made, "MMMM d, yyyy")], ["Prepared by", look.names && by],
  ].filter(([, value]) => value));
}

// Added last, when it is known how many pages there are.
export function frame(flow, { report: { title, look }, parts: { job, company } }) {
  const [, height] = flow.paper;
  const rule = (y) => ({ kind: "line", x1: flow.left, y1: y, x2: flow.left + flow.width, y2: y, color: COLORS.line });
  const both = (y, left, right) => {
    const end = right ? clip(flow, right, flow.width * 0.4, 8) : "";
    const taken = flow.fonts.measure(end, 8);
    return [[clip(flow, left, flow.width - taken - GAP, 8), flow.left], [end, flow.left + flow.width - taken]]
      .filter(([text]) => text).map(([text, x]) => ({ kind: "text", text, x, y, size: 8, bold: false, color: COLORS.soft }));
  };
  flow.pages.forEach((marks, place) => {
    if (place) marks.push(...both(37, title, look.job_info ? job.client_name : ""), rule(44));
    marks.push(rule(height - 42), ...both(height - 30, look.branding ? company.name : title, `Page ${place + 1} of ${flow.pages.length}`));
  });
}