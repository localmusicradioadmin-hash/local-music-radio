import type { Metadata } from "next";
import type { ReactNode } from "react";

import { Geist, Geist_Mono } from "next/font/google";

import AccountMenu from "../components/AccountMenu";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "LOCAL MUSIC RADIO",
  description:
    "Discover independent artists, listen to live local radio, and save your favorite music.",
};

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-black text-white">

        {/* STICKY GLOBAL HEADER */}

        <header className="sticky top-0 z-50 border-b border-red-600 bg-gray-950 shadow-lg">

          <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 md:px-8">

            <a
              href="/"
              className="text-sm font-bold tracking-wide text-red-500 hover:text-red-400"
            >
              LOCAL MUSIC RADIO
            </a>

            <AccountMenu />

          </div>

        </header>

        {/* WEBSITE CONTENT */}

        <div className="flex-1">
          {children}
        </div>

      </body>
    </html>
  );
}