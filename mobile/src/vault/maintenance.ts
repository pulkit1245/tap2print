import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { vault } from "./index";

export const VAULT_SWEEP_TASK = "tap2print-vault-sweep";

if (!TaskManager.isTaskDefined(VAULT_SWEEP_TASK)) {
  TaskManager.defineTask(VAULT_SWEEP_TASK, async () => {
    try {
      await vault.sweepOnStartup();
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

/** Removes crash leftovers and expired local copies. Runs on every app start. */
export async function runVaultStartupSweep(): Promise<void> {
  try {
    await vault.sweepOnStartup();
  } catch {
    // A failed sweep must not block app startup; the daily task retries it.
  }
}

/** Registers a best-effort daily sweep with the OS background scheduler. */
export async function registerVaultBackgroundSweep(): Promise<void> {
  try {
    const status = await BackgroundTask.getStatusAsync();
    if (status !== BackgroundTask.BackgroundTaskStatus.Available) {
      return;
    }
    const registered = await TaskManager.isTaskRegisteredAsync(VAULT_SWEEP_TASK);
    if (!registered) {
      await BackgroundTask.registerTaskAsync(VAULT_SWEEP_TASK, {
        minimumInterval: 24 * 60
      });
    }
  } catch {
    // Background scheduling is optional; on-start sweep still protects the device.
  }
}
