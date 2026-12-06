import { subscribeLive } from '$lib/server/live.js';

export function GET({ request }) {
  const encoder = new TextEncoder();
  let unsubscribe = null;
  let closed = false;

  const stream = new ReadableStream({
    start(controller) {
      function writeRaw(chunk) {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      }

      function cleanup() {
        if (closed) return;
        closed = true;
        if (unsubscribe) {
          unsubscribe();
          unsubscribe = null;
        }
        try {
          controller.close();
        } catch {
          // Stream already closed.
        }
      }

      // Advise browser EventSource to reconnect swiftly on drop.
      writeRaw('retry: 3000\n\n');

      unsubscribe = subscribeLive((event, data) => {
        if (event === 'ping') {
          writeRaw(`: ping ${Date.now()}\n\n`);
          return;
        }
        writeRaw(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      });

      request.signal.addEventListener('abort', cleanup, { once: true });
    },
    cancel() {
      closed = true;
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
    }
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    }
  });
}
