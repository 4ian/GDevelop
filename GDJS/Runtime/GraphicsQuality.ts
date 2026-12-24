namespace gdjs {
  // Frames are measured by groups, long enough to not react to a single slow frame.
  const measureDuration = 500;
  const measureMinFramesCount = 8;
  // Longer frames are not caused by the rendering: scene loading, hidden window...
  const ignoredFrameDuration = 250;

  /**
   * Measure the average duration of frames, without the slowest ones.
   * @category Core Engine > Graphics quality
   */
  export class FrameDurationMeter {
    private _lastFrameTime: float | null = null;
    private _frameDurations: Array<float> = [];
    private _measuredDuration: float = 0;

    /**
     * Must be called at each frame.
     * @param time The current time, in milliseconds.
     * @returns The duration of the frame, or null if it must be ignored.
     */
    readFrameDuration(time: float): float | null {
      const frameDuration =
        this._lastFrameTime === null ? Infinity : time - this._lastFrameTime;
      this._lastFrameTime = time;
      if (frameDuration > ignoredFrameDuration) {
        this._reset();
        return null;
      }
      return frameDuration;
    }

    /**
     * @returns The measure if enough frames were added, null otherwise.
     */
    addFrameDuration(
      frameDuration: float
    ): { averageDuration: float; measuredDuration: float } | null {
      this._frameDurations.push(frameDuration);
      this._measuredDuration += frameDuration;
      if (
        this._measuredDuration < measureDuration ||
        this._frameDurations.length < measureMinFramesCount
      ) {
        return null;
      }

      // Ignore the slowest frames: they are hiccups.
      this._frameDurations.sort((a, b) => a - b);
      const keptFramesCount = Math.ceil(this._frameDurations.length * 0.9);
      let averageDuration = 0;
      for (let i = 0; i < keptFramesCount; i++) {
        averageDuration += this._frameDurations[i] / keptFramesCount;
      }
      const measuredDuration = this._measuredDuration;
      this._reset();
      return { averageDuration, measuredDuration };
    }

    private _reset(): void {
      this._frameDurations.length = 0;
      this._measuredDuration = 0;
    }
  }

  /** @category Core Engine > Graphics quality */
  export type GraphicsQuality = 'low' | 'medium' | 'high';

  const graphicsQualities: Array<GraphicsQuality> = ['low', 'medium', 'high'];
  const isGraphicsQuality = (value: string): value is GraphicsQuality =>
    (graphicsQualities as Array<string>).includes(value);

  // Or the maximum framerate of the game, if it's lower.
  const maximumTargetFramerate = 60;
  // The quality is lowered under 48 FPS (for 60 FPS)...
  const slowFrameFactor = 1.25;
  // ...during this number of measures: about 3 seconds.
  const slowMeasuresCountBeforeLowering = 6;

  /**
   * The graphics quality of the game, used by the settings that are "automatic"
   * (like the shadow quality of lights) and by extensions.
   *
   * It starts from a guess made from the device, and is then lowered if the game
   * is too slow. It's never raised by itself during the game, as changing the
   * quality can be visible and make the game freeze for a short time.
   *
   * It must only be used to change how the game looks, not its logic.
   * @category Core Engine > Graphics quality
   */
  export class GraphicsQualityManager {
    private _forcedQuality: GraphicsQuality | null = null;
    private _automaticQuality: GraphicsQuality | null = null;
    private _frameDurationMeter = new gdjs.FrameDurationMeter();
    private _slowMeasuresCount: integer = 0;
    private _isLoweringPostponed: boolean = false;
    private _isLoweringUseless: boolean = false;
    /** The quality and frame duration before the quality was lowered. */
    private _beforeLowering: {
      quality: GraphicsQuality;
      frameDuration: float;
    } | null = null;

    getQuality(): GraphicsQuality {
      if (this._forcedQuality) return this._forcedQuality;
      if (!this._automaticQuality) {
        this._automaticQuality = gdjs.evtTools.common.isMobile()
          ? 'medium'
          : 'high';
      }
      return this._automaticQuality;
    }

    isAtLeast(quality: string): boolean {
      return (
        isGraphicsQuality(quality) &&
        graphicsQualities.indexOf(this.getQuality()) >=
          graphicsQualities.indexOf(quality)
      );
    }

    /**
     * @param quality The quality to use, whatever the speed of the game, or
     * "auto" to go back to the automatic one.
     */
    setQuality(quality: string): void {
      if (quality === 'auto') {
        this._forcedQuality = null;
      } else if (isGraphicsQuality(quality)) {
        this._forcedQuality = quality;
      }
    }

    /**
     * To be called at each frame by something able to make the game faster in a
     * less visible way (like the resolution of the 3D rendering), as long as it
     * can still do it.
     */
    postponeLowering(): void {
      this._isLoweringPostponed = true;
    }

    /**
     * Must be called at each frame.
     * @param time The current time, in milliseconds.
     * @param maximumFramerate The framerate limit of the game, 0 for none.
     */
    update(time: float, maximumFramerate: float): void {
      const frameDuration = this._frameDurationMeter.readFrameDuration(time);
      if (frameDuration === null) {
        this._slowMeasuresCount = 0;
        return;
      }
      const measure = this._frameDurationMeter.addFrameDuration(frameDuration);
      if (!measure || this._forcedQuality || this._isLoweringUseless) return;

      const isLoweringPostponed = this._isLoweringPostponed;
      this._isLoweringPostponed = false;
      const { averageDuration } = measure;
      const targetFramerate =
        maximumFramerate > 0
          ? Math.min(maximumTargetFramerate, maximumFramerate)
          : maximumTargetFramerate;
      if (averageDuration <= (1000 / targetFramerate) * slowFrameFactor) {
        this._slowMeasuresCount = 0;
        this._beforeLowering = null;
        return;
      }
      if (isLoweringPostponed) {
        this._slowMeasuresCount = 0;
        return;
      }
      this._slowMeasuresCount++;
      if (this._slowMeasuresCount < slowMeasuresCountBeforeLowering) return;
      this._slowMeasuresCount = 0;

      const quality = this.getQuality();
      if (quality !== 'low') {
        if (!this._beforeLowering) {
          this._beforeLowering = { quality, frameDuration: averageDuration };
        }
        this._automaticQuality = quality === 'high' ? 'medium' : 'low';
      } else if (this._beforeLowering) {
        if (averageDuration > this._beforeLowering.frameDuration * 0.93) {
          // The game is slowed down by something else, like its events or the
          // framerate of the screen: don't make it uglier for nothing.
          this._automaticQuality = this._beforeLowering.quality;
          this._isLoweringUseless = true;
        }
        this._beforeLowering = null;
      }
    }
  }
}
