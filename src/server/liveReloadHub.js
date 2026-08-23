'use strict';

class LiveReloadHub {
  #clients = new Set();
  #keepAliveTimer;

  constructor() {
    this.#keepAliveTimer = setInterval(() => {
      for (const client of this.#clients) {
        client.write(': keep-alive\n\n');
      }
    }, 20_000);

    this.#keepAliveTimer.unref();
  }

  addClient(request, response) {
    response.writeHead(200, {
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'Content-Type': 'text/event-stream; charset=utf-8',
      'X-Accel-Buffering': 'no'
    });
    response.write('retry: 1000\n');
    response.write('event: connected\n');
    response.write(`data: ${JSON.stringify({ timestamp: Date.now() })}\n\n`);

    this.#clients.add(response);

    const removeClient = () => {
      this.#clients.delete(response);
    };

    request.once('close', removeClient);
    response.once('close', removeClient);
  }

  broadcast(notification) {
    const message = `event: reload\ndata: ${JSON.stringify(notification)}\n\n`;

    for (const client of this.#clients) {
      client.write(message);
    }
  }

  dispose() {
    clearInterval(this.#keepAliveTimer);

    for (const client of this.#clients) {
      client.end();
    }

    this.#clients.clear();
  }
}

module.exports = {
  LiveReloadHub
};
