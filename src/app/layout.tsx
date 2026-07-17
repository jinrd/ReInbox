// src/app/layout.tsx
import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "./Providers";

export const metadata: Metadata = {
  title: "Reindex - My Inbox",
  description: "Personal Integrated Inbox",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className="bg-gray-50 text-gray-900 min-h-screen">
        {/* 방금 만든 Providers로 앱 전체를 감싸서 어디서든 로그인 정보를 알 수 있게 합니다 */}
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
