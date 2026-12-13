import Link from "next/link";
import { ChevronRight, ShieldCheck } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { KycReviewActions, type KycReviewDoc } from "@/components/admin/KycReviewActions";
import { createClient } from "@/lib/supabase/server";
import { signKycDoc } from "@/lib/kyc/signDocs";
import { formatRelativeTime } from "@/lib/utils";
import type { KycStatus } from "@/types";

export const metadata = { title: "KYC review · Admin" };

type SubmissionRow = {
  id: string;
  user_id: string;
  document_type: string;
  id_subtype: string | null;
  file_url: string;
  status: string;
  created_at: string;
  user: {
    id: string;
    full_name: string | null;
    company_name: string | null;
    email: string | null;
    country: string | null;
    phone: string | null;
    kyc_status: KycStatus;
    kyc_is_business: boolean | null;
    created_at: string;
  } | null;
};

type Buyer = {
  userId: string;
  name: string;
  fullName: string;
  email: string;
  phone: string;
  country: string;
  isBusiness: boolean;
  status: KycStatus;
  submittedAt: string;
  registeredAt: string;
  docs: KycReviewDoc[];
};

export default async function AdminKycPage() {
  const supabase = await createClient();
  const { data: rowsRaw } = await supabase
    .from("kyc_submissions")
    .select(`
      id, user_id, document_type, id_subtype, file_url, status, created_at,
      user:profiles!user_id (id, full_name, company_name, email, country, phone, kyc_status, kyc_is_business, created_at)
    `)
    .order("created_at", { ascending: false });
  const rows = (rowsRaw ?? []) as unknown as SubmissionRow[];

  // Sign every document URL up front (private bucket → short-lived signed URLs).
  const signed = await Promise.all(rows.map((r) => signKycDoc(r.file_url)));

  // Group submissions per buyer.
  const byUser = new Map<string, Buyer>();
  rows.forEach((r, i) => {
    if (!r.user) return;
    const existing = byUser.get(r.user_id);
    const doc: KycReviewDoc = {
      documentType: r.document_type,
      idSubtype: r.id_subtype,
      url: signed[i],
      status: r.status,
    };
    if (existing) {
      existing.docs.push(doc);
    } else {
      byUser.set(r.user_id, {
        userId: r.user_id,
        name: r.user.company_name ?? r.user.full_name ?? "—",
        fullName: r.user.full_name ?? "",
        email: r.user.email ?? "",
        phone: r.user.phone ?? "",
        country: r.user.country ?? "",
        isBusiness: !!r.user.kyc_is_business,
        status: r.user.kyc_status,
        submittedAt: r.created_at,
        registeredAt: r.user.created_at,
        docs: [doc],
      });
    }
  });

  // "Awaiting review" = has at least one pending document. This matches the
  // sidebar badge (distinct users with a pending submission) exactly.
  const hasPending = (b: Buyer) => b.docs.some((d) => d.status === "pending");
  const buyers = [...byUser.values()].sort((a, b) => {
    const ap = hasPending(a), bp = hasPending(b);
    if (ap !== bp) return ap ? -1 : 1;
    return b.submittedAt.localeCompare(a.submittedAt);
  });
  const pendingCount = buyers.filter(hasPending).length;

  // KYC kept after account deletion (migration 041): 5 years, admin-only (RLS),
  // then purged automatically by purge-kyc-retention.
  const { data: retainedRaw } = await supabase
    .from("kyc_retained")
    .select("id, former_user_id, former_email, former_name, kyc_status, submissions, account_deleted_at, purge_after")
    .order("account_deleted_at", { ascending: false });
  type RetainedRow = {
    id: string; former_user_id: string; former_email: string | null; former_name: string | null;
    kyc_status: string | null; submissions: { file_url?: string | null; document_type?: string | null }[] | null;
    account_deleted_at: string; purge_after: string;
  };
  const retained = await Promise.all(((retainedRaw ?? []) as RetainedRow[]).map(async (r) => ({
    ...r,
    files: await Promise.all((r.submissions ?? []).map(async (s, i) => ({
      label: s.document_type ? s.document_type.replace(/_/g, " ") : `file ${i + 1}`,
      url: await signKycDoc(s.file_url ?? null),
    }))),
  })));
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  return (
    <div className="px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-grey-900">KYC review</h1>
          <p className="mt-1 text-grey-600">
            {pendingCount} pending · {buyers.length} total
          </p>
        </div>
        <Link
          href="/admin/dashboard"
          className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-800"
        >
          Dashboard <ChevronRight className="size-4" />
        </Link>
      </header>

      {buyers.length === 0 ? (
        <div className="grid place-items-center rounded-2xl border border-dashed border-grey-300 bg-white p-16 text-center">
          <ShieldCheck className="mb-3 size-8 text-grey-400" />
          <p className="font-semibold text-grey-900">No KYC submissions yet.</p>
        </div>
      ) : (
        <div className="rounded-2xl border border-grey-200 bg-white shadow-xs">
          <Table>
            <TableHeader>
              <TableRow className="bg-grey-50/60 [&>th]:px-5 [&>th]:py-3 [&>th]:text-xs [&>th]:font-semibold [&>th]:uppercase [&>th]:tracking-wide [&>th]:text-grey-500">
                <TableHead>Buyer</TableHead>
                <TableHead className="hidden lg:table-cell">Type</TableHead>
                <TableHead className="hidden xl:table-cell">Documents</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden lg:table-cell">Submitted</TableHead>
                <TableHead className="text-right">Review</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {buyers.map((b) => (
                <TableRow key={b.userId} className="[&>td]:px-5 [&>td]:py-3.5">
                  <TableCell>
                    <p className="max-w-[220px] truncate font-medium text-grey-900">{b.name}</p>
                    <p className="max-w-[220px] truncate text-[11px] text-grey-500">
                      {b.email}{b.country ? ` · ${b.country}` : ""}
                    </p>
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    <Badge variant="outline" className="border-grey-200 text-grey-600">
                      {b.isBusiness ? "Business" : "Individual"}
                    </Badge>
                  </TableCell>
                  <TableCell className="hidden text-xs text-grey-500 xl:table-cell">
                    {b.docs.length} file{b.docs.length === 1 ? "" : "s"}
                  </TableCell>
                  <TableCell>
                    <Badge className={b.status === "verified"
                      ? "bg-success-50 text-success-700 ring-1 ring-success-100"
                      : b.status === "rejected"
                      ? "bg-error-50 text-error-700 ring-1 ring-error-100"
                      : "bg-warning-50 text-warning-700 ring-1 ring-warning-100"}>
                      {b.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="hidden text-xs text-grey-500 lg:table-cell">
                    {formatRelativeTime(b.submittedAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <KycReviewActions
                      userId={b.userId}
                      buyerName={b.name}
                      fullName={b.fullName}
                      email={b.email}
                      phone={b.phone}
                      country={b.country}
                      registeredAt={b.registeredAt}
                      isBusiness={b.isBusiness}
                      status={b.status}
                      docs={b.docs}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <section className="mt-10">
        <h2 className="text-lg font-bold text-grey-900">Kept after account deletion</h2>
        <p className="mt-1 text-sm text-grey-600">
          KYC documents and verification records of deleted accounts: kept for 5 years after deletion,
          visible to admins only, then deleted automatically.
        </p>
        {retained.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-grey-200 p-6 text-center text-sm text-grey-500">None.</p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-xl border border-grey-200 bg-white">
            <Table>
              <TableHeader>
                <TableRow className="[&>th]:px-5">
                  <TableHead>Former account</TableHead>
                  <TableHead>KYC status</TableHead>
                  <TableHead>Deleted</TableHead>
                  <TableHead>Deleted automatically</TableHead>
                  <TableHead>Documents</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {retained.map((r) => (
                  <TableRow key={r.id} className="[&>td]:px-5 [&>td]:py-3">
                    <TableCell>
                      <p className="font-medium text-grey-900">{r.former_name || r.former_email || "—"}</p>
                      <p className="text-xs text-grey-500">{r.former_name && r.former_email ? r.former_email : r.former_user_id.slice(0, 8)}</p>
                    </TableCell>
                    <TableCell className="text-sm text-grey-700">{r.kyc_status ?? "—"}</TableCell>
                    <TableCell className="text-sm text-grey-700">{day(r.account_deleted_at)}</TableCell>
                    <TableCell className="text-sm text-grey-700">{day(r.purge_after)}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-2">
                        {r.files.map((f, i) => f.url ? (
                          <a key={i} href={f.url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-brand-700 hover:underline">{f.label}</a>
                        ) : (
                          <span key={i} className="text-sm text-grey-400">{f.label} (missing)</span>
                        ))}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
