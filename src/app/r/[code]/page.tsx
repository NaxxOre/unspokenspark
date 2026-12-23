"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import RoomClient from "@/components/RoomClient";

export default function RoomPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-dvh items-center justify-center">
          <span className="sp-muted breathe font-bold">lighting the candles…</span>
        </main>
      }
    >
      <RoomInner />
    </Suspense>
  );
}

function RoomInner() {
  const params = useParams<{ code: string }>();
  const code = Array.isArray(params?.code) ? params.code[0] : (params?.code ?? "");
  return <RoomClient code={code.toUpperCase()} />;
}
