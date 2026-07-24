import {
  getMatch,
  subscribe,
  touchSeat,
  type PublicMatch,
} from "../../../../server/matches.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Server-sent events: the opponent's move reaches the other board the instant
 * it is written, with no polling. The client also holds a snapshot endpoint to
 * fall back on, so a dropped stream is a delay rather than a broken match.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const token = new URL(request.url).searchParams.get("token");

  try {
    getMatch(id);
  } catch {
    return new Response("Match not found", { status: 404 });
  }

  const encoder = new TextEncoder();
  let closed = false;
  let unsubscribe: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let presence: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const write = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };

      const send = (match: PublicMatch) =>
        write(`event: state\ndata: ${JSON.stringify(match)}\n\n`);

      const shutdown = () => {
        if (closed) return;
        closed = true;
        unsubscribe?.();
        if (heartbeat) clearInterval(heartbeat);
        if (presence) clearInterval(presence);
        try {
          controller.close();
        } catch {
          // Already closed by the runtime.
        }
      };

      write("retry: 3000\n\n");
      send(getMatch(id));
      unsubscribe = subscribe(id, send);

      // Comment frames keep proxies from closing an idle connection.
      heartbeat = setInterval(() => write(`: keep-alive\n\n`), 15_000);

      // While the stream is open the seat counts as present, which is what
      // drives the "opponent connected" light on the other board.
      if (token) {
        touchSeat(id, token);
        presence = setInterval(() => {
          try {
            touchSeat(id, token);
          } catch {
            shutdown();
          }
        }, 5_000);
      }

      request.signal.addEventListener("abort", shutdown);
    },
    cancel() {
      closed = true;
      unsubscribe?.();
      if (heartbeat) clearInterval(heartbeat);
      if (presence) clearInterval(presence);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
