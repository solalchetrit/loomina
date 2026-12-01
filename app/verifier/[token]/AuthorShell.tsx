"use client";

import { useEffect } from "react";
import Image from "next/image";
import Link from "next/link";

/**
 * La page de vérification fait partie de l'espace auteur (Solal, 01/12/2026) :
 * ni le menu du site, ni le bandeau de Noël, ni le bouton « Commander ».
 * Même mécanisme que components/author/AuthorSpace.tsx (data-space sur <html>).
 */
export default function AuthorShell({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    document.documentElement.dataset.space = "auteur";
    return () => {
      delete document.documentElement.dataset.space;
    };
  }, []);

  return (
    <div className="author-space w-full pb-16 pt-[5.9rem] md:pt-[6.5rem]">
      <header className="fixed inset-x-0 top-0 z-[1000] px-3 pt-3 sm:px-4 sm:pt-4">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between gap-3 rounded-[22px] border border-white/70 bg-white/80 pl-5 pr-2.5 shadow-[var(--shadow-bar)] backdrop-blur-xl backdrop-saturate-150 md:h-[68px] md:pl-6">
          <Link href="/dashboard" className="flex shrink-0 flex-col" aria-label="Loomina, espace auteur">
            <span className="relative block h-[26px] w-[91px] md:h-[28px] md:w-[98px]">
              <Image src="/header-logo-bleu.png" alt="" fill className="object-contain object-left" priority sizes="98px" />
            </span>
            <span aria-hidden="true" className="mt-[5px] flex items-center gap-2">
              <span className="h-px flex-1 bg-[var(--amber)]" />
              <span className="-mr-[0.32em] text-[9.5px] font-bold uppercase leading-none tracking-[0.32em] text-[var(--amber-ink)]">Auteur</span>
            </span>
          </Link>
          <Link href="/dashboard" className="press inline-flex h-11 items-center rounded-[14px] px-3 text-[15px] font-bold text-[var(--ink)] hover:bg-[var(--canvas)]">
            Mon espace
          </Link>
        </div>
      </header>
      <div className="mx-auto w-full max-w-[720px] px-5 sm:px-6">{children}</div>
    </div>
  );
}
