"use client";

import { btn, Icon } from "@/components/ui";

/** Opens the browser's print dialog; "Save as PDF" there gives a report file. */
export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className={btn.secondary} title="Print the report, or save it as a PDF">
      <Icon name="printer" className="h-4 w-4" /> Print
    </button>
  );
}
