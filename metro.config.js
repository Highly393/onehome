const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// ONEHOME_WEB_PREVIEW=1 swaps SecureStore for an in-memory shim on web so the
// app can be screenshotted in a browser. Native builds are unaffected.
if (process.env.ONEHOME_WEB_PREVIEW === '1') {
  const shim = require.resolve('./preview/secure-store-memory.js');
  const upstream = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, moduleName, platform) => {
    if (platform === 'web' && moduleName === 'expo-secure-store') return { type: 'sourceFile', filePath: shim };
    return upstream ? upstream(context, moduleName, platform) : context.resolveRequest(context, moduleName, platform);
  };
}

module.exports = config;
