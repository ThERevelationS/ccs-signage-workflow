import { MoreHorizontal } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// ⋯ "More actions" menu for the estimate header — presentation-only move of
// the actions that used to be standalone icon buttons / step-3 buttons.
// Every handler, disabled condition and title is supplied by the caller
// unchanged (EstimateDetail); this component only decides placement/order.
export default function EstimateMoreMenu({
  onCopyLink,
  onDuplicate,
  duplicating = false,
  onMerge,            // hidden entirely when readOnly
  readOnly = false,
  onCopySections,
  onCopyBom,
  copyDisabled = false,
  copySectionsTitle,
  copyBomTitle,
  onWatch,            // hidden when watchVisible === false
  watchVisible = true,
  watchBusy = false,
  watchLabel,
  onCancel,           // hidden when cancelVisible === false
  cancelVisible = true,
  cancelDisabled = false,
  cancelTitle,
  onTrash,            // hidden when trashVisible === false
  trashVisible = true,
  trashDisabled = false,
  trashing = false,
  trashTitle,
  workOrderLinked = false,
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button"
          aria-label="More actions"
          title="More actions"
          className="w-9 h-9 border border-gray-200 rounded flex items-center justify-center text-gray-500 hover:bg-gray-50"
        >
          <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuItem onSelect={onCopyLink}>Copy estimate link</DropdownMenuItem>
        {onDuplicate && (
          <DropdownMenuItem onSelect={onDuplicate} disabled={duplicating}
            title="Duplicate this estimate as a new draft">
            Duplicate this estimate as a new draft
          </DropdownMenuItem>
        )}
        {onMerge && !readOnly && (
          <DropdownMenuItem onSelect={onMerge} title="Merge another draft estimate into this one">
            Merge another estimate…
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={onCopySections} disabled={copyDisabled} title={copySectionsTitle}>
          Copy products from another estimate…
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onCopyBom} disabled={copyDisabled} title={copyBomTitle}>
          Copy BOM from another estimate…
        </DropdownMenuItem>
        {watchVisible && onWatch && (
          <DropdownMenuItem onSelect={onWatch} disabled={watchBusy}>
            {watchLabel}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        {cancelVisible && onCancel && (
          <DropdownMenuItem onSelect={onCancel} disabled={cancelDisabled} title={cancelTitle}>
            Cancel estimate
          </DropdownMenuItem>
        )}
        {trashVisible && onTrash && (
          <DropdownMenuItem onSelect={onTrash} disabled={trashDisabled} title={trashTitle}
            className="text-red-700 focus:text-red-700">
            {trashing ? "Moving to Trash…" : "Move to Trash"}
          </DropdownMenuItem>
        )}
        {workOrderLinked && (
          <DropdownMenuItem disabled
            title="This estimate has already been converted. Cancel or close the linked job in the workflow so the production record is not left active while its source estimate is cancelled.">
            Cancellation is managed from the Work Order
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
