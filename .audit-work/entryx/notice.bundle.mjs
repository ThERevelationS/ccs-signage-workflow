// src/components/estimator/foundation/foundationPreliminaryNotice.js
import { createElement as createElement3, useState } from "react";

// node_modules/lucide-react/dist/esm/createLucideIcon.js
import { forwardRef as forwardRef2, createElement as createElement2 } from "react";

// node_modules/lucide-react/dist/esm/shared/src/utils.js
var toKebabCase = (string) => string.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
var mergeClasses = (...classes) => classes.filter((className, index, array) => {
  return Boolean(className) && className.trim() !== "" && array.indexOf(className) === index;
}).join(" ").trim();

// node_modules/lucide-react/dist/esm/Icon.js
import { forwardRef, createElement } from "react";

// node_modules/lucide-react/dist/esm/defaultAttributes.js
var defaultAttributes = {
  xmlns: "http://www.w3.org/2000/svg",
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round"
};

// node_modules/lucide-react/dist/esm/Icon.js
var Icon = forwardRef(
  ({
    color = "currentColor",
    size = 24,
    strokeWidth = 2,
    absoluteStrokeWidth,
    className = "",
    children,
    iconNode,
    ...rest
  }, ref) => {
    return createElement(
      "svg",
      {
        ref,
        ...defaultAttributes,
        width: size,
        height: size,
        stroke: color,
        strokeWidth: absoluteStrokeWidth ? Number(strokeWidth) * 24 / Number(size) : strokeWidth,
        className: mergeClasses("lucide", className),
        ...rest
      },
      [
        ...iconNode.map(([tag, attrs]) => createElement(tag, attrs)),
        ...Array.isArray(children) ? children : [children]
      ]
    );
  }
);

// node_modules/lucide-react/dist/esm/createLucideIcon.js
var createLucideIcon = (iconName, iconNode) => {
  const Component = forwardRef2(
    ({ className, ...props }, ref) => createElement2(Icon, {
      ref,
      iconNode,
      className: mergeClasses(`lucide-${toKebabCase(iconName)}`, className),
      ...props
    })
  );
  Component.displayName = `${iconName}`;
  return Component;
};

// node_modules/lucide-react/dist/esm/icons/triangle-alert.js
var __iconNode = [
  [
    "path",
    {
      d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3",
      key: "wmoenq"
    }
  ],
  ["path", { d: "M12 9v4", key: "juzpu7" }],
  ["path", { d: "M12 17h.01", key: "p32p05" }]
];
var TriangleAlert = createLucideIcon("TriangleAlert", __iconNode);

// node_modules/lucide-react/dist/esm/icons/x.js
var __iconNode2 = [
  ["path", { d: "M18 6 6 18", key: "1bl5f8" }],
  ["path", { d: "m6 6 12 12", key: "d8bk6v" }]
];
var X = createLucideIcon("X", __iconNode2);

// src/components/estimator/foundation/foundationPreliminaryNotice.js
var PRELIMINARY_NOTICE_TEXT = "Preliminary estimating only - final engineering required";
function hasPreliminaryNotice(text) {
  return typeof text === "string" && text.includes(PRELIMINARY_NOTICE_TEXT);
}
function ensurePreliminaryNotice(notes) {
  if (notes === null || notes === void 0) return PRELIMINARY_NOTICE_TEXT;
  if (typeof notes !== "string") {
    throw new Error("Preliminary notice can only be applied to string notes.");
  }
  if (notes.trim() === "") return PRELIMINARY_NOTICE_TEXT;
  if (hasPreliminaryNotice(notes)) return notes;
  return `${PRELIMINARY_NOTICE_TEXT}

${notes}`;
}
function buildFoundationHandoffText(project, { notes = "" } = {}) {
  const lines = [PRELIMINARY_NOTICE_TEXT, ""];
  const name = project?.name ?? project?.project_name;
  if (name) lines.push(`Project: ${name}`);
  if (project?.updated_date) lines.push(`Saved revision: ${project.updated_date}`);
  const items = Array.isArray(project?.items) ? project.items.length : 0;
  const poles = Array.isArray(project?.poles) ? project.poles.length : 0;
  if (items || poles) lines.push(`Scope: ${items} foundation${items === 1 ? "" : "s"}${poles ? `, ${poles} pole${poles === 1 ? "" : "s"}` : ""}`);
  if (notes && notes.trim() !== "") lines.push("", "Notes:", notes.trim());
  return lines.join("\n");
}
function PreliminaryNotice({ text = PRELIMINARY_NOTICE_TEXT, dismissible = false, className = "" }) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return createElement3(
    "div",
    {
      role: "status",
      className: `flex items-center gap-2 rounded-sm border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] text-amber-900 ${className}`.trim()
    },
    createElement3(TriangleAlert, { className: "w-4 h-4 text-amber-600 flex-shrink-0", "aria-hidden": true }),
    createElement3("span", { className: "flex-1 font-medium" }, text),
    dismissible ? createElement3(
      "button",
      {
        type: "button",
        onClick: () => setDismissed(true),
        "aria-label": "Dismiss preliminary notice",
        className: "h-[22px] px-1.5 rounded-sm text-amber-700 hover:bg-amber-100"
      },
      createElement3(X, { className: "w-3.5 h-3.5", "aria-hidden": true })
    ) : null
  );
}
var foundationPreliminaryNotice_default = PreliminaryNotice;
export {
  PRELIMINARY_NOTICE_TEXT,
  PreliminaryNotice,
  buildFoundationHandoffText,
  foundationPreliminaryNotice_default as default,
  ensurePreliminaryNotice,
  hasPreliminaryNotice
};
/*! Bundled license information:

lucide-react/dist/esm/shared/src/utils.js:
lucide-react/dist/esm/defaultAttributes.js:
lucide-react/dist/esm/Icon.js:
lucide-react/dist/esm/createLucideIcon.js:
lucide-react/dist/esm/icons/triangle-alert.js:
lucide-react/dist/esm/icons/x.js:
lucide-react/dist/esm/lucide-react.js:
  (**
   * @license lucide-react v0.475.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)
*/
