// @flow
import { type I18n as I18nType } from '@lingui/core';
import { type AuthenticatedUser } from '../Profile/AuthenticatedUserContext';
import { type SubscriptionAnalyticsMetadata } from '../Profile/Subscription/SubscriptionContext';
import { type ExportPipeline } from '../ExportAndShare/ExportPipeline.flow';
import { runExportPipeline } from '../ExportAndShare/RunExportPipeline';
import { getProjectPropertiesErrors } from '../Utils/ProjectErrorsChecker';
import { waitForBuild } from '../Utils/GDevelopServices/Build';
import { getGame } from '../Utils/GDevelopServices/Game';
import { extractGDevelopApiErrorStatusAndCode } from '../Utils/GDevelopServices/Errors';
import { type ServiceOperationCallResult } from '../Utils/GDevelopServices/ServiceOperations';

/**
 * The service operations that the editor runs itself, as they need the
 * opened project or the interface. They are described by the backend, like
 * the others (`api` is "editor"): only how they run is written here, by id.
 */
export type EditorServiceOperationRunner = (parameters: {
  [string]: any,
}) => Promise<ServiceOperationCallResult>;

export type EditorServiceOperationRunners = {
  [operationId: string]: EditorServiceOperationRunner,
};

export type EditorServiceOperationsDependencies = {|
  getProject: () => ?gdProject,
  getI18n: () => I18nType,
  getAuthenticatedUser: () => AuthenticatedUser,
  getOnlineWebExportPipeline: () => ExportPipeline<
    any,
    any,
    any,
    any,
    any
  > | null,
  ensureExtensionsLoaded: () => Promise<void>,
  openSubscriptionDialog: ({|
    analyticsMetadata: SubscriptionAnalyticsMetadata,
  |}) => void,
|};

export const makeEditorServiceOperationRunners = ({
  getProject,
  getI18n,
  getAuthenticatedUser,
  getOnlineWebExportPipeline,
  ensureExtensionsLoaded,
  openSubscriptionDialog,
}: EditorServiceOperationsDependencies): EditorServiceOperationRunners => {
  // The desktop app uses the same temporary files for every export.
  let isBuilding = false;

  const buildGameForWeb = async (): Promise<ServiceOperationCallResult> => {
    const project = getProject();
    const exportPipeline = getOnlineWebExportPipeline();
    const authenticatedUser = getAuthenticatedUser();
    const { profile, getAuthorizationHeader } = authenticatedUser;
    if (!project) return { success: false, message: 'No project is opened.' };
    if (!exportPipeline || !profile) {
      return { success: false, message: 'The game cannot be built here.' };
    }

    const i18n = getI18n();
    const projectErrors = getProjectPropertiesErrors(i18n, project);
    const errorMessages = Object.keys(projectErrors).flatMap(propertyName =>
      projectErrors[propertyName].map(({ message }) => message)
    );
    if (errorMessages.length) {
      return {
        success: false,
        message: `Fix the properties of the project first: ${errorMessages.join(
          ' '
        )}`,
      };
    }

    try {
      await getGame(
        getAuthorizationHeader,
        profile.id,
        project.getProjectUuid()
      );
    } catch (error) {
      const statusAndCode = extractGDevelopApiErrorStatusAndCode(error);
      return {
        success: false,
        message:
          statusAndCode && statusAndCode.status === 404
            ? 'The game is not registered: call games.registerGame first.'
            : 'The game of this project cannot be read: it may be owned by another user.',
      };
    }

    const { build } = await runExportPipeline({
      exportPipeline,
      exportPipelineContext: {
        project,
        exportState: exportPipeline.getInitialExportState(project),
        updateStepProgress: () => {},
        i18n,
      },
      authenticatedUser,
      ensureExtensionsLoaded,
      onStep: () => {},
      payWithCredits: false,
    });
    if (!build) throw new Error('No build was launched.');

    const finishedBuild = await waitForBuild(
      getAuthorizationHeader,
      profile.id,
      build.id,
      { timeoutInMs: 10 * 60 * 1000, delayInMs: 2000 }
    );
    // The build counts in the quota of the user.
    authenticatedUser.onRefreshLimits();
    return finishedBuild.status === 'complete'
      ? { success: true, data: finishedBuild, nextPageUri: null }
      : {
          success: false,
          message: `The build ${finishedBuild.id} failed.`,
        };
  };

  return {
    'builds.buildGameForWeb': async () => {
      if (isBuilding) {
        return { success: false, message: 'A build is already in progress.' };
      }
      isBuilding = true;
      try {
        return await buildGameForWeb();
      } catch (error) {
        return {
          success: false,
          message: `The game could not be built: ${error.message}`,
        };
      } finally {
        isBuilding = false;
      }
    },

    'account.openSubscriptionDialog': async () => {
      openSubscriptionDialog({
        analyticsMetadata: {
          reason: 'Suggested by the AI agent',
          placementId: 'ai-agent-suggestion',
        },
      });
      return {
        success: true,
        data: 'The dialog is shown to the user: they choose there.',
        nextPageUri: null,
      };
    },
  };
};
