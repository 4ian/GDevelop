// @ts-check

// This file is called before all tests (but after GDJS is loaded).
// Disable a few logs that are too verbose:
gdjs.Logger.getDefaultConsoleLoggerOutput().discardGroup('Firebase (setup)');
gdjs.Logger.getDefaultConsoleLoggerOutput().discardGroup('RuntimeScene (setup warnings)');
gdjs.Logger.getDefaultConsoleLoggerOutput().discardGroup('Player Authentication');

gdjs.multiplayer.disableMultiplayerForTesting = true;

// Chrome only keeps 16 WebGL contexts: the oldest ones, from the games of the
// previous tests, are lost when new ones are created. PixiJS and Three.js then
// ask to restore them (with `preventDefault`), which Chrome does all at once
// when others are garbage collected. This makes the most recent ones be lost,
// including the one of the running test, which then draws nothing.
// So never restore a lost context.
const originalGetContext = HTMLCanvasElement.prototype.getContext;
/** @type {WeakSet<HTMLCanvasElement>} */
const canvasesNeverRestored = new WeakSet();
// @ts-ignore - the overloads of `getContext` can't be expressed here.
HTMLCanvasElement.prototype.getContext = function (contextId, options) {
  if (!canvasesNeverRestored.has(this)) {
    canvasesNeverRestored.add(this);
    this.addEventListener(
      'webglcontextlost',
      (event) => {
        event.preventDefault = () => {};
      },
      // Called before the listeners of PixiJS and Three.js, already added.
      { capture: true }
    );
  }
  return originalGetContext.call(this, contextId, options);
};
