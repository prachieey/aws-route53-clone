"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { X } from "lucide-react";
import { useAuth } from "@/features/auth";
import { listHostedZones } from "@/features/hosted-zones";
import { listDnsRecords } from "@/features/dns-records";

export interface CloudShellDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  region?: string;
}

interface TerminalLine {
  id: string;
  kind: "banner" | "command" | "output" | "error";
  text: string;
}

const INITIAL_BANNER_LINES: TerminalLine[] = [
  {
    id: "banner-1",
    kind: "banner",
    text: "AWS CloudShell (Local Route 53 Sandbox — Region: us-east-1)",
  },
  {
    id: "banner-2",
    kind: "banner",
    text: 'Type "help" or "aws route53 list-hosted-zones" and press Enter.',
  },
];

export function CloudShellDrawer({
  isOpen,
  onClose,
  region = "us-east-1",
}: CloudShellDrawerProps) {
  const { user } = useAuth();
  const [lines, setLines] = useState<TerminalLine[]>(INITIAL_BANNER_LINES);
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState<number>(-1);
  const [isRunning, setIsRunning] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const username = (user?.full_name || "demo-admin")
    .toLowerCase()
    .replace(/\s+/g, "-");
  const promptPrefix = `[${username}@cloudshell ~]$`;

  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus();
    }
  }, [isOpen]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [lines, isOpen]);

  if (!isOpen) {
    return null;
  }

  const appendLines = (next: Omit<TerminalLine, "id">[]) => {
    const stamp = Date.now();
    setLines((prev) => [
      ...prev,
      ...next.map((item, idx) => ({ ...item, id: `${stamp}-${idx}-${Math.random()}` })),
    ]);
  };

  const runCommand = async (raw: string) => {
    const cmd = raw.trim();
    if (!cmd) {
      return;
    }

    setHistory((prev) => [...prev, cmd]);
    setHistoryIdx(-1);
    appendLines([{ kind: "command", text: `${promptPrefix} ${cmd}` }]);

    if (cmd === "clear") {
      setLines([]);
      return;
    }

    if (cmd === "exit") {
      onClose();
      return;
    }

    if (cmd === "help") {
      appendLines([
        {
          kind: "output",
          text: [
            "Available Route 53 sandbox commands:",
            "  aws route53 list-hosted-zones",
            "  aws route53 list-resource-record-sets --hosted-zone-id <ZONE_ID>",
            "  whoami",
            "  clear",
            "  exit",
          ].join("\n"),
        },
      ]);
      return;
    }

    if (cmd === "whoami") {
      appendLines([
        {
          kind: "output",
          text: user
            ? `${user.full_name} <${user.email}>`
            : "Unauthenticated session",
        },
      ]);
      return;
    }

    if (cmd === "aws route53 list-hosted-zones") {
      setIsRunning(true);
      try {
        const res = await listHostedZones({ page: 1, page_size: 50 });
        const payload = {
          HostedZones: res.items.map((z) => ({
            Id: `/hostedzone/${z.id}`,
            Name: `${z.name}.`,
            ResourceRecordSetCount: z.record_count,
            Config: {
              Comment: z.comment || "",
              PrivateZone: z.zone_type === "private",
            },
          })),
        };
        appendLines([{ kind: "output", text: JSON.stringify(payload, null, 2) }]);
      } catch (err: unknown) {
        appendLines([
          {
            kind: "error",
            text:
              err instanceof Error
                ? `Error: ${err.message}`
                : "Error: Unable to list hosted zones.",
          },
        ]);
      } finally {
        setIsRunning(false);
      }
      return;
    }

    const rrsetMatch = cmd.match(
      /^aws\s+route53\s+list-resource-record-sets\s+--hosted-zone-id\s+(\S+)$/
    );
    if (rrsetMatch && rrsetMatch[1]) {
      const zoneId = rrsetMatch[1].replace(/^\/hostedzone\//, "");
      setIsRunning(true);
      try {
        const res = await listDnsRecords(zoneId, { page: 1, page_size: 50 });
        const payload = {
          ResourceRecordSets: res.items.map((r) => ({
            Name: `${r.name}.`,
            Type: r.record_type,
            TTL: r.ttl,
            ResourceRecords: r.values.map((v) => ({ Value: v })),
          })),
        };
        appendLines([{ kind: "output", text: JSON.stringify(payload, null, 2) }]);
      } catch (err: unknown) {
        appendLines([
          {
            kind: "error",
            text:
              err instanceof Error
                ? `Error: ${err.message}`
                : `Error: Unable to list records for zone ${zoneId}.`,
          },
        ]);
      } finally {
        setIsRunning(false);
      }
      return;
    }

    appendLines([
      {
        kind: "error",
        text: `bash: ${cmd.split(/\s+/)[0]}: command not found. Type "help" for supported Route 53 commands.`,
      },
    ]);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isRunning) {
      return;
    }
    const value = input;
    setInput("");
    void runCommand(value);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowUp" && history.length > 0) {
      event.preventDefault();
      const nextIdx =
        historyIdx === -1 ? history.length - 1 : Math.max(0, historyIdx - 1);
      setHistoryIdx(nextIdx);
      setInput(history[nextIdx] ?? "");
    } else if (event.key === "ArrowDown" && historyIdx !== -1) {
      event.preventDefault();
      if (historyIdx >= history.length - 1) {
        setHistoryIdx(-1);
        setInput("");
      } else {
        const nextIdx = historyIdx + 1;
        setHistoryIdx(nextIdx);
        setInput(history[nextIdx] ?? "");
      }
    }
  };

  return (
    <section
      aria-label="AWS CloudShell"
      className="z-20 flex h-[220px] shrink-0 flex-col border-t border-[#30363d] bg-[#0b0e14] font-mono text-[12px] text-[#e6edf3]"
    >
      {/* CloudShell Header Bar */}
      <div className="flex h-[32px] shrink-0 items-center justify-between border-b border-[#21262d] bg-[#161b22] px-3.5">
        <div className="flex items-center gap-2">
          <span className="font-sans text-[12.5px] font-semibold text-white">
            CloudShell
          </span>
          <span className="border-b border-[#539fe5] text-[12px] font-medium text-[#79c0ff]">
            {region}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close CloudShell"
          className="rounded p-1 text-[#9ba7b6] hover:bg-[#21262d] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#539fe5]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Terminal Output + Prompt */}
      <div
        ref={scrollRef}
        onClick={() => inputRef.current?.focus()}
        className="flex-1 cursor-text overflow-y-auto px-3.5 py-2.5 leading-[18px]"
      >
        {lines.map((line) => (
          <pre
            key={line.id}
            className={`whitespace-pre-wrap break-words font-mono text-[12px] ${
              line.kind === "error"
                ? "text-[#ff7b72]"
                : line.kind === "command"
                  ? "text-[#79c0ff]"
                  : "text-[#d0d7de]"
            }`}
          >
            {line.text}
          </pre>
        ))}

        <form onSubmit={handleSubmit} className="mt-1 flex items-center gap-1.5">
          <label htmlFor="cloudshell-input" className="shrink-0 text-[#539fe5]">
            {promptPrefix}
          </label>
          <input
            ref={inputRef}
            id="cloudshell-input"
            type="text"
            value={input}
            disabled={isRunning}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type help or aws route53 list-hosted-zones"
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent font-mono text-[12px] text-[#e6edf3] placeholder:text-[#6e7681] focus:outline-none"
          />
        </form>
      </div>
    </section>
  );
}
