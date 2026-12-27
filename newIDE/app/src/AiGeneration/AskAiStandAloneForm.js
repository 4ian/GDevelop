// @flow
import * as React from 'react';
import { type I18n as I18nType } from '@lingui/core';
import { AiRequestChat, type AiRequestChatInterface } from './AiRequestChat';
import { canPayForAiRequest } from './AiRequestChat/Utils';
import {
  addMessageToAiRequest,
  createAiRequest,
  type AiRequest,
  type AiRequestMessageAssistantFunctionCall,
} from '../Utils/GDevelopServices/Generation';
import { delay } from '../Utils/Delay';
import AuthenticatedUserContext from '../Profile/AuthenticatedUserContext';
import { makeSimplifiedProjectBuilder } from '../EditorFunctions/SimplifiedProject/SimplifiedProject';
import {
  canUpgradeSubscription,
  hasValidSubscriptionPlan,
} from '../Utils/GDevelopServices/Usage';
import { retryIfFailed } from '../Utils/RetryIfFailed';
import { CreditsPackageStoreContext } from '../AssetStore/CreditsPackages/CreditsPackageStoreContext';
import { type EditorCallbacks } from '../EditorFunctions';
import {
  getFunctionCallOutputsFromEditorFunctionCallResults,
  getFunctionCallsToProcess,
} from './AiRequestUtils';
import { type EditorFunctionCallResult } from '../EditorFunctions';
import { useStableUpToDateRef } from '../Utils/UseStableUpToDateCallback';
import {
  type NewProjectSetup,
  type ExampleProjectSetup,
} from '../ProjectCreation/NewProjectSetupDialog';
import { type FileMetadata, type StorageProvider } from '../ProjectsStorage';
import { type ResourceManagementProps } from '../ResourcesList/ResourceSource';
import { sendAiRequestStarted } from '../Utils/Analytics/EventSender';
import { listAllExamples } from '../Utils/GDevelopServices/Example';
import UrlStorageProvider from '../ProjectsStorage/UrlStorageProvider';
import { prepareAiUserContent } from './PrepareAiUserContent';
import { AiRequestContext } from './AiRequestContext';
import { getAiConfigurationPresetsWithAvailability } from './AiConfiguration';
import { type CreateProjectResult } from '../Utils/UseCreateProject';
import { SubscriptionContext } from '../Profile/Subscription/SubscriptionContext';
import {
  useProcessFunctionCalls,
  useRefreshLimits,
  type NewAiRequestOptions,
  type OpenAskAiOptions,
  AI_ORCHESTRATOR_TOOLS_VERSION,
  BUILTIN_EXTENSIONS_API_VERSION,
} from './Utils';
import { ColumnStackLayout, LineStackLayout } from '../UI/Layout';
import RobotIcon from '../ProjectCreation/RobotIcon';
import Text from '../UI/Text';
import { Trans, t } from '@lingui/macro';
import IconButton from '../UI/IconButton';
import PreferencesContext from '../MainFrame/Preferences/PreferencesContext';
import EventsFunctionsExtensionsContext from '../EventsFunctionsExtensionsLoader/EventsFunctionsExtensionsContext';
import Cross from '../UI/CustomSvgIcons/Cross';
import useAlertDialog from '../UI/Alert/useAlertDialog';

const gd: libGDevelop = global.gd;

// Stable references for the standalone form, which never gates edits (it only
// creates a project from scratch, with nothing to apply on an existing one).
const alwaysAutoEditEnabled = () => true;
const noOpSuspendAiRequest = async () => {};
const alwaysApproveEdit = async () => true;

type Props = {|
  project: ?gdProject,
  resourceManagementProps: ResourceManagementProps,
  fileMetadata: ?FileMetadata,
  storageProvider: ?StorageProvider,
  i18n: I18nType,
  onCreateProjectFromExample: (
    exampleProjectSetup: ExampleProjectSetup
  ) => Promise<CreateProjectResult>,
  onCreateEmptyProject: (
    newProjectSetup: NewProjectSetup
  ) => Promise<CreateProjectResult>,
  onOpenLayout: (
    sceneName: string,
    options: {|
      openEventsEditor: boolean,
      openSceneEditor: boolean,
      focusWhenOpened:
        | 'scene-or-events-otherwise'
        | 'scene'
        | 'events'
        | 'none',
    |}
  ) => void,
  onWillInstallExtension: (extensionNames: Array<string>) => void,
  onExtensionInstalled: (extensionNames: Array<string>) => void,
  onCloseAskAi: () => void,
  onOpenAskAi?: (?OpenAskAiOptions) => void,
  onCloseDialog?: () => void,
  closeProject?: () => Promise<void>,
  dismissableIdentifier?: string,
|};

export const AskAiStandAloneForm = ({
  project,
  resourceManagementProps,
  fileMetadata,
  storageProvider,
  i18n,
  onCreateProjectFromExample,
  onCreateEmptyProject,
  onOpenLayout,
  onCloseAskAi,
  onOpenAskAi,
  onCloseDialog,
  closeProject,
  dismissableIdentifier,
  onWillInstallExtension,
  onExtensionInstalled,
}: Props): null | React.Node => {
  const onCreateProject = React.useCallback(
    async ({
      name,
      exampleSlug,
      projectFileUrl,
    }: {|
      name: string,
      exampleSlug: string | null,
      projectFileUrl?: string | null,
    |}) => {
      const newProjectSetup: NewProjectSetup = {
        projectName: name,
        storageProvider: UrlStorageProvider,
        saveAsLocation: null,
        // As the request is coming from the Standalone Ask AI form,
        // ensure the Ask AI editor is opened once the project is created.
        forceOpenAskAiEditor: true,
        creationSource: 'ai-agent-request',
        projectFileUrl,
      };

      if (exampleSlug) {
        const { exampleShortHeaders } = await listAllExamples();
        const exampleShortHeader = exampleShortHeaders.find(
          header => header.slug === exampleSlug
        );
        if (exampleShortHeader) {
          const { createdProject } = await onCreateProjectFromExample({
            exampleShortHeader,
            newProjectSetup,
            i18n,
          });
          return { exampleSlug, createdProject };
        }

        // The example was not found - still create an empty project.
      }

      const { createdProject } = await onCreateEmptyProject(newProjectSetup);

      return { exampleSlug: null, createdProject };
    },
    [onCreateProjectFromExample, onCreateEmptyProject, i18n]
  );

  const editorCallbacks: EditorCallbacks = React.useMemo(
    () => ({
      onOpenLayout,
      onCreateProject,
      // The stand-alone form has no external layout or extension editors to open.
      onOpenExternalLayout: () => {},
      onOpenEventsFunctionsExtension: () => {},
      onOpenCustomObjectEditor: () => {},
    }),
    [onOpenLayout, onCreateProject]
  );

  const [
    newAiRequestOptions,
    startNewAiRequest,
  ] = React.useState<NewAiRequestOptions | null>(null);

  const {
    aiRequestStorage,
    editorFunctionCallResultsStorage,
    getAiSettings,
    setSelectedAiRequestId,
  } = React.useContext(AiRequestContext);
  const {
    getEditorFunctionCallResults,
    addEditorFunctionCallResults,
    clearEditorFunctionCallResults,
  } = editorFunctionCallResultsStorage;
  const {
    aiRequests,
    updateAiRequest,
    isSendingAiRequest,
    getLastSendError,
    setSendingAiRequest,
    setLastSendError,
  } = aiRequestStorage;
  const [aiRequestIdForForm, setAiRequestIdForForm] = React.useState<
    string | null
  >(null);
  const aiRequestModeForForm = 'orchestrator'; // Standalone form is for orchestrator mode requests.
  const aiRequestForForm =
    (aiRequestIdForForm && aiRequests[aiRequestIdForForm]) || null;
  const upToDateSelectedAiRequestId = useStableUpToDateRef(aiRequestIdForForm);

  const aiRequestChatRef = React.useRef<AiRequestChatInterface | null>(null);

  const { openCreditsPackageDialog } = React.useContext(
    CreditsPackageStoreContext
  );
  const {
    values: { automaticallyUseCreditsForAiRequests },
  } = React.useContext(PreferencesContext);
  const {
    profile,
    getAuthorizationHeader,
    onOpenCreateAccountDialog,
    limits,
    onRefreshLimits,
    subscription,
  } = React.useContext(AuthenticatedUserContext);
  const { openSubscriptionDialog } = React.useContext(SubscriptionContext);

  const { isRefreshingLimits, refreshLimits } = useRefreshLimits(
    onRefreshLimits
  );
  const [isSendingUserMessage, setIsSendingUserMessage] = React.useState(false);

  const hideAskAi =
    !!limits &&
    !!limits.capabilities.classrooms &&
    limits.capabilities.classrooms.hideAskAi;

  const availableCredits = limits ? limits.credits.userBalance.amount : 0;
  const quota =
    (limits && limits.quotas && limits.quotas['consumed-ai-credits']) || null;
  const aiRequestPrice =
    (limits && limits.credits && limits.credits.prices['ai-request']) || null;
  const aiRequestPriceInCredits = aiRequestPrice
    ? aiRequestPrice.priceInCredits
    : null;

  // Refresh limits when showing the form, as we want to be sure
  // we display the proper quota and credits information for the user.
  React.useEffect(
    () => {
      if (profile) refreshLimits();
    },
    // Only on mount, we'll refresh again when sending an AI request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // Trigger the start of the new AI request if the user has requested it
  // (or if triggered automatically by setting `newAiRequestOptions`, for example
  // after waiting for the project to be created for an AI agent request).
  React.useEffect(
    () => {
      (async () => {
        if (!newAiRequestOptions) return;
        console.info('Starting a new AI request...');

        if (!profile) {
          onOpenCreateAccountDialog();
          startNewAiRequest(null);
          return;
        }

        // Read the options and reset them immediately to prevent the effect from firing
        // again if dependencies change during the async operations below (e.g. when
        // closeProject causes project to become null).
        const {
          userRequest,
          attachmentIds,
          aiConfigurationPresetId,
        } = newAiRequestOptions;
        startNewAiRequest(null);

        // Ensure the Ask AI pane is closed, to avoid multiple requests being sent
        // at the same time from the editor and the standalone form.
        onCloseAskAi();

        // Close any open project since the AI will create a new one.
        if (project && closeProject) {
          await closeProject();
        }

        // Ensure the user has enough credits to pay for the request, or ask them
        // to buy some more.
        let payWithCredits = false;
        if (quota && quota.limitReached && aiRequestPriceInCredits) {
          payWithCredits = true;
        }
        // The same rule as the one enabling the send button, so the button
        // can't offer to send a request this would silently drop.
        if (
          !canPayForAiRequest({
            quota,
            price: aiRequestPrice,
            availableCredits,
            automaticallyUseCreditsForAiRequests,
          })
        ) {
          return;
        }

        // Request is now ready to be started.
        try {
          const storageProviderName = storageProvider
            ? storageProvider.internalName
            : null;

          setSendingAiRequest(null, true);
          setIsSendingUserMessage(true);

          const preparedAiUserContent = await prepareAiUserContent({
            getAuthorizationHeader,
            userId: profile.id,
            simplifiedProjectJson: null,
            projectSpecificExtensionsSummaryJson: null,
            eventsJson: null,
          });

          const aiRequest = await createAiRequest(getAuthorizationHeader, {
            userRequest: userRequest,
            attachmentIds,
            userId: profile.id,
            gameProjectJsonUserRelativeKey:
              preparedAiUserContent.gameProjectJsonUserRelativeKey,
            gameProjectJson: preparedAiUserContent.gameProjectJson,
            projectSpecificExtensionsSummaryJsonUserRelativeKey:
              preparedAiUserContent.projectSpecificExtensionsSummaryJsonUserRelativeKey,
            projectSpecificExtensionsSummaryJson:
              preparedAiUserContent.projectSpecificExtensionsSummaryJson,
            payWithCredits,
            gameId: null, // No game associated when starting from the standalone form.
            fileMetadata: null, // No file metadata when starting from the standalone form.
            storageProviderName,
            mode: aiRequestModeForForm,
            toolsVersion: AI_ORCHESTRATOR_TOOLS_VERSION,
            builtinExtensionsApiVersion: BUILTIN_EXTENSIONS_API_VERSION,
            aiConfiguration: {
              presetId: aiConfigurationPresetId,
            },
          });

          console.info('Successfully created a new AI request:', aiRequest);
          setSendingAiRequest(null, false);
          setIsSendingUserMessage(false);
          updateAiRequest(aiRequest.id, () => aiRequest);

          // Select the new AI request just created - unless the user switched to another one
          // in the meantime.
          if (!upToDateSelectedAiRequestId.current) {
            // Set the global selected AI request state so the editor tab
            // can find the right request when it opens.
            setSelectedAiRequestId(aiRequest.id);
          }

          // Open the Ask AI tab right away. Always use 'center' pane since
          // the project has been closed (or was never open) at this point.
          if (onOpenAskAi) {
            onOpenAskAi({
              continueProcessingFunctionCallsOnMount: true,
              paneIdentifier: 'center',
            });
          }

          // Reset the form so it's ready for a new request (the tab now owns the request).
          setAiRequestIdForForm(null);
          if (aiRequestChatRef.current) {
            aiRequestChatRef.current.resetUserInput('');
          }

          sendAiRequestStarted({
            simplifiedProjectJsonLength: 0,
            projectSpecificExtensionsSummaryJsonLength: 0,
            payWithCredits,
            storageProviderName,
            mode: aiRequestModeForForm,
            aiRequestId: aiRequest.id,
          });

          // The conversation now continues in the Ask AI tab behind, so close
          // the dialog hosting this standalone form. Done last, as it unmounts
          // this component.
          if (onCloseDialog) {
            onCloseDialog();
          }
        } catch (error) {
          console.error('Error starting a new AI request:', error);
          setLastSendError(null, error);
          setIsSendingUserMessage(false);
        }

        // Refresh the user limits, to ensure quota and credits information
        // is up-to-date after an AI request.
        await delay(500);
        await refreshLimits({ withRetry: true });
      })();
    },
    [
      aiRequestPrice,
      aiRequestPriceInCredits,
      availableCredits,
      getAuthorizationHeader,
      onOpenCreateAccountDialog,
      refreshLimits,
      openCreditsPackageDialog,
      profile,
      project,
      fileMetadata,
      storageProvider,
      quota,
      aiRequestIdForForm,
      setLastSendError,
      aiRequestModeForForm,
      setSelectedAiRequestId,
      setSendingAiRequest,
      upToDateSelectedAiRequestId,
      updateAiRequest,
      newAiRequestOptions,
      subscription,
      openSubscriptionDialog,
      onCloseAskAi,
      automaticallyUseCreditsForAiRequests,
      onOpenAskAi,
      onCloseDialog,
      closeProject,
    ]
  );

  const isLoading = isSendingAiRequest(aiRequestIdForForm);

  // Send the results of the function call outputs only.
  // In a standalone form, the only user message is sent when starting the request.
  const onSendMessage = React.useCallback(
    async ({
      aiRequestId,
      userMessage,
      createdSceneNames,
      createdProject,
      editorFunctionCallResults,
    }: {|
      aiRequestId: string,
      userMessage: string,
      createdSceneNames?: Array<string>,
      createdProject?: ?gdProject,
      editorFunctionCallResults: Array<EditorFunctionCallResult>,
    |}) => {
      if (!profile) return;

      const aiRequestForSend = aiRequests[aiRequestId];
      if (!aiRequestForSend) return;

      if (isSendingAiRequest(aiRequestId)) return;

      // Read the results from the editor that applied the function calls.
      // and transform them into the output that will be stored on the AI request.
      const {
        hasUnfinishedResult,
        functionCallOutputs,
      } = getFunctionCallOutputsFromEditorFunctionCallResults(
        editorFunctionCallResults
      );

      const hasFunctionsCallsToProcess =
        getFunctionCallsToProcess({
          aiRequest: aiRequestForSend,
          editorFunctionCallResults,
        }).length > 0;

      // If anything is not finished yet, stop there (we only send all
      // results at once, AI do not support partial results).
      if (hasUnfinishedResult) return;
      if (hasFunctionsCallsToProcess) return;

      // If nothing to send, stop there.
      // When in a standalone form, this can happen if the agent did not
      // decide to create a project, in this case, abort and clear the form.
      if (functionCallOutputs.length === 0) return;

      try {
        setSendingAiRequest(aiRequestId, true);

        const upToDateProject = createdProject || project;

        const simplifiedProjectBuilder = makeSimplifiedProjectBuilder(gd);
        const simplifiedProjectJson = upToDateProject
          ? JSON.stringify(
              simplifiedProjectBuilder.getSimplifiedProject(upToDateProject, {})
            )
          : null;
        const projectSpecificExtensionsSummaryJson = upToDateProject
          ? JSON.stringify(
              simplifiedProjectBuilder.getProjectSpecificExtensionsSummary(
                upToDateProject
              )
            )
          : null;

        const preparedAiUserContent = await prepareAiUserContent({
          getAuthorizationHeader,
          userId: profile.id,
          simplifiedProjectJson,
          projectSpecificExtensionsSummaryJson,
          eventsJson: null,
        });

        const aiRequest: AiRequest = await retryIfFailed({ times: 2 }, () =>
          addMessageToAiRequest(getAuthorizationHeader, {
            userId: profile.id,
            aiRequestId,
            functionCallOutputs,
            gameProjectJsonUserRelativeKey:
              preparedAiUserContent.gameProjectJsonUserRelativeKey,
            gameProjectJson: preparedAiUserContent.gameProjectJson,
            projectSpecificExtensionsSummaryJsonUserRelativeKey:
              preparedAiUserContent.projectSpecificExtensionsSummaryJsonUserRelativeKey,
            projectSpecificExtensionsSummaryJson:
              preparedAiUserContent.projectSpecificExtensionsSummaryJson,
            gameId: upToDateProject
              ? upToDateProject.getProjectUuid()
              : undefined,
            payWithCredits: false,
            userMessage: '', // No user message when sending only function call outputs.
            // We don't pause when creating the request as we are in orchestrator mode.
            // If we switch back to agent mode for the standalone form in the future,
            // check if it has just initialized the project to mark it as paused.
            paused: false,
            mode: aiRequestModeForForm,
            toolsVersion: AI_ORCHESTRATOR_TOOLS_VERSION,
            builtinExtensionsApiVersion: BUILTIN_EXTENSIONS_API_VERSION,
          })
        );
        updateAiRequest(aiRequest.id, () => aiRequest);
        setSendingAiRequest(aiRequest.id, false);
        clearEditorFunctionCallResults(aiRequest.id);
      } catch (error) {
        // TODO: update the label of the button to send again.
        setLastSendError(aiRequestId, error);
      }

      if (aiRequestId === aiRequestIdForForm) {
        // Clear the selected AI request, to be able to start a new one if needed.
        const aiRequestChatRefCurrent = aiRequestChatRef.current;
        if (aiRequestChatRefCurrent) {
          aiRequestChatRefCurrent.resetUserInput('');
          aiRequestChatRefCurrent.resetUserInput(aiRequestId);
        }
        setAiRequestIdForForm('');
      }

      // Refresh the user limits, to ensure quota and credits information
      // is up-to-date after an AI request.
      await delay(500);
      await refreshLimits({ withRetry: true });
    },
    [
      profile,
      aiRequestIdForForm,
      aiRequests,
      isSendingAiRequest,
      setSendingAiRequest,
      updateAiRequest,
      clearEditorFunctionCallResults,
      getAuthorizationHeader,
      setLastSendError,
      project,
      refreshLimits,
    ]
  );

  const onSendEditorFunctionCallResults = React.useCallback(
    async (
      aiRequestId: string,
      editorFunctionCallResults: Array<EditorFunctionCallResult>,
      options: {|
        createdSceneNames?: Array<string>,
        // Not opened by the stand-alone form (no editor to open them in).
        createdExternalLayoutNames?: Array<string>,
        createdProject?: ?gdProject,
      |}
    ) => {
      await onSendMessage({
        aiRequestId,
        userMessage: '',
        createdSceneNames: options.createdSceneNames,
        createdProject: options.createdProject,
        editorFunctionCallResults,
      });
    },
    [onSendMessage]
  );

  const eventsFunctionsExtensionsState = React.useContext(
    EventsFunctionsExtensionsContext
  );

  const aiRequestsToProcess = React.useMemo(
    () => (aiRequestForForm ? [aiRequestForForm] : []),
    [aiRequestForForm]
  );

  const { onProcessFunctionCalls } = useProcessFunctionCalls({
    project,
    fileMetadata,
    resourceManagementProps,
    editorCallbacks,
    aiRequestsToProcess,
    onSendEditorFunctionCallResults,
    getEditorFunctionCallResults,
    addEditorFunctionCallResults,
    i18n,
    onSceneEventsModifiedOutsideEditor: () => {},
    onInstancesModifiedOutsideEditor: () => {},
    onObjectsModifiedOutsideEditor: () => {},
    onEffectsModifiedOutsideEditor: () => {},
    onObjectGroupsModifiedOutsideEditor: () => {},
    onProjectItemRenamedOutsideEditor: () => {},
    onWillDeleteScene: () => Promise.resolve(),
    onWillDeleteGameplayTest: () => Promise.resolve(),
    onWillDeleteObject: () => {},
    eventsFunctionsExtensionsState,
    // The stand-alone form has no editor tab to refresh.
    onExtensionsModifiedOutsideEditor: () => {},
    onWillDeleteExtensionItem: () => Promise.resolve(),
    onWillInstallExtension,
    onExtensionInstalled,
    isReadyToProcessFunctionCalls: true,
    // The standalone form only ever creates a project from scratch, so there is
    // nothing to gate: always auto-apply and never need to suspend on refusal.
    getIsAutoEditEnabled: alwaysAutoEditEnabled,
    suspendAiRequest: noOpSuspendAiRequest,
    requestEditApproval: alwaysApproveEdit,
  });

  const onProcessFormFunctionCalls = React.useCallback(
    async (functionCalls: Array<AiRequestMessageAssistantFunctionCall>) => {
      if (!aiRequestForForm) return;
      await onProcessFunctionCalls(aiRequestForForm, functionCalls);
    },
    [aiRequestForForm, onProcessFunctionCalls]
  );

  const { values, showAskAiStandAloneForm } = React.useContext(
    PreferencesContext
  );
  const { showConfirmation } = useAlertDialog();

  if (
    dismissableIdentifier &&
    values.hiddenAskAiStandAloneForms[dismissableIdentifier]
  ) {
    return null;
  }

  if (hideAskAi) {
    return null;
  }

  return (
    <ColumnStackLayout noMargin>
      <LineStackLayout
        noMargin
        alignItems="center"
        justifyContent="space-between"
      >
        <LineStackLayout noMargin>
          <RobotIcon size={20} rotating={isLoading} />
          <Text size="sub-title" noMargin>
            <Trans>What would you like to create?</Trans>
          </Text>
        </LineStackLayout>
        {dismissableIdentifier && (
          <IconButton
            onClick={async () => {
              const answer = await showConfirmation({
                title: t`Hide the AI assistant?`,
                message: t`You won't see it here anymore, unless you re-activate it from the preferences.`,
              });
              if (!answer) return;

              showAskAiStandAloneForm(dismissableIdentifier, false);
            }}
            size="small"
            disabled={isLoading}
            style={{ padding: 0 }}
          >
            <Cross />
          </IconButton>
        )}
      </LineStackLayout>
      <AiRequestChat
        aiConfigurationPresetsWithAvailability={getAiConfigurationPresetsWithAvailability(
          { limits, getAiSettings }
        )}
        project={project}
        fileMetadata={fileMetadata}
        ref={aiRequestChatRef}
        aiRequest={aiRequestForForm}
        onStartNewAiRequest={startNewAiRequest}
        onSendUserMessage={async ({
          userMessage,
        }: {|
          userMessage: string,
          attachmentIds: Array<string>,
        |}) => {
          if (!aiRequestIdForForm) return;
          await onSendMessage({
            aiRequestId: aiRequestIdForForm,
            userMessage,
            editorFunctionCallResults: aiRequestForForm
              ? getEditorFunctionCallResults(aiRequestForForm.id) || []
              : [],
          });
        }}
        isSending={isLoading}
        isSendingUserMessage={isSendingUserMessage}
        lastSendError={getLastSendError(aiRequestIdForForm)}
        quota={quota}
        increaseQuotaOffering={
          !hasValidSubscriptionPlan(subscription)
            ? 'subscribe'
            : canUpgradeSubscription(subscription)
            ? 'upgrade'
            : 'none'
        }
        onProcessFunctionCalls={onProcessFormFunctionCalls}
        editorFunctionCallResults={
          (aiRequestForForm &&
            getEditorFunctionCallResults(aiRequestForForm.id)) ||
          null
        }
        price={aiRequestPrice}
        availableCredits={availableCredits}
        isRefreshingLimits={isRefreshingLimits}
        onSendFeedback={async () => {}}
        hasOpenedProject={!!project}
        onStop={async () => {
          // Cannot stop a request on the standalone form.
        }}
        i18n={i18n}
        editorCallbacks={editorCallbacks}
        onStartOrOpenChat={() => {}}
        standAloneForm
        // Restoring project version not relevant to standalone form.
        isFetchingSuggestions={false}
        savingProjectForMessageId={null}
        forkingState={null}
        onRestore={async () => {}}
      />
    </ColumnStackLayout>
  );
};
