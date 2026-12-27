// @flow
import { type I18n as I18nType } from '@lingui/core';
import { type AuthenticatedUser } from '../Profile/AuthenticatedUserContext';
import { type SubscriptionAnalyticsMetadata } from '../Profile/Subscription/SubscriptionContext';
import { type ExportPipeline } from '../ExportAndShare/ExportPipeline.flow';
import { runExportPipeline } from '../ExportAndShare/RunExportPipeline';
import { getProjectPropertiesErrors } from '../Utils/ProjectErrorsChecker';
import { waitForBuild } from '../Utils/GDevelopServices/Build';
import { getGame } from '../Utils/GDevelopServices/Game';
import { getCloudProject } from '../Utils/GDevelopServices/Project';
import { transformCloudProjectsIntoFileMetadataWithStorageProviderName } from '../MainFrame/EditorContainers/HomePage/CreateSection/utils';
import { type OpenProject } from '../MainFrame/OpenProjectContext';
import { delay } from '../Utils/Delay';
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
  getOpenProject: () => OpenProject | null,
  // For the AI of GDevelop: its chat follows the project it opens. Set to
  // true while a project is being opened, and back to false by the chat.
  isAiOpeningProjectRef?: { current: boolean },
  // Asks the user before a project replaces the one they have opened.
  confirmReplacingOpenedProject: ({|
    openedProjectName: string,
    projectName: string,
  |}) => Promise<boolean>,
|};

const waitForOpenedProjectToChange = async (
  getProject: () => ?gdProject,
  previousProject: ?gdProject
): Promise<?gdProject> => {
  // The project is in the state of the editor a moment after it is opened.
  for (let attempt = 0; attempt < 50; attempt++) {
    const project = getProject();
    if (project && project !== previousProject) return project;
    await delay(100);
  }
  return null;
};

export const makeEditorServiceOperationRunners = ({
  getProject,
  getI18n,
  getAuthenticatedUser,
  getOnlineWebExportPipeline,
  ensureExtensionsLoaded,
  openSubscriptionDialog,
  getOpenProject,
  isAiOpeningProjectRef,
  confirmReplacingOpenedProject,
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
      ? { success: true, data: finishedBuild, links: {} }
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
        links: {},
      };
    },

    'projects.openProject': async ({ projectId }) => {
      const openProject = getOpenProject();
      if (!openProject) {
        return { success: false, message: 'A project cannot be opened here.' };
      }
      const cloudProject = await getCloudProject(
        getAuthenticatedUser(),
        projectId
      ).catch(() => null);
      const [
        fileMetadataAndStorageProviderName,
      ] = transformCloudProjectsIntoFileMetadataWithStorageProviderName(
        cloudProject ? [cloudProject] : []
      );
      if (!cloudProject || !fileMetadataAndStorageProviderName) {
        return {
          success: false,
          message: `No project "${projectId}" can be opened: find the projects with projects.listProjects (one in the trash must be restored first).`,
        };
      }

      if (!cloudProject.currentVersion) {
        return {
          success: false,
          message: `The project "${
            cloudProject.name
          }" was never saved (it has no \`currentVersion\`): there is nothing to open. Do not try again.`,
        };
      }

      const openedProject = getProject();
      if (
        openedProject &&
        !(await confirmReplacingOpenedProject({
          openedProjectName: openedProject.getName(),
          projectName: cloudProject.name,
        }))
      ) {
        return {
          success: false,
          message: 'The user refused to open this project. Do not try again.',
        };
      }

      if (isAiOpeningProjectRef) isAiOpeningProjectRef.current = true;
      await openProject(fileMetadataAndStorageProviderName, {
        ignoreUnsavedChanges: true,
        forceOpenAskAiEditor: !!isAiOpeningProjectRef,
      });
      const project = await waitForOpenedProjectToChange(
        getProject,
        openedProject
      );
      if (!project && isAiOpeningProjectRef) {
        isAiOpeningProjectRef.current = false;
      }
      return project
        ? {
            success: true,
            data: cloudProject,
            links: {},
            openedProject: project,
          }
        : {
            success: false,
            message:
              'The project could not be opened: the user was shown the error. Do not try again.',
          };
    },
  };
};
