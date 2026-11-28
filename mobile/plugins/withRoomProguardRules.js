const { withDangerousMod } = require("@expo/config-plugins");
const fs = require("node:fs");
const path = require("node:path");

const ROOM_KEEP_BLOCK = `
# Room / WorkManager (R8 full mode strips generated RoomDatabase constructors)
-keep class * extends androidx.room.RoomDatabase {
    public <init>();
}
-keep class androidx.work.impl.WorkDatabase_Impl { *; }
-keep class * extends androidx.work.ListenableWorker {
    public <init>(...);
}
`.trim();

/**
 * Preserves RoomDatabase / WorkManager constructors under R8 full mode when
 * `expo prebuild --clean` regenerates `android/app/proguard-rules.pro`.
 */
module.exports = function withRoomProguardRules(config) {
  return withDangerousMod(config, [
    "android",
    async (mod) => {
      const proguardPath = path.join(mod.modRequest.platformProjectRoot, "app", "proguard-rules.pro");
      if (!fs.existsSync(proguardPath)) {
        return mod;
      }
      const current = fs.readFileSync(proguardPath, "utf8");
      if (!current.includes("androidx.work.impl.WorkDatabase_Impl")) {
        fs.writeFileSync(proguardPath, `${current.trimEnd()}\n\n${ROOM_KEEP_BLOCK}\n`, "utf8");
      }
      return mod;
    }
  ]);
};
