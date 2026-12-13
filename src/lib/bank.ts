// The receivables account buyers wire to (provided by the client). Printed in
// the invoice e-mail; the invoice PDF carries the same details in its
// letterhead. Shown read-only on /admin/settings. Both accounts are listed so
// EU buyers can pay in EUR and UAE/regional buyers in AED.
export const BANK = {
  beneficiary: "Global Business Consultancy L.L.C FZ",
  bank: "WIO Bank, Etihad Airways Centre 5th Floor, Abu Dhabi, UAE",
  swift: "WIOBAEADXXX",
  ibanEur: "AE46 0860 0000 0977 0643 954",
  ibanAed: "AE94 0860 0000 0944 9287 910",
} as const;
