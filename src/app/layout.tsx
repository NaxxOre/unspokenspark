import type { Metadata, Viewport } from "next";
import { Nunito, Fredoka, Gochi_Hand } from "next/font/google";
import Script from "next/script";
import "./globals.css";

const nunito = Nunito({
  subsets: ["latin"],
  variable: "--font-nunito",
  display: "swap",
});
const fredoka = Fredoka({
  subsets: ["latin"],
  variable: "--font-fredoka",
  display: "swap",
});
const gochi = Gochi_Hand({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-gochi",
  display: "swap",
});

export const metadata: Metadata = {
  title: "unspokenspark — a private room for two",
  description:
    "Send a vibe deck, match on the answers, play inline games and unlock the chat. One room, two people, zero strangers.",
};

export const viewport: Viewport = {
  themeColor: "#FFF3E2",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${nunito.variable} ${fredoka.variable} ${gochi.variable} antialiased`}>
        {/* Telegram WebApp SDK — lets the site auto-detect the visitor's Telegram account */}
        <Script src="https://telegram.org/js/telegram-web-app.js" strategy="afterInteractive" />
        {children}
      </body>
    </html>
  );
}
