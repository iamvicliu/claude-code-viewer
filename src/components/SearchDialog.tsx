import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  BookmarkIcon,
  Loader2Icon,
  MessageSquareIcon,
  SearchIcon,
} from "lucide-react";
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useConfig } from "../app/hooks/useConfig";
import { searchQuery } from "../lib/api/queries";
import { formatLocaleDate } from "../lib/date/formatLocaleDate";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";

type TextSegment = { text: string; highlight: boolean; key: string };

/** Split `text` by `query` (case-insensitive) into segments for highlighting. */
function splitHighlight(text: string, query: string): TextSegment[] {
  if (!query.trim()) return [{ text, highlight: false, key: "0" }];
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${escaped})`, "gi"));
  return parts.map((part, i) => ({
    text: part,
    highlight: part.toLowerCase() === query.toLowerCase(),
    key: `${i}:${part}`,
  }));
}

/** Render text with matched query terms highlighted. */
function HighlightedText({ text, query }: { text: string; query: string }) {
  const segments = splitHighlight(text, query);
  return (
    <>
      {segments.map((seg) =>
        seg.highlight ? (
          <mark
            key={seg.key}
            className="bg-yellow-200 dark:bg-yellow-500/40 text-foreground rounded-sm px-0.5"
          >
            {seg.text}
          </mark>
        ) : (
          <span key={seg.key}>{seg.text}</span>
        ),
      )}
    </>
  );
}

type SearchDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId?: string;
};

export function SearchDialog({
  open,
  onOpenChange,
  projectId,
}: SearchDialogProps) {
  const { config } = useConfig();
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const navigate = useNavigate();

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  // Reset state when dialog opens/closes
  useEffect(() => {
    if (open) {
      setQuery("");
      setDebouncedQuery("");
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  const { data, isLoading } = useQuery({
    ...searchQuery(debouncedQuery, { projectId }),
    enabled: debouncedQuery.length >= 2,
  });

  const rawResults = data?.results ?? [];

  // Title matches always come before content matches
  const results = useMemo(
    () => [
      ...rawResults.filter((r) => r.type === "title"),
      ...rawResults.filter((r) => r.type !== "title"),
    ],
    [rawResults],
  );

  // Reset selection when query changes
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional re-run on query change
  useEffect(() => {
    setSelectedIndex(0);
  }, [debouncedQuery]);

  // Scroll selected item into view
  useEffect(() => {
    resultRefs.current[selectedIndex]?.scrollIntoView({
      block: "nearest",
      behavior: "smooth",
    });
  }, [selectedIndex]);

  const handleSelect = useCallback(
    (result: (typeof results)[number]) => {
      onOpenChange(false);
      navigate({
        to: "/projects/$projectId/session",
        params: { projectId: result.projectId },
        search: (prev) => ({ ...prev, sessionId: result.sessionId }),
      });
    },
    [navigate, onOpenChange],
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (results.length === 0) return;

      switch (e.key) {
        case "ArrowDown":
          e.preventDefault();
          setSelectedIndex((i) => Math.min(i + 1, results.length - 1));
          break;
        case "ArrowUp":
          e.preventDefault();
          setSelectedIndex((i) => Math.max(i - 1, 0));
          break;
        case "Enter":
          e.preventDefault();
          if (results[selectedIndex]) {
            handleSelect(results[selectedIndex]);
          }
          break;
      }
    },
    [results, selectedIndex, handleSelect],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-2xl p-0 gap-0 overflow-hidden"
        showCloseButton={false}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>Search conversations</DialogTitle>
        </DialogHeader>

        <div className="flex items-center border-b px-3">
          <SearchIcon className="size-4 shrink-0 opacity-50" />
          <Input
            ref={inputRef}
            placeholder={
              projectId ? "Search this project..." : "Search all projects..."
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            className="border-0 focus-visible:ring-0 focus-visible:ring-offset-0 shadow-none"
          />
          {isLoading && (
            <Loader2Icon className="size-4 shrink-0 opacity-50 animate-spin" />
          )}
        </div>

        <div className="max-h-[400px] overflow-y-auto">
          {debouncedQuery.length < 2 ? (
            <div className="p-4 text-center text-sm text-muted-foreground">
              Type at least 2 characters to search
            </div>
          ) : results.length === 0 && !isLoading ? (
            <div className="p-4 text-center text-sm text-muted-foreground">
              No results found
            </div>
          ) : (
            <div className="p-2">
              {results.map((result, index) => (
                <button
                  key={`${result.sessionId}-${result.conversationIndex}`}
                  ref={(el) => {
                    resultRefs.current[index] = el;
                  }}
                  type="button"
                  className={`w-full text-left p-3 rounded-md cursor-pointer transition-colors ${
                    index === selectedIndex
                      ? "bg-accent text-accent-foreground"
                      : "hover:bg-accent/50"
                  }`}
                  onClick={() => handleSelect(result)}
                  onMouseEnter={() => setSelectedIndex(index)}
                >
                  <div className="flex items-start gap-3">
                    {result.type === "title" ? (
                      <BookmarkIcon className="size-4 mt-1 shrink-0 text-primary" />
                    ) : (
                      <MessageSquareIcon className="size-4 mt-1 shrink-0 text-muted-foreground" />
                    )}
                    <div className="flex-1 min-w-0 space-y-0.5">
                      {/* Line 1: session title + type badge + project name */}
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-sm font-medium truncate flex-1 min-w-0 ${
                            result.type === "title"
                              ? "text-foreground"
                              : "text-foreground/90"
                          }`}
                        >
                          <HighlightedText
                            text={result.sessionTitle || result.snippet}
                            query={debouncedQuery}
                          />
                        </span>
                        {result.type === "title" ? (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary font-medium shrink-0">
                            标题
                          </span>
                        ) : (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-medium shrink-0">
                            {result.type === "user" ? "You" : "Claude"}
                          </span>
                        )}
                        <span className="text-[10px] text-muted-foreground shrink-0">
                          {result.projectName}
                        </span>
                      </div>
                      {/* Line 2: content snippet (hidden for title-only matches) */}
                      {result.type !== "title" && (
                        <p className="text-xs line-clamp-2 break-words text-muted-foreground leading-relaxed">
                          <HighlightedText
                            text={result.snippet}
                            query={debouncedQuery}
                          />
                        </p>
                      )}
                      {/* Line 3: timestamp */}
                      {result.timestamp && result.type !== "title" && (
                        <p className="text-[10px] text-muted-foreground/70">
                          {formatLocaleDate(result.timestamp, {
                            locale: config.locale,
                            target: "time",
                          })}
                        </p>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="border-t px-3 py-2 text-xs text-muted-foreground flex items-center gap-4">
          <span>
            <kbd className="px-1.5 py-0.5 bg-muted rounded text-[10px] font-mono">
              ↑↓
            </kbd>{" "}
            navigate
          </span>
          <span>
            <kbd className="px-1.5 py-0.5 bg-muted rounded text-[10px] font-mono">
              ↵
            </kbd>{" "}
            select
          </span>
          <span>
            <kbd className="px-1.5 py-0.5 bg-muted rounded text-[10px] font-mono">
              esc
            </kbd>{" "}
            close
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
