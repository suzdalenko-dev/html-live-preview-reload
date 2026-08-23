'use strict';

async function listenOnAvailablePort(createServer, options) {
  const maximumPort = options.maximumPort ?? 65_535;

  for (let port = options.startingPort; port <= maximumPort; port += 1) {
    const server = createServer();

    try {
      const listeningPort = await listen(server, options.host, port);
      return { port: listeningPort, server };
    } catch (error) {
      server.removeAllListeners();

      if (!isAddressInUseError(error)) {
        throw error;
      }
    }
  }

  throw new Error(
    `No available TCP port was found between ${options.startingPort} and ${maximumPort}.`
  );
}

function listen(server, host, port) {
  return new Promise((resolve, reject) => {
    const handleError = (error) => {
      server.off('listening', handleListening);
      reject(error);
    };

    const handleListening = () => {
      server.off('error', handleError);
      const address = server.address();

      if (address === null || typeof address === 'string') {
        reject(new Error('The HTTP server started without a TCP address.'));
        return;
      }

      resolve(address.port);
    };

    server.once('error', handleError);
    server.once('listening', handleListening);
    server.listen({ host, port, exclusive: true });
  });
}

function isAddressInUseError(error) {
  return error instanceof Error && error.code === 'EADDRINUSE';
}

module.exports = {
  listenOnAvailablePort
};
