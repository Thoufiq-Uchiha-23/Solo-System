"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

export function GoalSearch({ initialQuery }: { initialQuery: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initialQuery);
  const lastPushed = useRef(initialQuery);

  useEffect(() => {
    const term = value.trim();
    if (term === lastPushed.current) return;

    const timer = setTimeout(() => {
      lastPushed.current = term;
      router.replace(
        term ? `/dashboard?q=${encodeURIComponent(term)}` : "/dashboard",
        { scroll: false },
      );
    }, 300);

    return () => clearTimeout(timer);
  }, [value, router]);

  return (
    <div className="relative mb-4">
      <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
      <input
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Search your goals"
        aria-label="Search goals"
        className="w-full font-aeo bg-slate-900 border border-slate-700 rounded-3xl pl-10 pr-4 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-[#2355c1] focus:ring-2 focus:ring-blue-500/20 transition-colors"
      />
    </div>
  );
}