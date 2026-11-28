import Image from "next/image";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 bg-background px-6 text-foreground">
      <Image
        src="/logo.svg"
        alt="KuraTV"
        width={176}
        height={42}
        priority
      />
      <p className="text-sm text-muted-foreground">
        属于你的私有藏馆，聚合自选媒体源并统一播放。
      </p>
    </main>
  );
}
