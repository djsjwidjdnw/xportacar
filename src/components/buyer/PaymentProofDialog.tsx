"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileUp, Paperclip, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader,
  DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { submitPaymentProofAction } from "@/app/(buyer)/auction/[id]/won/actions";
import { useTranslations } from "@/i18n/provider";

const MAX_FILES = 5;
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = /\.(pdf|png|jpe?g)$/i;

function fmtSize(b: number) {
  return b < 1024 * 1024 ? `${Math.round(b / 1024)} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * `disabled`: the order details on screen are not confirmed yet. Submitting
 * proof declares payment, which freezes the order (migration 045), so the
 * buyer confirms the order — and with it the invoice total — first.
 * `orderKey`: the order on screen (orderKey() of the stored invoice). The
 * server refuses with ORDER_CHANGED when the stored order is no longer that one
 * (changed meanwhile on another screen, such as the app).
 */
export function PaymentProofDialog({ invoiceId, orderKey, disabled = false }: { invoiceId: string; orderKey: string | null; disabled?: boolean }) {
  const t = useTranslations("proof");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // The order on screen when the dialog was opened: the page behind it can
  // refresh to a changed order (tab shown again) while the dialog covers it.
  const [openedKey, setOpenedKey] = useState<string | null>(null);
  const onOpenChange = (next: boolean) => {
    if (next) setOpenedKey(orderKey);
    setOpen(next);
  };
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const incoming = Array.from(list);
    const next: File[] = [...files];
    for (const f of incoming) {
      if (!ALLOWED.test(f.name)) { toast.err(t("unsupportedTitle"), t("unsupportedBody", { name: f.name })); continue; }
      if (f.size > MAX_BYTES) { toast.err(t("tooLargeTitle"), t("tooLargeBody", { name: f.name })); continue; }
      if (next.length >= MAX_FILES) { toast.err(t("tooManyTitle"), t("tooManyBody", { max: MAX_FILES })); break; }
      if (!next.some((e) => e.name === f.name && e.size === f.size)) next.push(f);
    }
    setFiles(next);
    if (inputRef.current) inputRef.current.value = "";
  };

  const removeFile = (i: number) => setFiles((arr) => arr.filter((_, idx) => idx !== i));

  const submit = () => {
    if (files.length === 0) { toast.err(t("attachTitle"), t("attachBody")); return; }
    startTransition(async () => {
      const fd = new FormData();
      fd.set("invoiceId", invoiceId);
      fd.set("note", note);
      if (openedKey) fd.set("orderKey", openedKey);
      for (const f of files) fd.append("files", f);
      const res = await submitPaymentProofAction(fd);
      if (!res.ok) {
        toast.err(t("failedTitle"), res.error ?? t("tryAgain"));
        // The order changed on another screen: close and show the stored order.
        if (res.code === "ORDER_CHANGED") { setOpen(false); router.refresh(); }
        return;
      }
      toast.ok(t("submittedTitle"), t("submittedBody"));
      setOpen(false);
      setFiles([]);
      setNote("");
      router.refresh();
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger disabled={disabled} render={
        <Button className="mt-4 h-11" disabled={disabled}>
          <CheckCircle2 className="size-4" />
          {t("open")}
        </Button>
      } />
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>
            {t("description", { max: MAX_FILES })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
            className="hidden"
            onChange={(e) => addFiles(e.currentTarget.files)}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-grey-300 bg-grey-50 px-4 py-6 text-sm text-grey-600 hover:border-brand-400 hover:bg-brand-50/40"
          >
            <FileUp className="size-6 text-brand-600" />
            <span className="font-semibold text-grey-800">{t("chooseFiles")}</span>
            <span className="text-xs">{t("fileRules", { max: MAX_FILES })}</span>
          </button>

          {files.length > 0 && (
            <ul className="space-y-1.5">
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-lg border border-grey-200 bg-white px-3 py-2 text-sm">
                  <Paperclip className="size-4 shrink-0 text-grey-400" />
                  <span className="min-w-0 flex-1 truncate text-grey-800">{f.name}</span>
                  <span className="shrink-0 text-xs text-grey-500">{fmtSize(f.size)}</span>
                  <button type="button" onClick={() => removeFile(i)} aria-label={t("remove")} className="shrink-0 text-grey-400 hover:text-error-600">
                    <X className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <label className="block text-sm">
            <span className="mb-1 block text-xs font-medium text-grey-700">{t("note")}</span>
            <Textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.currentTarget.value)}
              placeholder={t("notePlaceholder")}
            />
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>{t("cancel")}</Button>
          <Button onClick={submit} disabled={pending || files.length === 0}>
            {pending ? t("submitting") : t("submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
