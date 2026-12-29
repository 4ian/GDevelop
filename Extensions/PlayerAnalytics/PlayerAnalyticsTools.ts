namespace gdjs {
  export namespace evtTools {
    export namespace playerAnalytics {
      export const markStepAsReached = (
        runtimeScene: gdjs.RuntimeScene,
        stepName: string,
        groupName?: string
      ): void => {
        runtimeScene
          .getGame()
          .getPlayerJourney()
          .markStepAsReached(runtimeScene.getScene(), stepName, groupName);
      };

      export const markStepAsCompleted = (
        runtimeScene: gdjs.RuntimeScene,
        stepName: string,
        groupName?: string
      ): void => {
        runtimeScene
          .getGame()
          .getPlayerJourney()
          .markStepAsCompleted(stepName, groupName);
      };

      export const markStepAsFailed = (
        runtimeScene: gdjs.RuntimeScene,
        stepName: string,
        groupName?: string
      ): void => {
        runtimeScene
          .getGame()
          .getPlayerJourney()
          .markStepAsFailed(stepName, groupName);
      };

      export const recordEvent = (
        runtimeScene: gdjs.RuntimeScene,
        eventName: string,
        groupName?: string
      ): void => {
        runtimeScene
          .getGame()
          .getPlayerJourney()
          .recordEvent(eventName, groupName);
      };

      export const recordEventWithValue = (
        runtimeScene: gdjs.RuntimeScene,
        eventName: string,
        value: float,
        groupName?: string
      ): void => {
        runtimeScene
          .getGame()
          .getPlayerJourney()
          .recordEvent(eventName, groupName, value);
      };
    }
  }
}
