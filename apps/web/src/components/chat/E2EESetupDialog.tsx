import { useState } from "react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Copy01Icon,
  Key01Icon,
  LockIcon,
  Shield01Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { generateRecoveryPassphrase } from "@/lib/e2ee";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";

function HIcon({
  icon,
  size = 14,
  className,
}: {
  icon: IconSvgElement;
  size?: number;
  className?: string;
}) {
  return <HugeiconsIcon icon={icon} size={size} strokeWidth={1.65} className={className} />;
}

export type E2EEDialogMode = "enable" | "backup" | "unlock" | "reset" | null;

export function E2EESetupDialog({
  mode,
  hasBackup,
  onClose,
  onEnable,
  onSaveBackup,
  onUnlock,
  onReset,
}: {
  mode: E2EEDialogMode;
  hasBackup: boolean;
  onClose: () => void;
  onEnable: () => Promise<unknown>;
  onSaveBackup: (passphrase: string) => Promise<void>;
  onUnlock: (passphrase: string) => Promise<unknown>;
  onReset: () => Promise<unknown>;
}) {
  const [passphrase, setPassphrase] = useState("");
  const [confirmPass, setConfirmPass] = useState("");
  const [busy, setBusy] = useState(false);

  const resetForm = () => {
    setPassphrase("");
    setConfirmPass("");
  };

  const handleClose = () => {
    if (busy) return;
    resetForm();
    onClose();
  };

  const handleGenerate = () => {
    const generated = generateRecoveryPassphrase();
    setPassphrase(generated);
    setConfirmPass(generated);
    navigator.clipboard.writeText(generated).catch(() => {});
    toast.success("Recovery key generated and copied — save it somewhere safe");
  };

  const handleDownloadKey = () => {
    if (!passphrase) return;
    const blob = new Blob(
      [
        `Docket End-to-End Encryption Recovery Key\n`,
        `Created: ${new Date().toISOString()}\n\n`,
        `Recovery key:\n${passphrase}\n\n`,
        `Keep this file private and offline. Docket never stores this key and cannot reset it.\n`,
      ],
      { type: "text/plain;charset=utf-8" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "taskly-e2ee-recovery-key.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "enable") {
        await onEnable();
        if (passphrase.trim().length >= 12) {
          if (passphrase.trim() !== confirmPass.trim()) {
            throw new Error("Recovery passphrases do not match");
          }
          await onSaveBackup(passphrase.trim());
          toast.success("Encryption enabled and recovery backup saved");
        } else {
          toast.success("Encryption enabled on this device");
        }
      } else if (mode === "backup") {
        if (passphrase.trim().length < 12) {
          throw new Error("Use at least 12 characters for your recovery passphrase");
        }
        if (passphrase.trim() !== confirmPass.trim()) {
          throw new Error("Recovery passphrases do not match");
        }
        await onSaveBackup(passphrase.trim());
        toast.success("Zero-knowledge recovery backup saved");
      } else if (mode === "unlock") {
        if (!passphrase.trim()) throw new Error("Enter your recovery passphrase");
        await onUnlock(passphrase.trim());
        toast.success("Encrypted messages unlocked on this device");
      } else if (mode === "reset") {
        await onReset();
        toast.success("New encryption key generated for this device");
      }
      resetForm();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Operation failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={Boolean(mode)}
      onOpenChange={(open) => {
        if (!open) handleClose();
      }}
    >
      <DialogContent className="max-w-md border-[#e5e7eb] shadow-none dark:border-[#27272c] dark:bg-[#111114]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[16px]">
            <HIcon
              icon={mode === "unlock" ? Key01Icon : mode === "reset" ? Shield01Icon : LockIcon}
              size={16}
              className="text-[#0b6ef6]"
            />
            {mode === "enable"
              ? "Enable end-to-end encryption"
              : mode === "backup"
              ? hasBackup
                ? "Update recovery backup"
                : "Set up recovery passphrase"
              : mode === "unlock"
              ? "Unlock encrypted messages"
              : "Reset device encryption key"}
          </DialogTitle>
          <DialogDescription className="text-[12.5px]">
            {mode === "enable"
              ? "Generates an ECDH P-256 keypair inside your browser. Optionally add a recovery passphrase so you can unlock history on another device."
              : mode === "backup"
              ? "Your private key is wrapped in the browser with PBKDF2-SHA256 (600,000 iterations) + AES-256-GCM before upload. Docket never sees your passphrase."
              : mode === "unlock"
              ? "Enter your recovery passphrase to decrypt and restore your identity key on this browser."
              : "Replaces your account's public key with a brand-new key. Messages encrypted with your old key will no longer be readable."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3">
          {(mode === "enable" || mode === "backup") && (
            <>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="e2ee-pass">
                    Recovery passphrase {mode === "enable" ? "(recommended, min 12 chars)" : "(min 12 chars)"}
                  </Label>
                  <button
                    type="button"
                    onClick={handleGenerate}
                    className="text-[11px] font-medium text-[#0b6ef6] hover:underline"
                  >
                    Generate key
                  </button>
                </div>
                <Input
                  id="e2ee-pass"
                  type="text"
                  autoComplete="new-password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Enter a strong passphrase or generate one"
                  required={mode === "backup"}
                  className="h-9 font-mono text-[12px]"
                />
              </div>

              {(mode === "backup" || passphrase.length > 0) && (
                <div className="space-y-1.5">
                  <Label htmlFor="e2ee-pass-confirm">Confirm passphrase</Label>
                  <Input
                    id="e2ee-pass-confirm"
                    type="text"
                    autoComplete="new-password"
                    value={confirmPass}
                    onChange={(e) => setConfirmPass(e.target.value)}
                    placeholder="Re-enter recovery passphrase"
                    required={mode === "backup" || passphrase.length > 0}
                    className="h-9 font-mono text-[12px]"
                  />
                </div>
              )}

              {passphrase.length >= 12 && (
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(passphrase).catch(() => {});
                      toast.success("Copied recovery key");
                    }}
                    className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-[#e5e7eb] px-2.5 text-[11.5px] font-medium text-[#374151] hover:bg-[#f2f3f5] dark:border-[#27272c] dark:text-[#d4d4d8]"
                  >
                    <HIcon icon={Copy01Icon} size={12} /> Copy
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadKey}
                    className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-[#e5e7eb] px-2.5 text-[11.5px] font-medium text-[#374151] hover:bg-[#f2f3f5] dark:border-[#27272c] dark:text-[#d4d4d8]"
                  >
                    Save .txt
                  </button>
                </div>
              )}
            </>
          )}

          {mode === "unlock" && (
            <div className="space-y-1.5">
              <Label htmlFor="e2ee-unlock">Recovery passphrase</Label>
              <Input
                id="e2ee-unlock"
                autoFocus
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Enter your recovery passphrase or key"
                required
                className="h-9 font-mono text-[12.5px]"
              />
            </div>
          )}

          {mode === "reset" && (
            <div className="rounded-[10px] border border-rose-200 bg-rose-50/70 px-3 py-2.5 text-[12px] text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300">
              Only reset your key if you lost both your original browser and your recovery passphrase. Past encrypted messages cannot be recovered afterward.
            </div>
          )}

          <DialogFooter className="pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={handleClose}
              className="h-8 rounded-[8px] border border-[#e5e7eb] px-3 text-[12.5px] font-medium text-[#374151] dark:border-[#27272c] dark:text-[#d4d4d8]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className={
                mode === "reset"
                  ? "h-8 rounded-[8px] bg-rose-600 px-3.5 text-[12.5px] font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                  : "h-8 rounded-[8px] bg-[#0b6ef6] px-3.5 text-[12.5px] font-medium text-white hover:bg-[#095bd1] disabled:opacity-50"
              }
            >
              {busy
                ? "Working..."
                : mode === "enable"
                ? "Enable encryption"
                : mode === "backup"
                ? "Save backup"
                : mode === "unlock"
                ? "Unlock"
                : "Reset key"}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
