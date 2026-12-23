import { NextResponse } from "next/server";

// Zero-dependency probe: proves the route layer itself works.
export async function GET() {
  return NextResponse.json({ ok: true, ping: "pong", now: new Date().toISOString() });
}
