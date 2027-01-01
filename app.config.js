const { version } = require('./package.json');

/** The version lives in package.json. Stores also want a number that grows with it. */
module.exports = ({ config }) => {
  const [major, minor, patch] = version.split('.').map(Number);
  const build = major * 10_000 + minor * 100 + patch;
  return {
    ...config,
    version,
    android: { ...config.android, versionCode: build },
    ios: { ...config.ios, buildNumber: String(build) },
  };
};
