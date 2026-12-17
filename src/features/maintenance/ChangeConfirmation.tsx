import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export type ChangePrompt = {
  title: string;
  description: string;
  details?: string[];
  confirm: string;
  destructive?: boolean;
  run: () => Promise<void>;
};

export function ChangeConfirmation({ prompt, busy, onClose }: {
  prompt: ChangePrompt | null;
  busy: boolean;
  onClose: () => void;
}) {
  return <AlertDialog open={!!prompt} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <AlertDialogContent dir="rtl" className="max-h-[90vh] w-[calc(100%-2rem)] overflow-y-auto rounded-xl">
      <AlertDialogHeader className="sm:text-right">
        <AlertDialogTitle>{prompt?.title}</AlertDialogTitle>
        <AlertDialogDescription className="break-words leading-7">{prompt?.description}</AlertDialogDescription>
      </AlertDialogHeader>
      {prompt?.details?.length > 0 && <ul className="space-y-2 rounded-lg bg-secondary/50 p-3 text-sm">
        {prompt.details.map((detail) => <li key={detail} className="whitespace-pre-wrap break-words">{detail}</li>)}
      </ul>}
      <AlertDialogFooter className="gap-2 sm:space-x-0">
        <AlertDialogCancel disabled={busy}>إلغاء</AlertDialogCancel>
        <Button variant={prompt?.destructive ? "destructive" : "default"} disabled={busy}
          onClick={async () => {
            if (!prompt || busy) return;
            try { await prompt.run(); }
            finally { onClose(); }
          }}>
          {busy ? "جارٍ التنفيذ…" : prompt?.confirm}
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
