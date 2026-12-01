import { Label } from "@/components/ui/label";
import { useEstimatorMode } from "./useEstimatorMode";
import { getFieldHelp } from "./fieldHelp";
import FieldHelp from "./FieldHelpTip";

// X1-02 — Guided-mode label swap. `FieldLabelText` renders the plain-language
// label + ⓘ popover + a "default" badge inside any label-style slot; Pro mode
// (and unknown ids) render `children` unchanged.
//
// - Builders using <Label>: swap `<Label>X</Label>` for
//   `<FieldLabel id="mod.field" value={v} defaultValue={d}>X</FieldLabel>`.
// - Builders with custom Field/Picker components that take a `label` prop:
//   pass `label={<FieldLabelText id="mod.field" ...>X</FieldLabelText>}`.

const sameValue = (a, b) => {
  if (a == null && b == null) return true;
  if (a == null || b == null) return false;
  return String(a) === String(b);
};

export function FieldLabelText({ id, children, value, defaultValue }) {
  const { isGuided } = useEstimatorMode();
  const help = getFieldHelp(id);
  if (!isGuided || !help) return <>{children}</>;
  const showDefault =
    help.safeDefault === true && defaultValue !== undefined && sameValue(value, defaultValue);
  return (
    <span className="inline-flex items-center gap-1">
      <span>{help.plain}</span>
      <FieldHelp id={id} />
      {showDefault && (
        <span className="rounded bg-emerald-50 px-1 py-px text-[9px] font-semibold text-emerald-700 border border-emerald-200">
          default
        </span>
      )}
    </span>
  );
}

export default function FieldLabel({ id, children, value, defaultValue, className, ...rest }) {
  return (
    <Label className={className} {...rest}>
      <FieldLabelText id={id} value={value} defaultValue={defaultValue}>
        {children}
      </FieldLabelText>
    </Label>
  );
}
