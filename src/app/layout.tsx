import type { Metadata } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import "./globals.css";

const beVietnam = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
});

export const metadata: Metadata = {
  title: "SmartSalon — Điều phối Tua & Thu ngân Salon Tóc",
  description:
    "Hệ thống xoay tua 3 luồng, Mode Tết theo cặp, chấm công, hoa hồng và thu ngân nội bộ cho Salon tóc.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi" className={beVietnam.variable}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
