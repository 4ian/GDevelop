/*
 * GDevelop JS Platform
 * Copyright 2013-2026 Florian Rival (Florian.Rival@gmail.com). All rights reserved.
 * This project is released under the MIT License.
 */
namespace gdjs {
  /** Same limits as the analytics API, which refuses more. */
  const stepsMaxCount = 50;
  const eventsMaxCount = 50;
  const nameMaxLength = 50;
  const pathMaxLength = 100;
  const eventValueMax = 1e12;
  /** What is over the limits is counted together. */
  const otherName = 'other';
  /** Events without "Trigger once" can mark steps at each frame. */
  const minDurationBetweenAttempts = 1000;

  type AttemptOutcome = 'completed' | 'failed';

  interface JourneyStep {
    index: integer;
    name: string;
    group: string;
    /** In milliseconds of played time. */
    firstReachedTime: float;
    playedDuration: float;
    lastReachedTime: float;
    reachedCount: integer;
    isCompleted: boolean;
    isFailed: boolean;
    /** How the last attempt ended, null until it does. */
    attemptOutcome: AttemptOutcome | null;
    /** Whether the last attempt was completed, even if it was failed since. */
    isAttemptCompleted: boolean;
  }

  interface JourneyEvent {
    index: integer;
    name: string;
    group: string;
    firstTime: float;
    count: integer;
    lastValue: float | null;
  }

  /**
   * What a player did during a session, sent with the session metrics.
   * It must never contain personal information about the player.
   * @category Core Engine > Metrics
   */
  export interface PlayerJourneySummary {
    /** Where the player is, or stopped playing: an index in `steps`. */
    lastStepIndex: integer;
    /** Set if the player already completed or failed this step, and did not start it again. */
    lastStepOutcome?: AttemptOutcome;
    /** False if the player never touched, clicked or pressed anything. */
    hasPlayerInput: boolean;
    /** The places of the game, in the order they were first reached. Durations are in seconds of played time. */
    steps: Array<{
      name: string;
      group?: string;
      firstReachedTime: float;
      playedDuration: float;
      reachedCount: integer;
      isCompleted?: true;
      isFailed?: true;
    }>;
    /** What happened, wherever the player was. */
    events?: Array<{
      name: string;
      group?: string;
      firstTime: float;
      count: integer;
      lastValue?: float;
    }>;
    /**
     * Everything in order, separated by spaces: `2` (the step of index 2 was
     * reached), `2c` (completed), `2f` (failed) or `e0` (the event of index 0).
     */
    path: string;
  }

  const toSeconds = (duration: float) => Math.round(duration / 100) / 10;

  const normalizeName = (name: string): string =>
    String(name)
      .slice(0, 4 * nameMaxLength)
      .replace(/[\u0000-\u001f\u007f\s]+/g, ' ')
      .trim()
      .slice(0, nameMaxLength)
      // Don't keep half of an emoji.
      .replace(/[\ud800-\udbff]$/, '')
      .trim();

  // Names can't contain a line break.
  const getKey = (group: string, name: string): string => group + '\n' + name;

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
   * steps, and record anything else which happens. Steps have no order: a player
   * can go from any step to any other. Nothing is done at each frame, and the
   * memory used is bounded.
   * @category Core Engine > Metrics
   */
  export class PlayerAnalytics {
    private _steps = new Map<string, JourneyStep>();
    private _events = new Map<string, JourneyEvent>();
    private _path: string[] = [];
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

    // The same names are often given at each frame.
    private _normalizedNames = new Map<string, string>();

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

      const currentStep = this._currentStep;
      this._steps.clear();
      this._events.clear();
      this._path = [];
      this._stepsOfPausedScenes = new WeakMap();
      this._currentStep = null;
      this._hasPlayerInput = false;
      if (currentStep) this._reachStep(currentStep.name, currentStep.group, 0);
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
      else this._reachStep(scene.getName(), '', this.getPlayedDuration());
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
    markStepAsReached(
      scene: gdjs.RuntimeScene,
      stepName: string,
      groupName: string = ''
    ): void {
      const name = this._normalize(stepName);
      const group = this._normalize(groupName);
      if (!name) return;

      if (
        scene === this._startingScene &&
        scene.getTimeManager().isFirstFrame()
      ) {
        // The scene is only the place where this step happens.
        this._startingScene = null;
        this._reachStep(name, group, this._currentStepStartTime);
        return;
      }
      this._enterStartingScene();
      const currentStep = this._currentStep;
      if (
        currentStep &&
        currentStep.name === name &&
        currentStep.group === group &&
        !currentStep.attemptOutcome
      ) {
        return;
      }
      this._reachStep(name, group, this.getPlayedDuration());
    }

    markStepAsCompleted(stepName: string, groupName: string = ''): void {
      this._endStep(stepName, groupName, 'completed');
    }

    markStepAsFailed(stepName: string, groupName: string = ''): void {
      this._endStep(stepName, groupName, 'failed');
    }

    /** Something happened: the player stays at the same step. */
    recordEvent(
      eventName: string,
      groupName: string = '',
      value: float | null = null
    ): void {
      const name = this._normalize(eventName);
      const group = this._normalize(groupName);
      if (!name) return;

      this._enterStartingScene();
      const event = this._getOrAddEvent(name, group);
      event.count++;
      if (value !== null && Number.isFinite(value))
        event.lastValue =
          Math.round(
            Math.max(-eventValueMax, Math.min(eventValueMax, value)) * 1000
          ) / 1000;
      // 50 coins collected in a row are only one thing which happened.
      const pathItem = 'e' + event.index;
      if (this._path[this._path.length - 1] !== pathItem)
        this._addToPath(pathItem);
    }

    /** @returns What to send with the metrics, or null if the player has not seen any scene yet. */
    getPlayerJourneySummary(): PlayerJourneySummary | null {
      this._enterStartingScene();
      const currentStep = this._currentStep;
      if (!currentStep) return null;

      const currentStepDuration = this._getCurrentStepDuration();
      return {
        lastStepIndex: currentStep.index,
        lastStepOutcome: currentStep.attemptOutcome || undefined,
        hasPlayerInput: this._hasPlayerInput,
        steps: [...this._steps.values()].map((step) => ({
          name: step.name,
          group: step.group || undefined,
          firstReachedTime: toSeconds(step.firstReachedTime),
          playedDuration: toSeconds(
            step.playedDuration +
              (step === currentStep ? currentStepDuration : 0)
          ),
          reachedCount: step.reachedCount,
          isCompleted: step.isCompleted || undefined,
          isFailed: step.isFailed || undefined,
        })),
        events: this._events.size
          ? [...this._events.values()].map((event) => ({
              name: event.name,
              group: event.group || undefined,
              firstTime: toSeconds(event.firstTime),
              count: event.count,
              lastValue: event.lastValue === null ? undefined : event.lastValue,
            }))
          : undefined,
        path: this._path.join(' '),
      };
    }

    private _normalize(name: string): string {
      const knownNormalizedName = this._normalizedNames.get(name);
      if (knownNormalizedName !== undefined) return knownNormalizedName;
      // Names made with a changing number would fill the memory.
      if (this._normalizedNames.size >= 200) this._normalizedNames.clear();
      const normalizedName = normalizeName(name);
      this._normalizedNames.set(name, normalizedName);
      return normalizedName;
    }

    private _addToPath(pathItem: string): void {
      if (this._path.length < pathMaxLength) this._path.push(pathItem);
    }

    private _enterStartingScene(): void {
      if (!this._startingScene) return;
      this._startingScene = null;
      this._reachStep(
        normalizeName(this._startingSceneStepName) || otherName,
        '',
        this._currentStepStartTime
      );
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
      this._addToPath('' + step.index);
    }

    private _reachStep(name: string, group: string, time: float): void {
      const existingStep = this._getStep(name, group);
      if (existingStep) {
        if (time - existingStep.lastReachedTime >= minDurationBetweenAttempts) {
          existingStep.reachedCount++;
          existingStep.attemptOutcome = null;
          existingStep.isAttemptCompleted = false;
          if (this._currentStep === existingStep)
            this._addToPath('' + existingStep.index);
        }
        existingStep.lastReachedTime = time;
        this._goToStep(existingStep, time);
        return;
      }

      // Keep a place for the step counting all the others.
      const isOther = this._steps.size >= stepsMaxCount - 1;
      const step: JourneyStep = {
        index: this._steps.size,
        name: isOther ? otherName : name,
        group: isOther ? '' : group,
        firstReachedTime: time,
        playedDuration: 0,
        lastReachedTime: time,
        reachedCount: 1,
        isCompleted: false,
        isFailed: false,
        attemptOutcome: null,
        isAttemptCompleted: false,
      };
      this._steps.set(getKey(step.group, step.name), step);
      this._goToStep(step, time);
    }

    private _getStep(name: string, group: string): JourneyStep | null {
      return (
        this._steps.get(getKey(group, name)) ||
        // Once there are too many steps, the new ones are counted together.
        (this._steps.size >= stepsMaxCount - 1
          ? this._steps.get(getKey('', otherName)) || null
          : null)
      );
    }

    /**
     * A step can be completed or failed from another one (like a "Game over"
     * scene): the player only moves to it if they never reached it.
     */
    private _endStep(
      stepName: string,
      groupName: string,
      outcome: AttemptOutcome
    ): void {
      const name = this._normalize(stepName);
      const group = this._normalize(groupName);
      if (!name) return;

      this._enterStartingScene();
      if (!this._getStep(name, group))
        this._reachStep(name, group, this.getPlayedDuration());
      const step = this._getStep(name, group);
      if (!step || step.attemptOutcome === outcome) return;

      // Each once by attempt, as events can mark a step at each frame: a level
      // can be completed after losing a life, without being started again.
      if (outcome === 'completed' && !step.isAttemptCompleted)
        this._addToPath(step.index + 'c');
      else if (outcome === 'failed' && !step.attemptOutcome)
        this._addToPath(step.index + 'f');
      step.attemptOutcome = outcome;
      if (outcome === 'completed') {
        step.isCompleted = true;
        step.isAttemptCompleted = true;
      } else step.isFailed = true;
      this._changesCount++;
    }

    private _getOrAddEvent(name: string, group: string): JourneyEvent {
      const isFull = this._events.size >= eventsMaxCount - 1;
      const existingEvent =
        this._events.get(getKey(group, name)) ||
        (isFull ? this._events.get(getKey('', otherName)) : null);
      if (existingEvent) return existingEvent;

      const event: JourneyEvent = {
        index: this._events.size,
        name: isFull ? otherName : name,
        group: isFull ? '' : group,
        firstTime: this.getPlayedDuration(),
        count: 0,
        lastValue: null,
      };
      this._events.set(getKey(event.group, event.name), event);
      this._changesCount++;
      return event;
    }
  }

  const getPlayerAnalytics = (
    scene: gdjs.RuntimeScene
  ): gdjs.PlayerAnalytics | null => {
    const game = scene.getGame();
    return game && !game.isInGameEdition() ? game.getPlayerAnalytics() : null;
  };
  gdjs.registerRuntimeSceneLoadedCallback((scene) => {
    const playerAnalytics = getPlayerAnalytics(scene);
    if (playerAnalytics) playerAnalytics.onSceneStarted(scene);
  });
  gdjs.registerRuntimeScenePausedCallback((scene) => {
    const playerAnalytics = getPlayerAnalytics(scene);
    if (playerAnalytics) playerAnalytics.onScenePaused(scene);
  });
  gdjs.registerRuntimeSceneResumedCallback((scene) => {
    const playerAnalytics = getPlayerAnalytics(scene);
    if (playerAnalytics) playerAnalytics.onSceneResumed(scene);
  });
}
