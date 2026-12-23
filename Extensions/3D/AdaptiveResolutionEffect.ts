namespace gdjs {
  interface AdaptiveResolutionNetworkSyncData {
    f: number;
    min: number;
    max: number;
    r?: number;
  }

  // Frames are measured by groups, long enough to not react to a single slow frame.
  const measureDuration = 500;
  const measureMinFramesCount = 8;
  // Longer frames are not caused by the rendering: scene loading, hidden window...
  const ignoredFrameDuration = 250;
  // Frames drawn just after a change of resolution are slower.
  const ignoredFramesCountAfterChange = 5;
  const resolutionStep = 0.05;
  // Try a higher resolution when the game was fast enough during this time (in
  // milliseconds). It's doubled each time the higher resolution was too slow.
  const initialRaiseDelay = 4000;
  const maximumRaiseDelay = 60000;
  // A higher resolution was too slow if the game slows down within this time.
  const raiseTrialDuration = 3000;
  // When a lower resolution doesn't make the game faster (it's slowed down by
  // something else, like its events or the framerate of the screen), the time
  // to wait before trying again is multiplied by this, up to a maximum.
  const retryDelayFactor = 2;
  const maximumRetryDelay = 600000;

  /**
   * Choose the resolution of the 3D rendering from the duration of the frames.
   *
   * There is no way to know how fast the rendering could be when the game
   * reaches the framerate of the screen, so higher resolutions are tried.
   */
  class AdaptiveResolution {
    targetFramerate: float = 60;
    minimumScale: float = 0.6;
    maximumScale: float = 1;
    /**
     * Time to wait, in milliseconds, before lowering the resolution again after
     * it was useless for the first time.
     */
    initialRetryDelay: float = 30000;

    private _scale: float = 1;
    private _lastFrameTime: float | null = null;
    private _framesToIgnoreCount: integer = 0;
    private _frameDurations: Array<float> = [];
    private _measuredDuration: float = 0;
    private _slowMeasuresCount: integer = 0;
    private _fastDuration: float = 0;
    private _raiseDelay: float = initialRaiseDelay;
    private _timeSinceRaise: float = Infinity;
    /** The scale and frame duration before the resolution was lowered. */
    private _beforeLowering: { scale: float; frameDuration: float } | null =
      null;
    private _loweringPauseDuration: float = 0;
    private _uselessLoweringsCount: integer = 0;

    getScale(): float {
      return Math.max(
        Math.min(this._scale, this.maximumScale),
        Math.min(this.minimumScale, this.maximumScale)
      );
    }

    /**
     * Forget the previous attempts, so that settings changed during the game
     * are used right away.
     */
    resetDelays(): void {
      this._raiseDelay = initialRaiseDelay;
      this._timeSinceRaise = Infinity;
      this._beforeLowering = null;
      this._loweringPauseDuration = 0;
      this._uselessLoweringsCount = 0;
    }

    /**
     * Must be called at each frame.
     * @param time The current time, in milliseconds.
     * @param maximumFramerate The framerate limit of the game, 0 for none.
     */
    update(time: float, maximumFramerate: float): void {
      const frameDuration =
        this._lastFrameTime === null ? Infinity : time - this._lastFrameTime;
      this._lastFrameTime = time;
      if (frameDuration > ignoredFrameDuration) {
        this._resetMeasure();
        return;
      }
      this._timeSinceRaise += frameDuration;
      this._loweringPauseDuration = Math.max(
        0,
        this._loweringPauseDuration - frameDuration
      );
      if (this._framesToIgnoreCount > 0) {
        this._framesToIgnoreCount--;
        return;
      }
      this._frameDurations.push(frameDuration);
      this._measuredDuration += frameDuration;
      if (
        this._measuredDuration < measureDuration ||
        this._frameDurations.length < measureMinFramesCount
      ) {
        return;
      }

      // Ignore the slowest frames: they are hiccups.
      this._frameDurations.sort((a, b) => a - b);
      const keptFramesCount = Math.ceil(this._frameDurations.length * 0.9);
      let averageDuration = 0;
      for (let i = 0; i < keptFramesCount; i++) {
        averageDuration += this._frameDurations[i] / keptFramesCount;
      }
      const measuredDuration = this._measuredDuration;
      this._resetMeasure();
      const targetFramerate =
        maximumFramerate > 0
          ? Math.min(this.targetFramerate, maximumFramerate)
          : this.targetFramerate;
      this._adapt(
        averageDuration,
        1000 / Math.max(targetFramerate, 1),
        measuredDuration
      );
    }

    private _resetMeasure(): void {
      this._frameDurations.length = 0;
      this._measuredDuration = 0;
    }

    private _adapt(
      frameDuration: float,
      targetFrameDuration: float,
      measuredDuration: float
    ): void {
      const scale = this.getScale();
      if (frameDuration > targetFrameDuration * 1.12) {
        this._fastDuration = 0;
        this._slowMeasuresCount++;
        if (this._slowMeasuresCount < 2) return;

        if (this._timeSinceRaise < raiseTrialDuration) {
          this._raiseDelay = Math.min(this._raiseDelay * 2, maximumRaiseDelay);
          this._timeSinceRaise = Infinity;
        }
        if (scale > this.minimumScale) {
          if (this._loweringPauseDuration > 0) return;
          if (!this._beforeLowering) {
            this._beforeLowering = { scale, frameDuration };
          }
          // The rendering time mostly depends on the number of pixels.
          const neededScale =
            scale * Math.sqrt(targetFrameDuration / frameDuration);
          this._setScale(
            Math.min(
              Math.max(neededScale, scale * 0.75),
              scale - resolutionStep
            )
          );
        } else if (this._beforeLowering) {
          if (frameDuration > this._beforeLowering.frameDuration * 0.93) {
            // Lowering the resolution was useless: the game is not slowed down
            // by the number of pixels.
            this._setScale(this._beforeLowering.scale);
            this._loweringPauseDuration = Math.min(
              this.initialRetryDelay *
                Math.pow(retryDelayFactor, this._uselessLoweringsCount),
              Math.max(maximumRetryDelay, this.initialRetryDelay)
            );
            this._uselessLoweringsCount++;
          } else {
            this._uselessLoweringsCount = 0;
          }
          this._beforeLowering = null;
        }
        return;
      }

      this._slowMeasuresCount = 0;
      if (this._beforeLowering) {
        // Lowering the resolution made the game fast enough.
        this._beforeLowering = null;
        this._uselessLoweringsCount = 0;
      }
      this._fastDuration += measuredDuration;
      if (scale < this.maximumScale && this._fastDuration >= this._raiseDelay) {
        this._setScale(scale + resolutionStep);
        this._timeSinceRaise = 0;
      }
    }

    private _setScale(scale: float): void {
      // Rounded down (with a margin for the precision of numbers).
      this._scale = Math.floor(scale / resolutionStep + 0.001) * resolutionStep;
      this._scale = Math.max(
        this.minimumScale,
        Math.min(this._scale, this.maximumScale)
      );
      this._framesToIgnoreCount = ignoredFramesCountAfterChange;
      this._slowMeasuresCount = 0;
      this._fastDuration = 0;
    }
  }

  gdjs.PixiFiltersTools.registerFilterCreator(
    'Scene3D::AdaptiveResolution',
    new (class implements gdjs.PixiFiltersTools.FilterCreator {
      makeFilter(
        target: EffectsTarget,
        effectData: EffectData
      ): gdjs.PixiFiltersTools.Filter {
        if (typeof THREE === 'undefined') {
          return new gdjs.PixiFiltersTools.EmptyFilter();
        }
        return new (class implements gdjs.PixiFiltersTools.Filter {
          private _adaptiveResolution = new AdaptiveResolution();
          private _isEnabled: boolean = false;

          isEnabled(target: EffectsTarget): boolean {
            return this._isEnabled;
          }
          setEnabled(target: EffectsTarget, enabled: boolean): boolean {
            if (this._isEnabled === enabled) {
              return true;
            }
            if (enabled) {
              return this.applyEffect(target);
            } else {
              return this.removeEffect(target);
            }
          }
          applyEffect(target: EffectsTarget): boolean {
            if (!(target instanceof gdjs.Layer)) {
              return false;
            }
            this._isEnabled = true;
            return true;
          }
          removeEffect(target: EffectsTarget): boolean {
            if (!(target instanceof gdjs.Layer)) {
              return false;
            }
            target.getRenderer().set3DResolutionScale(null);
            this._isEnabled = false;
            return true;
          }
          updatePreRender(target: gdjs.EffectsTarget): any {
            if (!(target instanceof gdjs.Layer)) {
              return;
            }
            const game = target.getRuntimeScene().getGame();
            // The editor must always be sharp.
            if (game.isInGameEdition()) {
              return;
            }
            this._adaptiveResolution.update(
              performance.now(),
              game.getMaximumFps()
            );
            target
              .getRenderer()
              .set3DResolutionScale(this._adaptiveResolution.getScale());
          }
          updateDoubleParameter(parameterName: string, value: number): void {
            // Events can set the same value at each frame.
            const previousValue = this.getDoubleParameter(parameterName);
            if (parameterName === 'targetFramerate') {
              this._adaptiveResolution.targetFramerate = value;
            } else if (parameterName === 'minimumResolution') {
              this._adaptiveResolution.minimumScale =
                gdjs.evtTools.common.clamp(value / 100, 0.1, 1);
            } else if (parameterName === 'maximumResolution') {
              this._adaptiveResolution.maximumScale =
                gdjs.evtTools.common.clamp(value / 100, 0.1, 1);
            } else if (parameterName === 'retryDelay') {
              this._adaptiveResolution.initialRetryDelay =
                Math.max(1, value) * 1000;
            }
            if (this.getDoubleParameter(parameterName) !== previousValue) {
              this._adaptiveResolution.resetDelays();
            }
          }
          getDoubleParameter(parameterName: string): number {
            if (parameterName === 'targetFramerate') {
              return this._adaptiveResolution.targetFramerate;
            } else if (parameterName === 'minimumResolution') {
              return this._adaptiveResolution.minimumScale * 100;
            } else if (parameterName === 'maximumResolution') {
              return this._adaptiveResolution.maximumScale * 100;
            } else if (parameterName === 'retryDelay') {
              return this._adaptiveResolution.initialRetryDelay / 1000;
            }
            return 0;
          }
          updateStringParameter(parameterName: string, value: string): void {}
          updateColorParameter(parameterName: string, value: number): void {}
          getColorParameter(parameterName: string): number {
            return 0;
          }
          updateBooleanParameter(parameterName: string, value: boolean): void {}
          getNetworkSyncData(): AdaptiveResolutionNetworkSyncData {
            return {
              f: this._adaptiveResolution.targetFramerate,
              min: this._adaptiveResolution.minimumScale,
              max: this._adaptiveResolution.maximumScale,
              r: this._adaptiveResolution.initialRetryDelay,
            };
          }
          updateFromNetworkSyncData(data: AdaptiveResolutionNetworkSyncData) {
            this._adaptiveResolution.targetFramerate = data.f;
            this._adaptiveResolution.minimumScale = data.min;
            this._adaptiveResolution.maximumScale = data.max;
            if (data.r !== undefined) {
              this._adaptiveResolution.initialRetryDelay = data.r;
            }
          }
        })();
      }
    })()
  );
}
