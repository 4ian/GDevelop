/*
 * GDevelop JS Platform
 * Copyright 2013-2026 Florian Rival (Florian.Rival@gmail.com). All rights reserved.
 * This project is released under the MIT License.
 */
namespace gdjs {
  /** Same limits as the analytics API, which refuses more. */
  const stepsMaxCount = 50;
  const stepNameMaxLength = 50;
  /** The steps of a session with too many of them are counted together. */
  const otherStepsName = 'other';
  /** Events without "Trigger once" can mark steps at each frame. */
  const minDurationBetweenAttempts = 1000;

  interface JourneyStep {
    name: string;
    /** In milliseconds of played time. */
    firstReachedTime: float;
    playedDuration: float;
    lastReachedTime: float;
    reachedCount: integer;
    isCompleted: boolean;
    isFailed: boolean;
    /** True once the step is completed or failed, until it's reached again. */
    hasAttemptEnded: boolean;
  }

  /**
   * What a player did during a session, sent with the session metrics.
   * It must never contain personal information about the player.
   * @category Core Engine > Metrics
   */
  export interface PlayerJourneySummary {
    /** Where the player is, or stopped playing. */
    lastStepName: string;
    /** False if the player never touched, clicked or pressed anything. */
    hasPlayerInput: boolean;
    /** Durations are in seconds of played time. */
    steps: Array<{
      name: string;
      firstReachedTime: float;
      playedDuration: float;
      reachedCount: integer;
      isCompleted?: true;
      isFailed?: true;
    }>;
  }

  const toSeconds = (duration: float) => Math.round(duration / 100) / 10;

  const normalizeStepName = (stepName: string): string =>
    String(stepName)
      .slice(0, 4 * stepNameMaxLength)
      .replace(/[\u0000-\u001f\u007f\s]+/g, ' ')
      .trim()
      .slice(0, stepNameMaxLength)
      // Don't keep half of an emoji.
      .replace(/[\ud800-\udbff]$/, '')
      .trim();

  /** "Level 1" is a numbered layout if there is also a "Level 2". */
  const isNumberedExternalLayout = (
    game: gdjs.RuntimeGame,
    externalLayoutName: string
  ): boolean => {
    const nameWithoutNumbers = externalLayoutName.replace(/\d+/g, '');
    return (
      nameWithoutNumbers !== externalLayoutName &&
      game
        .getGameData()
        .externalLayouts.some(
          ({ name }) =>
            name !== externalLayoutName &&
            name.replace(/\d+/g, '') === nameWithoutNumbers
        )
    );
  };

  /**
   * Remember the steps of the game reached by the player during the session, so
   * that the creator of the game knows where players stop playing.
   *
   * By default, the steps are the scenes, or the numbered external layouts
   * ("Level 1", "Level 2"...) created when a scene starts. Events can mark other
   * steps. Nothing is done at each frame, and the number of steps is bounded.
   * @category Core Engine > Metrics
   */
  export class PlayerJourney {
    private _steps = new Map<string, JourneyStep>();
    private _currentStep: JourneyStep | null = null;
    /** The played time when the player arrived (or came back) to the current step. */
    private _currentStepStartTime: float = 0;

    /**
     * The scene which just started: it becomes a step unless something more
     * precise is known during its first frame.
     */
    private _startingScene: gdjs.RuntimeScene | null = null;
    private _startingSceneStepName: string = '';
    private _startingSceneLevelsCount: integer = 0;
    private _stepsOfPausedScenes = new WeakMap<
      gdjs.RuntimeScene,
      JourneyStep
    >();

    // Events can mark the same step at each frame.
    private _lastMarkedStepName: string | null = null;
    private _lastMarkedNormalizedStepName: string = '';

    private _hasPlayerInput: boolean = false;
    private _changesCount: integer = 0;

    private _playedDuration: float = 0;
    /** Null when the game is not visible (or not started). */
    private _lastResumeTime: float | null = null;

    /** Count the time from now: the game is shown to the player. */
    resume(): void {
      if (this._lastResumeTime === null) this._lastResumeTime = Date.now();
    }

    /** Stop counting the time: the game is hidden. */
    pause(): void {
      this._playedDuration = this.getPlayedDuration();
      this._lastResumeTime = null;
    }

    /** @returns The time played since the start of the journey, in milliseconds. */
    getPlayedDuration(): float {
      return this._lastResumeTime === null
        ? this._playedDuration
        : this._playedDuration + Math.max(0, Date.now() - this._lastResumeTime);
    }

    /** @returns A number changing each time there is something new to know, other than the time. */
    getChangesCount(): integer {
      this._enterStartingScene();
      return this._changesCount;
    }

    /**
     * Forget everything but where the player is. To be called when the player
     * accepts the metrics: what they did before must not be sent.
     */
    restart(): void {
      this._enterStartingScene();
      const isRunning = this._lastResumeTime !== null;
      this.pause();
      this._playedDuration = 0;
      if (isRunning) this.resume();

      const currentStepName = this._currentStep ? this._currentStep.name : null;
      this._steps.clear();
      this._stepsOfPausedScenes = new WeakMap();
      this._currentStep = null;
      this._hasPlayerInput = false;
      if (currentStepName) this._reachStep(currentStepName, 0);
    }

    onSceneStarted(scene: gdjs.RuntimeScene): void {
      this._enterStartingScene();
      this._leaveCurrentStep();
      this._startingScene = scene;
      this._startingSceneStepName = scene.getName();
      this._startingSceneLevelsCount = 0;
      this._currentStepStartTime = this.getPlayedDuration();
    }

    onScenePaused(scene: gdjs.RuntimeScene): void {
      this._enterStartingScene();
      if (this._currentStep)
        this._stepsOfPausedScenes.set(scene, this._currentStep);
    }

    /** The player comes back from another scene (like a pause menu): it's not a new attempt. */
    onSceneResumed(scene: gdjs.RuntimeScene): void {
      this._enterStartingScene();
      const step = this._stepsOfPausedScenes.get(scene);
      if (step) this._goToStep(step, this.getPlayedDuration());
      else this._reachStep(scene.getName(), this.getPlayedDuration());
    }

    /**
     * Levels are often external layouts with a number in their name, created when
     * the scene starts: the step is then the level, not the scene. The other
     * layouts are interfaces, touch controls or, when several numbered ones are
     * created, parts of a random level.
     */
    onExternalLayoutCreated(
      scene: gdjs.RuntimeScene,
      externalLayoutName: string
    ): void {
      if (
        scene !== this._startingScene ||
        !scene.getTimeManager().isFirstFrame() ||
        !isNumberedExternalLayout(scene.getGame(), externalLayoutName)
      ) {
        return;
      }
      this._startingSceneLevelsCount++;
      this._startingSceneStepName =
        this._startingSceneLevelsCount === 1
          ? externalLayoutName
          : scene.getName();
    }

    onPlayerInput(): void {
      if (this._hasPlayerInput) return;
      this._hasPlayerInput = true;
      this._changesCount++;
    }

    /** The player is now at this step, or starts it again. */
    markStepAsReached(scene: gdjs.RuntimeScene, stepName: string): void {
      const name = this._getMarkedStepName(stepName);
      if (!name) return;

      if (
        scene === this._startingScene &&
        scene.getTimeManager().isFirstFrame()
      ) {
        // The scene is only the place where this step happens.
        this._startingScene = null;
        this._reachStep(name, this._currentStepStartTime);
        return;
      }
      this._enterStartingScene();
      const currentStep = this._currentStep;
      if (
        currentStep &&
        currentStep.name === name &&
        !currentStep.hasAttemptEnded
      ) {
        return;
      }
      this._reachStep(name, this.getPlayedDuration());
    }

    markStepAsCompleted(stepName: string): void {
      const step = this._getStepToEnd(stepName);
      if (!step) return;
      step.hasAttemptEnded = true;
      if (step.isCompleted) return;
      step.isCompleted = true;
      this._changesCount++;
    }

    markStepAsFailed(stepName: string): void {
      const step = this._getStepToEnd(stepName);
      if (!step) return;
      step.hasAttemptEnded = true;
      if (step.isFailed) return;
      step.isFailed = true;
      this._changesCount++;
    }

    /** @returns What to send with the metrics, or null if the player has not seen any scene yet. */
    getSummary(): PlayerJourneySummary | null {
      this._enterStartingScene();
      const currentStep = this._currentStep;
      if (!currentStep) return null;

      const currentStepDuration = this._getCurrentStepDuration();
      return {
        lastStepName: currentStep.name,
        hasPlayerInput: this._hasPlayerInput,
        steps: [...this._steps.values()].map((step) => ({
          name: step.name,
          firstReachedTime: toSeconds(step.firstReachedTime),
          playedDuration: toSeconds(
            step.playedDuration +
              (step === currentStep ? currentStepDuration : 0)
          ),
          reachedCount: step.reachedCount,
          isCompleted: step.isCompleted || undefined,
          isFailed: step.isFailed || undefined,
        })),
      };
    }

    private _getMarkedStepName(stepName: string): string {
      if (stepName !== this._lastMarkedStepName) {
        this._lastMarkedStepName = stepName;
        this._lastMarkedNormalizedStepName = normalizeStepName(stepName);
      }
      return this._lastMarkedNormalizedStepName;
    }

    private _enterStartingScene(): void {
      if (!this._startingScene) return;
      this._startingScene = null;
      this._reachStep(this._startingSceneStepName, this._currentStepStartTime);
    }

    private _getCurrentStepDuration(): float {
      return Math.max(0, this.getPlayedDuration() - this._currentStepStartTime);
    }

    private _leaveCurrentStep(): void {
      if (!this._currentStep) return;
      this._currentStep.playedDuration += this._getCurrentStepDuration();
      this._currentStep = null;
    }

    private _goToStep(step: JourneyStep, time: float): void {
      if (this._currentStep === step) return;
      this._leaveCurrentStep();
      this._currentStep = step;
      this._currentStepStartTime = time;
      this._changesCount++;
    }

    private _reachStep(stepName: string, time: float): void {
      const name = normalizeStepName(stepName) || otherStepsName;
      const existingStep = this._getStep(name);
      if (existingStep) {
        if (time - existingStep.lastReachedTime >= minDurationBetweenAttempts) {
          existingStep.reachedCount++;
          existingStep.hasAttemptEnded = false;
        }
        existingStep.lastReachedTime = time;
        this._goToStep(existingStep, time);
        return;
      }

      const step: JourneyStep = {
        // Keep a place for the step counting all the others.
        name: this._steps.size < stepsMaxCount - 1 ? name : otherStepsName,
        firstReachedTime: time,
        playedDuration: 0,
        lastReachedTime: time,
        reachedCount: 1,
        isCompleted: false,
        isFailed: false,
        hasAttemptEnded: false,
      };
      this._steps.set(step.name, step);
      this._goToStep(step, time);
    }

    private _getStep(name: string): JourneyStep | null {
      return (
        this._steps.get(name) ||
        // Once there are too many steps, the new ones are counted together.
        (this._steps.size >= stepsMaxCount - 1
          ? this._steps.get(otherStepsName) || null
          : null)
      );
    }

    /**
     * A step can be completed or failed from another one (like a "Game over"
     * scene): the player only moves to it if they never reached it.
     */
    private _getStepToEnd(stepName: string): JourneyStep | null {
      const name = this._getMarkedStepName(stepName);
      if (!name) return null;

      this._enterStartingScene();
      if (!this._getStep(name)) this._reachStep(name, this.getPlayedDuration());
      return this._getStep(name);
    }
  }

  const getPlayerJourney = (
    scene: gdjs.RuntimeScene
  ): gdjs.PlayerJourney | null => {
    const game = scene.getGame();
    return game && !game.isInGameEdition() ? game.getPlayerJourney() : null;
  };
  gdjs.registerRuntimeSceneLoadedCallback((scene) => {
    const playerJourney = getPlayerJourney(scene);
    if (playerJourney) playerJourney.onSceneStarted(scene);
  });
  gdjs.registerRuntimeScenePausedCallback((scene) => {
    const playerJourney = getPlayerJourney(scene);
    if (playerJourney) playerJourney.onScenePaused(scene);
  });
  gdjs.registerRuntimeSceneResumedCallback((scene) => {
    const playerJourney = getPlayerJourney(scene);
    if (playerJourney) playerJourney.onSceneResumed(scene);
  });
}
