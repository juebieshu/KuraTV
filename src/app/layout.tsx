import type { Metadata } from "next";
import "@fontsource-variable/inter/opsz.css";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "KuraTV",
    template: "%s · KuraTV",
  },
  description: "属于你的私有藏馆，聚合自选媒体源并统一播放。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
