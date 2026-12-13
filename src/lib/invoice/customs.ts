// English customs/VAT notice printed on the invoice PDF (invoices are issued in
// English). The on-screen notice is the translated `shipping.customsDisclaimer`
// (src/components/shared/CustomsDisclaimer.tsx). Kept out of that client module
// so server code (pdf.ts) imports a real string, not a client reference.
export const CUSTOMS_DISCLAIMER_TEXT =
  "All import costs including customs duties and VAT are the responsibility of the buyer and are not included in our fees or shipping costs.";
