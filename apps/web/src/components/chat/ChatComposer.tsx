import { useEffect, useRef, useState } from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Attachment01Icon,
  Cancel01Icon,
  Image01Icon,
  Link01Icon,
  Mic01Icon,
  MicOff01Icon,
  PlusSignIcon,
  SentIcon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

function HIcon({
  icon,
  size = 15,
  className,
}: {
  icon: IconSvgElement;
  size?: number;
  className?: string;
}) {
  return <HugeiconsIcon icon={icon} size={size} strokeWidth={1.7} className={className} />;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function ChatComposer({
  value,
  onChange,
  onSubmit,
  placeholder,
  disabled = false,
  floating = false,
  replyTo,
  onCancelReply,
  children,
}: {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  placeholder: string;
  disabled?: boolean;
  floating?: boolean;
  replyTo?: { authorName: string; body: string } | null;
  onCancelReply?: () => void;
  children?: React.ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [value]);

  const handlePickedFile = (file: File | undefined, kind: "Image" | "File") => {
    if (!file) return;
    const token = `[${kind}: ${file.name}]`;
    onChange(value ? `${value} ${token}` : token);
    toast.info(`Attached reference for "${file.name}" (cloud binary upload coming with S3/R2)`);
  };

  const handleInsertLink = () => {
    setMenuOpen(false);
    const url = window.prompt("Paste link URL (https://...)");
    if (!url || !url.trim()) return;
    const clean = url.trim();
    onChange(value ? `${value} ${clean}` : clean);
  };

  const toggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      toast.error("Voice-to-text is not supported in this browser (try Chrome or Edge)");
      return;
    }
    const rec = new Ctor();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.continuous = false;
    const baseText = value;
    rec.onresult = (ev) => {
      const parts: string[] = [];
      for (let i = 0; i < ev.results.length; i++) {
        parts.push(ev.results[i][0].transcript);
      }
      const spoken = parts.join(" ").trim();
      if (spoken) {
        onChange(baseText ? `${baseText} ${spoken}` : spoken);
      }
    };
    rec.onerror = () => {
      setListening(false);
      toast.error("Microphone permission denied or voice capture failed");
    };
    rec.onend = () => {
      setListening(false);
    };
    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  return (
    <div
      className={cn(
        "shrink-0 px-3 pb-3 pt-2",
        floating
          ? "pointer-events-none absolute inset-x-0 bottom-0 z-20"
          : "relative"
      )}
    >
      <div className={cn(floating && "pointer-events-auto")}>
      {children}

      {replyTo && (
        <div className="mb-1.5 flex items-center justify-between gap-2 rounded-[12px] border border-[#e5e7eb] border-l-2 border-l-[#0b6ef6] bg-white px-3 py-1.5 text-[12px] dark:border-[#2a2a32] dark:border-l-[#0b6ef6] dark:bg-[#1a1a22]">
          <div className="min-w-0">
            <p className="font-medium text-[#0f172a] dark:text-white">
              Replying to {replyTo.authorName}
            </p>
            <p className="truncate text-[11.5px] text-[#71717a] dark:text-[#a1a1aa]">
              {replyTo.body}
            </p>
          </div>
          {onCancelReply && (
            <button
              type="button"
              onClick={onCancelReply}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#71717a] hover:bg-[#e5e7eb] dark:hover:bg-[#27272c]"
            >
              <HIcon icon={Cancel01Icon} size={13} />
            </button>
          )}
        </div>
      )}

      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          handlePickedFile(e.target.files?.[0], "Image");
          e.target.value = "";
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          handlePickedFile(e.target.files?.[0], "File");
          e.target.value = "";
        }}
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!value.trim() || disabled) return;
          onSubmit();
        }}
        className={cn(
          "flex min-h-[44px] items-end gap-1 rounded-[22px] border border-[#e2e5ea] px-1.5 py-1.5 transition focus-within:border-[#a1a1aa] dark:border-[#2d2d36] dark:focus-within:border-[#52525b]",
          floating
            ? "bg-white dark:bg-[#1c1c22]"
            : "bg-[#fafafa] focus-within:bg-white dark:bg-[#17171b] dark:focus-within:bg-[#141418]"
        )}
      >
        {/* Left + button inside input pill */}
        <PopoverPrimitive.Root open={menuOpen} onOpenChange={setMenuOpen}>
          <PopoverPrimitive.Trigger asChild>
            <button
              type="button"
              aria-label="Attach media or file"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#52525b] transition hover:bg-[#e9eaee] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#25252d] dark:hover:text-white"
            >
              <HIcon icon={PlusSignIcon} size={16} />
            </button>
          </PopoverPrimitive.Trigger>
          <PopoverPrimitive.Portal>
            <PopoverPrimitive.Content
              side="top"
              align="start"
              sideOffset={8}
              className="z-50 w-44 rounded-[12px] border border-[#e5e7eb] bg-white p-1.5 shadow-none dark:border-[#27272c] dark:bg-[#141418]"
            >
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  imageInputRef.current?.click();
                }}
                className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-left text-[12.5px] text-[#374151] transition hover:bg-[#f2f3f5] dark:text-[#e4e4e7] dark:hover:bg-[#1f1f26]"
              >
                <HIcon icon={Image01Icon} size={14} className="text-[#71717a]" />
                Photo / image
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  fileInputRef.current?.click();
                }}
                className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-left text-[12.5px] text-[#374151] transition hover:bg-[#f2f3f5] dark:text-[#e4e4e7] dark:hover:bg-[#1f1f26]"
              >
                <HIcon icon={Attachment01Icon} size={14} className="text-[#71717a]" />
                File / document
              </button>
              <button
                type="button"
                onClick={handleInsertLink}
                className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-left text-[12.5px] text-[#374151] transition hover:bg-[#f2f3f5] dark:text-[#e4e4e7] dark:hover:bg-[#1f1f26]"
              >
                <HIcon icon={Link01Icon} size={14} className="text-[#71717a]" />
                Insert link
              </button>
            </PopoverPrimitive.Content>
          </PopoverPrimitive.Portal>
        </PopoverPrimitive.Root>

        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (value.trim() && !disabled) onSubmit();
            }
          }}
          placeholder={listening ? "Listening... speak now" : placeholder}
          className="max-h-[140px] min-h-[30px] min-w-0 flex-1 resize-none bg-transparent px-1 py-1.5 text-[13px] leading-[1.4] text-[#0f172a] outline-none placeholder:text-[#9ca3af] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden dark:text-white"
        />

        {/* Voice-to-text Mic button inside pill */}
        <button
          type="button"
          onClick={toggleVoice}
          title={listening ? "Stop listening" : "Voice to text"}
          aria-label={listening ? "Stop voice input" : "Start voice input"}
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition",
            listening
              ? "animate-pulse bg-rose-500 text-white"
              : "text-[#52525b] hover:bg-[#e9eaee] hover:text-[#0f172a] dark:text-[#a1a1aa] dark:hover:bg-[#25252d] dark:hover:text-white"
          )}
        >
          <HIcon icon={listening ? MicOff01Icon : Mic01Icon} size={15} />
        </button>

        {/* Send button inside pill */}
        <button
          type="submit"
          disabled={!value.trim() || disabled}
          aria-label="Send message"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0b6ef6] text-white transition hover:bg-[#095bd1] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <HIcon icon={SentIcon} size={14} />
        </button>
      </form>
      </div>
    </div>
  );
}
