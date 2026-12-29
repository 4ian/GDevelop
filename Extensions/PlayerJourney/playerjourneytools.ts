namespace gdjs {
  export namespace evtTools {
    export namespace playerJourney {
      export const markStepAsReached = (
        runtimeScene: gdjs.RuntimeScene,
        stepName: string
      ): void => {
        runtimeScene
          .getGame()
          .getPlayerJourney()
          .markStepAsReached(runtimeScene.getScene(), stepName);
      };

      export const markStepAsCompleted = (
        runtimeScene: gdjs.RuntimeScene,
        stepName: string
      ): void => {
        runtimeScene.getGame().getPlayerJourney().markStepAsCompleted(stepName);
      };

      export const markStepAsFailed = (
        runtimeScene: gdjs.RuntimeScene,
        stepName: string
      ): void => {
        runtimeScene.getGame().getPlayerJourney().markStepAsFailed(stepName);
      };
    }
  }
}
