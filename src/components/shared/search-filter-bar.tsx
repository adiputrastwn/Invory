"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type SearchFilterBarProps = {
  placeholder?: string;
  extraFilters?: ReactNode;
};

export function SearchFilterBar({
  placeholder = "Cari...",
  extraFilters,
}: SearchFilterBarProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const currentQ = searchParams.get("q") ?? "";
  const [query, setQuery] = useState(currentQ);

  function applyQuery(nextQ: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (nextQ.trim()) {
      params.set("q", nextQ.trim());
    } else {
      params.delete("q");
    }
    params.delete("page");
    const qs = params.toString();
    router.push(qs ? `?${qs}` : "?");
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    applyQuery(query);
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex flex-1 items-center gap-2 max-w-md">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={placeholder}
            className="pl-8 pr-8"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                applyQuery("");
              }}
              className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground cursor-pointer"
              aria-label="Hapus pencarian"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>
        <Button type="submit" variant="secondary" size="sm">
          Cari
        </Button>
      </div>
      {extraFilters ? <div className="flex flex-wrap items-center gap-2">{extraFilters}</div> : null}
    </form>
  );
}
