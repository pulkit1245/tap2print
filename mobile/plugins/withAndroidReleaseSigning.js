const { withAppBuildGradle } = require("@expo/config-plugins");

/**
 * Adds an opt-in release signing config for local `./gradlew bundleRelease`
 * builds. When android/keystore.properties is absent (for example in EAS
 * cloud builds before credentials are injected), the generated defaults are
 * left untouched so EAS can manage signing itself.
 */
module.exports = function withAndroidReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== "groovy") {
      return mod;
    }
    let contents = mod.modResults.contents;

    if (!contents.includes("keystorePropertiesFile")) {
      contents = contents.replace(
        "def projectRoot = rootDir.getAbsoluteFile().getParentFile().getAbsolutePath()",
        `def projectRoot = rootDir.getAbsoluteFile().getParentFile().getAbsolutePath()

def keystorePropertiesFile = rootProject.file("keystore.properties")
def keystoreProperties = new Properties()
if (keystorePropertiesFile.exists()) {
    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))
}`
      );
    }

    if (!contents.includes('keystoreProperties["keyAlias"]')) {
      contents = contents.replace(
        `        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }`,
        `        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
        release {
            if (keystorePropertiesFile.exists()) {
                storeFile file(keystoreProperties["storeFile"])
                storePassword keystoreProperties["storePassword"]
                keyAlias keystoreProperties["keyAlias"]
                keyPassword keystoreProperties["keyPassword"]
            } else {
                storeFile file('debug.keystore')
                storePassword 'android'
                keyAlias 'androiddebugkey'
                keyPassword 'android'
            }
        }`
      );
    }

    if (!contents.includes("keystorePropertiesFile.exists() ? signingConfigs.release")) {
      contents = contents.replace(
        /(\/\/ Caution! In production[\s\S]*?)signingConfig signingConfigs\.debug/,
        "$1signingConfig keystorePropertiesFile.exists() ? signingConfigs.release : signingConfigs.debug"
      );
    }

    mod.modResults.contents = contents;
    return mod;
  });
};
