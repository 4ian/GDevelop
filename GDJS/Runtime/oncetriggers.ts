/*
 * GDevelop JS Platform
 * Copyright 2013-2016 Florian Rival (Florian.Rival@gmail.com). All rights reserved.
 * This project is released under the MIT License.
 */
namespace gdjs {
  /**
   * OnceTriggers is used to store the status of the conditions "Trigger once",
   * that are used in events to have conditions that are only valid for one frame in a row.
   * @category Core Engine > Events interfacing
   */

  type OnceTriggersSyncData = {
    onceTriggers: Record<integer, boolean>;
    lastFrameOnceTriggers: Record<integer, boolean>;
  };

  type OnceTriggerId = integer | string;

  const setToSyncRecord = (
    set: Set<OnceTriggerId>
  ): Record<integer, boolean> => {
    const result: Record<integer, boolean> = {};
    set.forEach((key) => {
      result[key as any] = true;
    });
    return result;
  };

  const populateSetFromSyncRecord = (
    target: Set<OnceTriggerId>,
    record: Record<integer, boolean> | undefined | null
  ): void => {
    target.clear();
    if (!record) {
      return;
    }
    const keys = Object.keys(record);
    for (let i = 0, len = keys.length; i < len; ++i) {
      const key = keys[i];
      if (!record[key]) {
        continue;
      }
      const asNumber = Number(key);
      if (
        key.length > 0 &&
        Number.isFinite(asNumber) &&
        String(asNumber) === key
      ) {
        target.add(asNumber);
      } else {
        target.add(key);
      }
    }
  };

  /**
   * @category Core Engine > Events interfacing
   */
  export class OnceTriggers {
    _onceTriggers: Set<OnceTriggerId> = new Set();
    _lastFrameOnceTrigger: Set<OnceTriggerId> = new Set();

    /**
     * To be called when events begin so that "Trigger once" conditions
     * are properly handled.
     */
    startNewFrame(): void {
      const current = this._onceTriggers;
      const last = this._lastFrameOnceTrigger;
      if (current.size === 0 && last.size === 0) {
        return;
      }
      last.clear();
      this._lastFrameOnceTrigger = current;
      this._onceTriggers = last;
    }

    /**
     * Used by "Trigger once" conditions: return true only if
     * this method was not called with the same identifier during the last frame.
     * @param triggerId The identifier of the "Trigger once" condition.
     */
    triggerOnce(triggerId: OnceTriggerId): boolean {
      this._onceTriggers.add(triggerId);
      return !this._lastFrameOnceTrigger.has(triggerId);
    }

    getNetworkSyncData(): OnceTriggersSyncData {
      return {
        onceTriggers: setToSyncRecord(this._onceTriggers),
        lastFrameOnceTriggers: setToSyncRecord(this._lastFrameOnceTrigger),
      };
    }

    updateNetworkSyncData(data: OnceTriggersSyncData | null | undefined): void {
      if (!data) {
        this._onceTriggers.clear();
        this._lastFrameOnceTrigger.clear();
        return;
      }
      populateSetFromSyncRecord(this._onceTriggers, data.onceTriggers);
      populateSetFromSyncRecord(
        this._lastFrameOnceTrigger,
        data.lastFrameOnceTriggers
      );
    }
  }
}
