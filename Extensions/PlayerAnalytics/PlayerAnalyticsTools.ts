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
          .getPlayerAnalytics()
          .markStepAsReached(runtimeScene.getScene(), stepName, groupName);
      };

      export const markStepAsCompleted = (
        runtimeScene: gdjs.RuntimeScene,
        stepName: string,
        groupName?: string
      ): void => {
        runtimeScene
          .getGame()
          .getPlayerAnalytics()
          .markStepAsCompleted(stepName, groupName);
      };

      export const markStepAsFailed = (
        runtimeScene: gdjs.RuntimeScene,
        stepName: string,
        groupName?: string
      ): void => {
        runtimeScene
          .getGame()
          .getPlayerAnalytics()
          .markStepAsFailed(stepName, groupName);
      };

      export const recordEvent = (
        runtimeScene: gdjs.RuntimeScene,
        eventName: string,
        groupName?: string
      ): void => {
        runtimeScene
          .getGame()
          .getPlayerAnalytics()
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
          .getPlayerAnalytics()
          .recordEvent(eventName, groupName, value);
      };
    }
  }
}
