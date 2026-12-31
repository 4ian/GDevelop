// @flow
import { type I18n as I18nType } from '@lingui/core';
import { type AuthenticatedUser } from '../Profile/AuthenticatedUserContext';
import { type SubscriptionAnalyticsMetadata } from '../Profile/Subscription/SubscriptionContext';
import { type ExportPipeline } from '../ExportAndShare/ExportPipeline.flow';
import { type BuildStep } from '../ExportAndShare/Builds/BuildStepsProgress';
import { runExportPipeline } from '../ExportAndShare/RunExportPipeline';
import { uploadBlobFile } from '../ExportAndShare/BrowserExporters/BrowserFileUploader';
import {
  waitForBuild,
  type Build,
  type BuildType,
} from '../Utils/GDevelopServices/Build';
import {
  getGame,
  getGameUrl,
  updateGame,
  createGameResourceSignedUrls,
  type Game,
  type GameUpdatePayload,
} from '../Utils/GDevelopServices/Game';
import { type Limits } from '../Utils/GDevelopServices/Usage';
import { getCloudProject } from '../Utils/GDevelopServices/Project';
import { transformCloudProjectsIntoFileMetadataWithStorageProviderName } from '../MainFrame/EditorContainers/HomePage/CreateSection/utils';
import { type OpenProject } from '../MainFrame/OpenProjectContext';
import { delay } from '../Utils/Delay';
import { downloadUrlsToBlobs } from '../Utils/BlobDownloader';
import ResourcesLoader from '../ResourcesLoader';
import { getGameplayTestScreenshotFileDataUrl } from './GameplayTestTools';
import { extractGDevelopApiErrorStatusAndCode } from '../Utils/GDevelopServices/Errors';
import {
  type ServiceOperationCallResult,
  type ServiceOperationEffect,
} from '../Utils/GDevelopServices/ServiceOperations';
import {
  getProjectBuildProblems,
  type ProjectBuildProblem,
} from './ProjectBuildCheck';

/**
 * The service operations that the editor runs itself, as they need the
 * opened project or the interface. They are described by the backend, like
 * the others (`api` is "editor"): only how they run is written here, by id.
 */
export type EditorServiceOperationRunner = (
  parameters: { [string]: any },
  {|
    // For an operation whose effect depends on what it finds (a change of a
    // game which is public): asks the user, like for the effect of a call.
    confirm: (effect: ServiceOperationEffect) => Promise<boolean>,
  |}
) => Promise<ServiceOperationCallResult>;

export type EditorServiceOperationRunners = {
  [operationId: string]: EditorServiceOperationRunner,
};

export type EditorServiceOperationsDependencies = {|
  getProject: () => ?gdProject,
  getI18n: () => I18nType,
  getAuthenticatedUser: () => AuthenticatedUser,
  getOnlineExportPipeline: (
    buildType: BuildType
  ) => ExportPipeline<any, any, any, any, any> | null,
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

// iOS is not there: its build needs signing credentials chosen by the user
// in the Share dialog.
const buildTypeByTarget: { [target: string]: BuildType } = {
  web: 'web-build',
  androidApk: 'cordova-build',
  androidAppBundle: 'cordova-build',
  winExe: 'electron-build',
  winZip: 'electron-build',
  macZip: 'electron-build',
  linuxAppImage: 'electron-build',
};

// A web build is usually complete in a minute: it is waited for. The others
// take minutes: they are followed by the agent.
const WEB_BUILD_MAX_WAIT_IN_MS = 2 * 60 * 1000;

const quotaPeriodNames = {
  '1day': 'a day',
  '7days': 'a week',
  '30days': 'a month',
};

const getTargets = (parameters: { [string]: any }): Array<string> =>
  Array.isArray(parameters.targets)
    ? parameters.targets
    : typeof parameters.targets === 'string'
    ? [parameters.targets]
    : [];

const getUnknownTargetsMessage = (targets: Array<string>): string | null => {
  const unknownTargets = targets.filter(target => !buildTypeByTarget[target]);
  return unknownTargets.length
    ? `Unknown targets: ${unknownTargets.join(
        ', '
      )}. The targets are: ${Object.keys(buildTypeByTarget).join(
        ', '
      )}. A build for iOS is launched by the user, from the Share dialog.`
    : null;
};

/**
 * Why a build cannot be launched with what the plan and the credits of the
 * user allow, and what to do then (nothing when it can, or when the limits
 * are not known: the build service checks them too).
 */
export const getBuildQuotaProblem = ({
  limits,
  buildType,
  payWithCredits,
}: {|
  limits: ?Limits,
  buildType: BuildType,
  payWithCredits: boolean,
|}): ProjectBuildProblem | null => {
  const quota = limits ? limits.quotas[buildType] : null;
  if (!limits || !quota || !quota.limitReached) return null;
  const price = limits.credits.prices[buildType];
  const priceInCredits = price ? price.priceInCredits : 0;
  const balance = limits.credits.userBalance.amount;
  const hasEnoughCredits = priceInCredits > 0 && balance >= priceInCredits;
  if (payWithCredits && hasEnoughCredits) return null;
  const quotaReachedMessage = `The ${
    quota.max
  } builds of this kind that the plan of the user gives ${
    quotaPeriodNames[quota.period]
  } are used.`;
  // Web builds have no price: the build service refuses credits for them.
  if (!priceInCredits) {
    return {
      severity: 'error',
      problem: `${quotaReachedMessage} Credits cannot pay for a build of this kind.`,
      fix:
        'Tell the user to try again later, or call account.openSubscriptionDialog to show them the plans giving more builds.',
    };
  }
  return {
    severity: 'error',
    problem: `${quotaReachedMessage} A build paid with credits costs ${priceInCredits} credits: the user has ${balance}.`,
    fix: hasEnoughCredits
      ? 'Call builds.buildGame with payWithCredits: true (the user is asked to confirm), or account.openSubscriptionDialog to show them the plans giving more builds.'
      : 'Tell the user they can buy credits from their profile in GDevelop, or call account.openSubscriptionDialog to show them the plans giving more builds.',
  };
};

const FIRST_WEB_BUILD_PUBLICATION_DELAY_IN_MS = 2000;

/**
 * What a complete web build is for the players: the build service puts the
 * first build of a game on its gd.games page itself, without a call of
 * games.updateGame.
 */
const getCompleteWebBuildMessage = (
  build: Build,
  game: Game | null
): string => {
  const playUrlMessage =
    'The build is complete: its playUrl is a private link to play the game.';
  if (!game) {
    return `${playUrlMessage} The game could not be read: games.getGame tells if this build is on its gd.games page (its publicWebBuildId).`;
  }
  if (game.publicWebBuildId !== build.id) {
    return `${playUrlMessage} ${
      game.publicWebBuildId
        ? 'The gd.games page of the game still has its previous build.'
        : 'The game has no build on its gd.games page.'
    } To put this one on it, call games.updateGame with publicWebBuildId "${
      build.id
    }".`;
  }
  return `The build is complete. As the first build of the game, it was put on its gd.games page, public to anyone with the link: ${getGameUrl(
    game
  ) || ''}. The game is ${
    game.discoverable
      ? 'listed on gd.games (discoverable).'
      : 'not listed on gd.games: games.updateGame with discoverable true lists it.'
  } games.updateGame with publicWebBuildId null removes the build from the page.`;
};

const failedStepMessages: { [BuildStep]: string } = {
  'resources-download':
    'A file of a resource could not be downloaded: find the resources without a file with builds.checkProject.',
  upload: 'The game could not be uploaded: try again later.',
};

const imageContentTypesByExtension: { [extension: string]: string } = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

type ImageFile = {| blob: Blob, contentType: string |};

/**
 * The image that an agent gives as a "file": an https URL, the "file" of a
 * screenshot of a gameplay test, or the name of a resource of the opened
 * project (what the tools adding an attached file or creating an image give
 * back).
 */
const getImageFile = async (
  file: string,
  project: ?gdProject
): Promise<
  | {| imageFile: ImageFile, message?: void |}
  | {| imageFile?: void, message: string |}
> => {
  const isUrl = /^https:\/\//.test(file);
  const screenshotDataUrl = isUrl
    ? null
    : getGameplayTestScreenshotFileDataUrl(file);
  if (
    !isUrl &&
    !screenshotDataUrl &&
    (!project || !project.getResourcesManager().hasResource(file))
  ) {
    return {
      message: `"${file}" is not a file: give an https URL, the "file" of a screenshot of run_gameplay_test (run the test again if it is old), or the name of an image resource of the opened project (inspect_project_properties_resources lists them).`,
    };
  }
  const url =
    screenshotDataUrl ||
    (isUrl || !project
      ? file
      : ResourcesLoader.getResourceFullUrl(project, file, {}));
  const [{ blob }] = await downloadUrlsToBlobs({
    urlContainers: [{ url }],
    onProgress: () => {},
  });
  if (!blob) {
    return {
      message: `The file "${file}" could not be downloaded${
        isUrl
          ? ' (its website may not allow it): ask the user to attach the image, add it as a resource, and give the name of the resource'
          : ''
      }.`,
    };
  }
  const extensionMatch = url.split(/[?#]/)[0].match(/\.(\w+)$/);
  // A file read from the disk has no type: its extension tells it. A
  // download with another type (the page of an error) is not an image.
  const hasNoType = !blob.type || blob.type === 'application/octet-stream';
  const contentType = Object.values(imageContentTypesByExtension).includes(
    blob.type
  )
    ? blob.type
    : hasNoType && extensionMatch
    ? imageContentTypesByExtension[extensionMatch[1].toLowerCase()]
    : null;
  return contentType
    ? { imageFile: { blob, contentType } }
    : {
        message:
          isUrl && /^text\//.test(blob.type)
            ? `"${file}" is not an image: a web page cannot be used; give an image URL, a screenshot file or a resource.`
            : `"${file}" is not a PNG, JPEG or WEBP image.`,
      };
};

const uploadGameImage = async (
  uploadType: 'game-thumbnail' | 'game-screenshot',
  { blob, contentType }: ImageFile
): Promise<string> => {
  const { signedUrls } = await createGameResourceSignedUrls({
    uploadType,
    files: [{ contentType }],
  });
  if (!signedUrls || !signedUrls.length) {
    throw new Error('No signed url returned');
  }
  const { signedUrl, publicUrl } = signedUrls[0];
  await uploadBlobFile(blob, { signedUrl, contentType }, () => {});
  return publicUrl;
};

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
  getOnlineExportPipeline,
  ensureExtensionsLoaded,
  openSubscriptionDialog,
  getOpenProject,
  isAiOpeningProjectRef,
  confirmReplacingOpenedProject,
}: EditorServiceOperationsDependencies): EditorServiceOperationRunners => {
  // The desktop app uses the same temporary files for every export.
  let isBuilding = false;

  // Null when the game of the project can be built by the user.
  const getGameRegistrationProblem = async (
    project: gdProject
  ): Promise<ProjectBuildProblem | null> => {
    const { profile, getAuthorizationHeader } = getAuthenticatedUser();
    if (!profile) return null;
    try {
      await getGame(
        getAuthorizationHeader,
        profile.id,
        project.getProjectUuid()
      );
      return null;
    } catch (error) {
      const statusAndCode = extractGDevelopApiErrorStatusAndCode(error);
      return statusAndCode && statusAndCode.status === 404
        ? {
            severity: 'error',
            problem: 'The game is not registered.',
            fix: 'Call games.registerGame first.',
          }
        : {
            severity: 'error',
            problem:
              'The game of this project cannot be read: it may be owned by another user.',
            fix: 'Tell the user: only the owner of a game builds it.',
          };
    }
  };

  const getGameAfterWebBuild = async (gameId: string): Promise<Game | null> => {
    const { profile, getAuthorizationHeader } = getAuthenticatedUser();
    if (!profile) return null;
    try {
      const game = await getGame(getAuthorizationHeader, profile.id, gameId);
      if (game.publicWebBuildId) return game;
      // The build service sets the first build of a game as its public
      // build a moment after the build is complete.
      await delay(FIRST_WEB_BUILD_PUBLICATION_DELAY_IN_MS);
      return await getGame(getAuthorizationHeader, profile.id, gameId);
    } catch (error) {
      return null;
    }
  };

  const buildGame = async (
    targets: Array<string>,
    askedToPayWithCredits: boolean
  ): Promise<ServiceOperationCallResult> => {
    const project = getProject();
    const authenticatedUser = getAuthenticatedUser();
    const { profile, getAuthorizationHeader, limits } = authenticatedUser;
    if (!project) return { success: false, message: 'No project is opened.' };

    const unknownTargetsMessage = getUnknownTargetsMessage(targets);
    if (unknownTargetsMessage || !targets.length) {
      return {
        success: false,
        message:
          unknownTargetsMessage ||
          `Missing "targets": one or several of ${Object.keys(
            buildTypeByTarget
          ).join(', ')}.`,
      };
    }
    const buildType = buildTypeByTarget[targets[0]];
    if (targets.some(target => buildTypeByTarget[target] !== buildType)) {
      return {
        success: false,
        message:
          'These targets are not made by the same build: call builds.buildGame once for "web", once for the Android targets, once for the desktop targets (winExe, winZip, macZip, linuxAppImage).',
      };
    }
    const exportPipeline = getOnlineExportPipeline(buildType);
    if (!exportPipeline || !profile) {
      return { success: false, message: 'The game cannot be built here.' };
    }

    const i18n = getI18n();
    const blockingProblems = [
      ...getProjectBuildProblems({
        project,
        i18n,
        buildTypes: [buildType],
      }).filter(({ severity }) => severity === 'error'),
      await getGameRegistrationProblem(project),
      getBuildQuotaProblem({
        limits,
        buildType,
        payWithCredits: askedToPayWithCredits,
      }),
    ].filter(Boolean);
    if (blockingProblems.length) {
      return {
        success: false,
        message: blockingProblems
          .map(({ problem, fix }) => `${problem} ${fix}`)
          .join(' '),
      };
    }
    // Credits are only used once the builds of the plan are: a build paid
    // with credits while some are left would cost the user for nothing.
    const quota = limits ? limits.quotas[buildType] : null;
    const payWithCredits =
      askedToPayWithCredits && (!quota || quota.limitReached);

    let step: BuildStep = '';
    let build: Build | null = null;
    try {
      const exportOutput = await runExportPipeline({
        exportPipeline,
        exportPipelineContext: {
          project,
          exportState:
            buildType === 'web-build'
              ? exportPipeline.getInitialExportState(project)
              : { ...exportPipeline.getInitialExportState(project), targets },
          updateStepProgress: () => {},
          i18n,
        },
        authenticatedUser,
        ensureExtensionsLoaded,
        onStep: newStep => {
          step = newStep;
        },
        payWithCredits,
      });
      build = exportOutput.build;
    } catch (error) {
      const statusAndCode = extractGDevelopApiErrorStatusAndCode(error);
      const code = statusAndCode ? statusAndCode.code : null;
      return {
        success: false,
        message:
          code === 'build-creation/quota-exceeded'
            ? 'The builds of this kind that the plan of the user gives are used (account.getLimits tells how many). Call builds.buildGame with payWithCredits: true (the user is asked to confirm), or account.openSubscriptionDialog to show them the plans giving more builds.'
            : code === 'build-creation/insufficient-funds'
            ? 'The user does not have enough credits for this build (account.getLimits gives the price and their credits). Tell them they can buy credits from their profile in GDevelop, or call account.openSubscriptionDialog to show them the plans giving more builds.'
            : code === 'build-creation/too-many-builds-in-progress'
            ? 'The user already has several web builds in progress. Do not call builds.buildGame again in a loop: wait for one of them to finish (builds.listBuilds gives their status) before starting another one.'
            : code === 'build-creation/rate-limited'
            ? 'The user made too many web builds in the last hour. Do not retry now, nor in a loop: tell the user to try again later. Neither credits nor another plan change this limit.'
            : `The game could not be built (step "${step}"): ${
                error.message
              }. ${failedStepMessages[step] || ''}`.trim(),
      };
    }
    if (!build) throw new Error('No build was launched.');
    // The build counts in the quota of the user, or used their credits.
    authenticatedUser.onRefreshLimits();

    const paidMessage = payWithCredits ? 'Credits were used for it. ' : '';
    const pendingResult: ServiceOperationCallResult = {
      success: true,
      data: build,
      links: {},
      message: `${paidMessage}The build is started and not finished: it takes ${
        buildType === 'web-build' ? 'a few minutes' : '5 to 15 minutes'
      }. Tell it to the user and go on with the rest. Read it later with builds.getBuild({ id: "${
        build.id
      }" }): when its status is "complete", its downloadUrls are the links to give to the user.`,
    };
    if (buildType !== 'web-build') return pendingResult;

    const finishedBuild = await waitForBuild(
      getAuthorizationHeader,
      profile.id,
      build.id,
      { timeoutInMs: WEB_BUILD_MAX_WAIT_IN_MS, delayInMs: 2000 }
    ).catch(() => null);
    if (!finishedBuild) return pendingResult;
    return finishedBuild.status === 'complete'
      ? {
          success: true,
          data: finishedBuild,
          links: {},
          message: getCompleteWebBuildMessage(
            finishedBuild,
            await getGameAfterWebBuild(project.getProjectUuid())
          ),
        }
      : {
          success: false,
          message: `The build ${finishedBuild.id} failed.`,
        };
  };

  const buildGameOnce = async (
    targets: Array<string>,
    payWithCredits: boolean
  ): Promise<ServiceOperationCallResult> => {
    if (isBuilding) {
      return { success: false, message: 'A build is already in progress.' };
    }
    isBuilding = true;
    try {
      return await buildGame(targets, payWithCredits);
    } catch (error) {
      return {
        success: false,
        message: `The game could not be built: ${error.message}`,
      };
    } finally {
      isBuilding = false;
    }
  };

  return {
    'builds.buildGame': parameters =>
      buildGameOnce(getTargets(parameters), parameters.payWithCredits === true),

    // Called by the editors released before `builds.buildGame`.
    'builds.buildGameForWeb': () => buildGameOnce(['web'], false),

    'builds.checkProject': async parameters => {
      const project = getProject();
      if (!project) return { success: false, message: 'No project is opened.' };
      const targets = getTargets(parameters);
      const unknownTargetsMessage = getUnknownTargetsMessage(targets);
      if (unknownTargetsMessage) {
        return { success: false, message: unknownTargetsMessage };
      }
      const buildTypes = [
        ...new Set(
          (targets.length ? targets : Object.keys(buildTypeByTarget)).map(
            target => buildTypeByTarget[target]
          )
        ),
      ];
      const { limits } = getAuthenticatedUser();
      const problems = [
        ...getProjectBuildProblems({ project, i18n: getI18n(), buildTypes }),
        await getGameRegistrationProblem(project),
        // Without targets, the builds left are not a problem of the project.
        ...(targets.length
          ? buildTypes.map(buildType =>
              getBuildQuotaProblem({ limits, buildType, payWithCredits: false })
            )
          : []),
      ].filter(Boolean);
      const errorsCount = problems.filter(
        ({ severity }) => severity === 'error'
      ).length;
      return {
        success: true,
        data: problems,
        links: {},
        message: !problems.length
          ? 'No problem found: the game can be built with builds.buildGame.'
          : errorsCount
          ? `${errorsCount} error(s) to fix before builds.buildGame: a build is refused with them. Warnings do not stop a build.`
          : 'Only warnings: the game can be built with builds.buildGame, fix them first for a game sent to a store.',
      };
    },

    'games.setGameImages': async (
      { gameId, thumbnail, screenshots },
      { confirm }
    ) => {
      const project = getProject();
      const { profile, getAuthorizationHeader } = getAuthenticatedUser();
      const id = gameId || (project ? project.getProjectUuid() : null);
      const files: Array<string> = [
        ...(typeof thumbnail === 'string' ? [thumbnail] : []),
        ...(Array.isArray(screenshots) ? screenshots : []),
      ];
      if (!profile || !id || !files.length) {
        return {
          success: false,
          message: !files.length
            ? 'Missing "thumbnail" or "screenshots".'
            : 'Missing "gameId": no project is opened.',
        };
      }

      const imageFiles = [];
      for (const file of files) {
        const imageFileOrError = await getImageFile(file, project);
        if (!imageFileOrError.imageFile) {
          return { success: false, message: imageFileOrError.message };
        }
        imageFiles.push(imageFileOrError.imageFile);
      }

      let game: Game;
      try {
        game = await getGame(getAuthorizationHeader, profile.id, id);
      } catch (error) {
        return {
          success: false,
          message: `The game "${id}" was not found: register the game of the opened project with games.registerGame, or find the id with games.listGames.`,
        };
      }
      // Players see the page of a game which has a public build.
      if (
        (game.publicWebBuildId || game.discoverable) &&
        !(await confirm('publish'))
      ) {
        return {
          success: false,
          message: 'The user refused this operation. Do not try again.',
        };
      }

      const hasThumbnail = typeof thumbnail === 'string';
      try {
        const publicUrls = [];
        for (const [index, imageFile] of imageFiles.entries()) {
          publicUrls.push(
            await uploadGameImage(
              hasThumbnail && index === 0
                ? 'game-thumbnail'
                : 'game-screenshot',
              imageFile
            )
          );
        }
        const screenshotUrls = publicUrls.slice(hasThumbnail ? 1 : 0);
        const gameUpdate: GameUpdatePayload = {};
        if (hasThumbnail) gameUpdate.thumbnailUrl = publicUrls[0];
        if (screenshotUrls.length) {
          gameUpdate.screenshotUrls = [
            ...(game.screenshotUrls || []),
            ...screenshotUrls,
          ];
        }
        const updatedGame = await updateGame(
          getAuthorizationHeader,
          profile.id,
          id,
          gameUpdate
        );
        return { success: true, data: updatedGame, links: {} };
      } catch (error) {
        return {
          success: false,
          message: `The images could not be sent (${
            error.message
          }). Try again once.`,
        };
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
