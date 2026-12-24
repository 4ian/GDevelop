namespace gdjs {
  /**
   * Something slow, that would make the first frames of a scene freeze if it
   * was not done before the scene is shown.
   * @category Core Engine > Scene
   */
  export interface SceneWarmUpTask {
    /** Do a part of the task, which should last a few milliseconds. */
    runStep(): void;
    /** @returns The progress, between 0 and 1 (finished). */
    getProgress(): float;
  }

  /**
   * Run the warm-up tasks of a scene, one after the other and in several calls,
   * so that a loading screen can be updated in the meantime.
   * @category Core Engine > Scene
   */
  export class SceneWarmUp {
    private _tasks: Array<SceneWarmUpTask>;

    constructor(tasks: Array<SceneWarmUpTask>) {
      this._tasks = tasks;
    }

    /**
     * @param maximumDuration In milliseconds. The last step can exceed it.
     */
    run(maximumDuration: float): void {
      const startTime = performance.now();
      for (const task of this._tasks) {
        while (task.getProgress() < 1) {
          if (performance.now() - startTime >= maximumDuration) return;
          task.runStep();
        }
      }
    }

    /** @returns The progress, between 0 and 1 (finished). */
    getProgress(): float {
      if (this._tasks.length === 0) return 1;
      let progressSum = 0;
      for (const task of this._tasks) progressSum += task.getProgress();
      return progressSum / this._tasks.length;
    }
  }
}
