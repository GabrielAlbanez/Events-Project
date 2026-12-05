"use client";

import { Printer, RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Opens the browser print dialog; "Salvar como PDF" is one of its destinations. Hidden on paper. */
export function PrintReportButton() {
  return (
    <Button type="button" variant="cta" className="min-h-11 w-full sm:w-auto print:hidden" onClick={() => window.print()}>
      <Printer aria-hidden="true" />Imprimir ou salvar PDF
    </Button>
  );
}

/** Reloads the page to read the numbers again (full reload, no cached server render). */
export function ReloadReportButton() {
  return (
    <Button type="button" variant="outline" className="min-h-11 print:hidden" onClick={() => window.location.reload()}>
      <RefreshCcw aria-hidden="true" />Tentar novamente
    </Button>
  );
}
