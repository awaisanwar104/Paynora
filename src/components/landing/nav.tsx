"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { LogoMark } from "../logo";

export function LandingNav({ signedIn }: { signedIn: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 transition-all duration-300 ${
        scrolled ? "bg-[#0E1330]/85 shadow-[0_1px_0_rgba(230,231,251,0.08)] backdrop-blur-xl" : ""
      }`}
    >
      <nav className="mx-auto flex h-[72px] max-w-[1200px] items-center gap-8 px-6" aria-label="Main">
        <Link href="/" className="flex items-center gap-2 text-[20px] font-bold tracking-tight text-white">
          <LogoMark size={28} /> paynora
        </Link>
        <div className="hidden items-center gap-7 text-[14px] font-medium text-[#B9BDE3] md:flex">
          <a href="#product" className="transition-colors hover:text-white">Product</a>
          <a href="#why" className="transition-colors hover:text-white">Why Paynora</a>
          <a href="#security" className="transition-colors hover:text-white">Security</a>
          <a href="#roadmap" className="transition-colors hover:text-white">Roadmap</a>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {signedIn ? (
            <Link href="/dashboard" className="pn-btn bg-white text-[#0E1330] hover:bg-[#E6E7FB]">Open dashboard</Link>
          ) : (
            <>
              <Link href="/login" className="pn-btn text-white hover:bg-white/10">Log in</Link>
              <Link href="/signup" className="pn-btn bg-[#14C8A0] text-[#0E1330] hover:bg-[#3FE0BA]">Start free</Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
