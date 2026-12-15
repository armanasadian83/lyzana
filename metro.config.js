const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const enhanceMiddleware = config.server.enhanceMiddleware;

config.server.enhanceMiddleware = (middleware, server) => {
  const handleRequest = enhanceMiddleware
    ? enhanceMiddleware(middleware, server)
    : middleware;

  return (request, response, next) => {
    // Expo Go and the tunnel can both report the same protocol.
    const forwardedProto = request.headers['x-forwarded-proto'];
    if (typeof forwardedProto === 'string' && forwardedProto.includes(',')) {
      const protocols = forwardedProto.split(',').map((value) => value.trim());
      const [protocol] = protocols;

      if ((protocol === 'http' || protocol === 'https') &&
          protocols.every((value) => value === protocol)) {
        request.headers['x-forwarded-proto'] = protocol;
      }
    }

    return handleRequest(request, response, next);
  };
};

module.exports = config;
