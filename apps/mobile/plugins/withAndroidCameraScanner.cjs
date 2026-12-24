const { withGradleProperties } = require("expo/config-plugins");

// expo-camera's document scanner ships ML Kit Play Services even though QR scanning is all we use.
module.exports = function withAndroidCameraScanner(config) {
  return withGradleProperties(config, (nextConfig) => {
    const properties = nextConfig.modResults.filter(
      (item) => !(item.type === "property" && item.key === "expo.camera.document-scanner-enabled"),
    );

    properties.push({
      type: "property",
      key: "expo.camera.document-scanner-enabled",
      value: "false",
    });

    nextConfig.modResults = properties;
    return nextConfig;
  });
};
