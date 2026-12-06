// @flow
import * as React from 'react';
import useStableValue from '../../Utils/useStableValue';
import { exceptionallyGuardAgainstDeadObject } from '../../Utils/IsNullPtr';
import type { I18n as I18nType } from '@lingui/core';
import { ColumnStackLayout, LineStackLayout } from '../../UI/Layout';
import Text from '../../UI/Text';
import { Trans, t } from '@lingui/macro';
import {
  type AiRequest,
  type AiRequestMessage,
  type AiRequestMessageAssistantFunctionCall,
} from '../../Utils/GDevelopServices/Generation';
import RaisedButton from '../../UI/RaisedButton';
import {
  CompactTextAreaFieldWithControls,
  type CompactTextAreaFieldWithControlsInterface,
} from '../../UI/CompactTextAreaFieldWithControls';
import { Column, Line, Spacer } from '../../UI/Grid';
import ScrollView, { type ScrollViewInterface } from '../../UI/ScrollView';
import AlertMessage from '../../UI/AlertMessage';
import classes from './AiRequestChat.module.css';
import RobotIcon from '../../ProjectCreation/RobotIcon';
import {
  type Quota,
  type UsagePrice,
} from '../../Utils/GDevelopServices/Usage';
import { type MessageDescriptor } from '../../Utils/i18n/MessageDescriptor.flow';
import Link from '../../UI/Link';
import { getHelpLink } from '../../Utils/HelpLink';
import Window from '../../Utils/Window';
import { type EditorFunctionCallResult } from '../../EditorFunctions';
import { type EditorCallbacks } from '../../EditorFunctions';
import {
  getFunctionCallOutputsFromEditorFunctionCallResults,
  getFunctionCallsToProcess,
} from '../AiRequestUtils';
import { ChatMessages } from './ChatMessages';
import Send from '../../UI/CustomSvgIcons/Send';
import classNames from 'classnames';
import {
  type AiConfigurationPresetWithAvailability,
  getDefaultAiConfigurationPresetId,
} from '../AiConfiguration';
import { ReasoningLevelSelector } from './ReasoningLevelSelector';
import {
  AiRequestContext,
  type AiRequestLoadingState,
} from '../AiRequestContext';
import PlaceholderError from '../../UI/PlaceholderError';
import DelayedPlaceholderLoader from '../../UI/DelayedPlaceholderLoader';
import PreferencesContext from '../../MainFrame/Preferences/PreferencesContext';
import { useStickyVisibility } from './UseStickyVisibility';
import { useResponsiveWindowSize } from '../../UI/Responsive/ResponsiveWindowMeasurer';
import Coin from '../../Credits/Icons/Coin';
import FlatButton from '../../UI/FlatButton';
import GoldCompact from '../../Profile/Subscription/Icons/GoldCompact';
import { SubscriptionContext } from '../../Profile/Subscription/SubscriptionContext';
import { CreditsPackageStoreContext } from '../../AssetStore/CreditsPackages/CreditsPackageStoreContext';
import Paper from '../../UI/Paper';
import useAlertDialog from '../../UI/Alert/useAlertDialog';
import { type FileMetadata } from '../../ProjectsStorage';
import Stop from '../../UI/CustomSvgIcons/Stop';
import AutoEditButton from './AutoEditButton';
import { EditApprovalRow } from './EditApprovalRow';
import { type EditApprovalRequest } from '../Utils';
import { canPayForAiRequest } from './Utils';
import { AiUsageIndicator } from './AiUsageIndicator';
import { useAiAttachmentDrafts } from '../AiAttachments/UseAiAttachmentDrafts';
import { AiAttachmentDrafts } from '../AiAttachments/AiAttachmentDrafts';
import { AttachFilesButton } from '../AiAttachments/AttachFilesButton';
import { useFileDropZone } from '../AiAttachments/UseFileDropZone';
import attachmentsClasses from '../AiAttachments/AiAttachments.module.css';
import { LiveMcpServerContext } from '../../LiveMcpServer/LiveMcpServerContext';

const TOO_MANY_USER_MESSAGES_WARNING_COUNT = 15;
const TOO_MANY_USER_MESSAGES_ERROR_COUNT = 20;

const styles = {
  chatScrollView: {
    display: 'flex',
    flexDirection: 'column',
    paddingLeft: 8,
    paddingRight: 8,
    paddingBottom: 8,
    paddingTop: 14,
    maskImage: 'linear-gradient(to bottom, transparent, black 14px)',
    maskSize: '100% 100%',
    maskRepeat: 'no-repeat',
  },
  creditOrSubscriptionPaper: {
    margin: 2,
    display: 'flex',
    alignItems: 'center',
  },
};

const getRowsAndHeight = ({
  standAloneForm,
}: {|
  standAloneForm?: boolean,
|}) => {
  const rows = standAloneForm ? 2 : 5;
  // Matching height to avoid layout shifts when showing subscription/credits prompt.
  const height = standAloneForm ? 93 : 153;
  return { rows, height };
};

const getSendButtonIcon = (): React.Node => <Send fontSize="small" />;

const actionsToCreateAProject = [
  t`Start a simple platformer with a player that can move and jump`,
  t`Begin a top-down adventure with one controllable character.`,
  t`Start a game where a ball can bounce around the screen`,
  t`Start a quizz game with a question and 4 answers`,
  t`Make a minimal 3D shooter`,
  t`Start a simple endless runner game`,
  t`Begin a driving game with a controllable car`,
  t`Create a simple flying game with obstacles to avoid`,
];

const actionsOnExistingProject = [
  t`What would you add to my game?`,
  t`How to make my game more fun?`,
  t`What is a good GDevelop feature I could use in my game?`,
  t`I want to add a leaderboard`,
  t`I want to display the health of my player`,
  t`I want to add an explosion when an enemy is destroyed`,
  t`I want to create a main menu for my game`,
  t`Add solid rocks that falls from the sky at a random position around the player every 0.5 seconds`,
  t`Add a score and display it on the screen`,
  t`Create a 3D explosion when the player is hit`,
];

type Props = {|
  project: ?gdProject,
  fileMetadata: ?FileMetadata,
  i18n: I18nType,
  aiRequest: AiRequest | null,
  // Set when the chat to show is not loaded yet (it was opened from the
  // history, which only has its summary), or failed to load.
  aiRequestLoadingState?: ?AiRequestLoadingState,
  onRetryLoadingAiRequest?: () => void,

  isSending: boolean,
  isSendingUserMessage?: boolean,
  onStartNewAiRequest: ({|
    mode: 'chat' | 'agent' | 'orchestrator',
    userRequest: string,
    attachmentIds: Array<string>,
    aiConfigurationPresetId: string,
  |}) => void,
  onSendUserMessage: ({|
    userMessage: string,
    attachmentIds: Array<string>,
  |}) => Promise<void>,
  // Called whenever the local "Auto edit" toggle changes (and on mount), so the
  // container can gate project-modifying tool calls behind a confirmation when
  // it is off. Auto edit is a frontend-only concern and is not sent to the API.
  onIsAutoEditEnabledChange?: (isAutoEditEnabled: boolean) => void,
  onSendFeedback: (
    aiRequestId: string,
    messageIndex: number,
    feedback: 'like' | 'dislike',
    reason?: string,
    freeFormDetails?: string
  ) => Promise<void>,
  hasOpenedProject: boolean,
  onStop: () => Promise<void>,
  onStartOrOpenChat: (
    ?{|
      aiRequestId: string | null,
    |}
  ) => void,
  aiConfigurationPresetsWithAvailability: Array<AiConfigurationPresetWithAvailability>,

  onProcessFunctionCalls: (
    functionCalls: Array<AiRequestMessageAssistantFunctionCall>,
    options: ?{| ignore?: boolean |}
  ) => Promise<void>,
  editorFunctionCallResults: Array<EditorFunctionCallResult> | null,
  editorCallbacks: EditorCallbacks,
  // Continues a request that stopped on an error, from where it stopped.
  // Absent in contexts that can't resume a request (e.g. the standalone form).
  onRetryAfterError?: ?() => Promise<void>,
  // Summarizes the chat for the AI. Absent in contexts that can't do it.
  onCompactAiRequest?: ?() => Promise<void>,
  // Error that occurred while sending the last request.
  lastSendError: ?Error,

  // Quota available for using the feature.
  quota: Quota | null,
  increaseQuotaOffering: 'subscribe' | 'upgrade' | 'none',
  price: UsagePrice | null,
  availableCredits: number,
  isRefreshingLimits?: boolean,

  standAloneForm?: boolean,

  isFetchingSuggestions: boolean,
  savingProjectForMessageId: ?string,
  forkingState: ?{| aiRequestId: string, messageId: string |},
  onRestore: ({|
    message: AiRequestMessage,
    aiRequest: AiRequest,
  |}) => Promise<void>,
  // Inline "Apply this edit?" approval, shown when auto-edit is off and the AI
  // is about to modify the project. Absent in contexts that never gate edits
  // (e.g. the standalone form).
  pendingEditApproval?: EditApprovalRequest | null,
  onResolveEditApproval?: (accepted: boolean) => void,
|};

export type AiRequestChatInterface = {|
  resetUserInput: (aiRequestId: string | null) => void,
  setUserInput: (aiRequestId: string | null, userRequestText: string) => void,
|};

export const AiRequestChat: React.ComponentType<{
  ...Props,
  +ref?: React.RefSetter<AiRequestChatInterface>,
}> = React.forwardRef<Props, AiRequestChatInterface>(
  (
    {
      aiConfigurationPresetsWithAvailability,
      project: nullableProject,
      fileMetadata,
      aiRequest,
      aiRequestLoadingState,
      onRetryLoadingAiRequest,
      isSending,
      isSendingUserMessage,
      onStartNewAiRequest,
      onSendUserMessage,
      onSendFeedback,
      onStartOrOpenChat,
      quota,
      increaseQuotaOffering,
      lastSendError,
      price,
      availableCredits,
      isRefreshingLimits,
      hasOpenedProject,
      editorFunctionCallResults,
      onProcessFunctionCalls,
      onStop,
      i18n,
      editorCallbacks,
      standAloneForm,
      isFetchingSuggestions,
      savingProjectForMessageId,
      forkingState,
      onRestore,
      onIsAutoEditEnabledChange,
      pendingEditApproval,
      onResolveEditApproval,
      onRetryAfterError,
      onCompactAiRequest,
    }: Props,
    ref
  ) => {
    const project = exceptionallyGuardAgainstDeadObject(nullableProject);
    const { isMobile } = useResponsiveWindowSize();
    const {
      aiRequestHistory: { handleNavigateHistory, resetNavigation },
      activeSubAgents,
    } = React.useContext(AiRequestContext);
    const {
      values: {
        automaticallyUseCreditsForAiRequests,
        automaticallyApplyAiRequestEditsByProjectId,
        preferredAiConfigurationPresetId,
      },
      setAutomaticallyUseCreditsForAiRequests,
      setPreferredAiConfigurationPresetId,
      setAutomaticallyApplyAiRequestEditsForProjectId,
    } = React.useContext(PreferencesContext);
    const selectedMode = 'orchestrator';
    const aiRequestId: string = aiRequest ? aiRequest.id : '';
    const projectId = project ? project.getProjectUuid() : null;
    // "Auto edit" defaults to on, unless the user turned it off for this project.
    const isAutoEditEnabled =
      !hasOpenedProject ||
      !!standAloneForm ||
      projectId == null ||
      automaticallyApplyAiRequestEditsByProjectId[projectId] !== false;
    // Persist the choice for the project.
    const toggleAutoEdit = React.useCallback(
      () => {
        if (projectId == null) return;
        setAutomaticallyApplyAiRequestEditsForProjectId(
          projectId,
          !isAutoEditEnabled
        );
      },
      [
        projectId,
        isAutoEditEnabled,
        setAutomaticallyApplyAiRequestEditsForProjectId,
      ]
    );
    // Accept the pending edit and turn auto-edit on for the project.
    const acceptEditAndEnableAutoEdit = React.useCallback(
      () => {
        if (projectId != null)
          setAutomaticallyApplyAiRequestEditsForProjectId(projectId, true);
        if (onResolveEditApproval) onResolveEditApproval(true);
      },
      [
        projectId,
        setAutomaticallyApplyAiRequestEditsForProjectId,
        onResolveEditApproval,
      ]
    );
    const { openSubscriptionDialog } = React.useContext(SubscriptionContext);
    const liveMcpServer = React.useContext(LiveMcpServerContext);
    const { openCreditsPackageDialog } = React.useContext(
      CreditsPackageStoreContext
    );
    // True once the user tried to send something while they could not pay for it.
    // On its own it says nothing about whether they still can't: always use
    // `hasStartedRequestButCannotContinue` below, which also looks at whether
    // they can pay *now*.
    const [
      hasTriedToSendWhileBlocked,
      setHasTriedToSendWhileBlocked,
    ] = React.useState<boolean>(false);
    const [isButtonLoading, setIsButtonLoading] = React.useState<boolean>(
      false
    );
    const { showConfirmation } = useAlertDialog();
    const [
      aiConfigurationPresetId,
      setAiConfigurationPresetId,
    ] = React.useState<string | null>(null);
    // Remember the reasoning level picked by the user for the next chats.
    const chooseAiConfigurationPresetId = React.useCallback(
      (presetId: string) => {
        setAiConfigurationPresetId(presetId);
        setPreferredAiConfigurationPresetId(presetId);
      },
      [setPreferredAiConfigurationPresetId]
    );

    // When a chat is opened, show the reasoning level it was created with,
    // so a chat started elsewhere (e.g. from the home page) or reopened later
    // does not fall back to the default preset. Keyed on the request id so the
    // user can still change the level while the request is being updated.
    const openedAiRequestId = aiRequest ? aiRequest.id : null;
    const openedAiRequestPresetId =
      aiRequest && aiRequest.aiConfiguration
        ? aiRequest.aiConfiguration.presetId
        : null;
    React.useEffect(
      () => {
        if (!openedAiRequestId || !openedAiRequestPresetId) return;
        setAiConfigurationPresetId(openedAiRequestPresetId);
      },
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [openedAiRequestId]
    );

    React.useEffect(
      () => {
        if (!aiConfigurationPresetsWithAvailability.length) return;

        if (!aiConfigurationPresetId) return;

        if (
          aiConfigurationPresetsWithAvailability.find(
            preset =>
              preset.id === aiConfigurationPresetId &&
              preset.mode === selectedMode
          )
        ) {
          return;
        }

        // The selected preset is not a valid choice for the current mode - reset it.
        console.info(
          "Reset the AI configuration preset because it's not valid for the current mode."
        );
        setAiConfigurationPresetId(null);
      },
      [aiConfigurationPresetsWithAvailability, aiConfigurationPresetId]
    );

    const [
      userRequestTextPerAiRequestId,
      setUserRequestTextPerRequestId,
    ] = React.useState<{ [string]: string }>({});
    const {
      draftsPerAiRequestId: attachmentDraftsPerAiRequestId,
      addFiles: addAttachmentFiles,
      removeDraft: removeAttachmentDraft,
      clearDrafts: clearAttachmentDrafts,
    } = useAiAttachmentDrafts();
    // The new chat form uses the '' key, like its text.
    const attachmentsKey = !aiRequest || standAloneForm ? '' : aiRequestId;
    const attachmentDrafts =
      attachmentDraftsPerAiRequestId[attachmentsKey] || [];
    const isUploadingAttachments = attachmentDrafts.some(
      draft => draft.status === 'uploading'
    );
    const uploadedAttachmentIds = attachmentDrafts
      .map(draft => (draft.status === 'uploaded' ? draft.attachmentId : null))
      .filter(Boolean);
    const addAttachmentFilesToMessage = React.useCallback(
      (files: Array<File>) => addAttachmentFiles(attachmentsKey, files),
      [addAttachmentFiles, attachmentsKey]
    );
    const {
      isDraggingFilesOver,
      dropZoneProps: attachmentsDropZoneProps,
    } = useFileDropZone(addAttachmentFilesToMessage);

    const scrollViewRef = React.useRef<ScrollViewInterface | null>(null);
    const newChatTextFieldRef = React.useRef<CompactTextAreaFieldWithControlsInterface | null>(
      null
    );
    const existingChatTextFieldRef = React.useRef<CompactTextAreaFieldWithControlsInterface | null>(
      null
    );
    const [shouldAutoScroll, setShouldAutoScroll] = React.useState<boolean>(
      true
    );
    const requiredGameId = (aiRequest && aiRequest.gameId) || null;

    const scrollToBottom = React.useCallback(() => {
      if (scrollViewRef.current) {
        scrollViewRef.current.scrollToBottom({ behavior: 'smooth' });
      }
    }, []);

    // Auto-scroll to bottom when content changes, if user is at the bottom.
    React.useEffect(
      () => {
        if (shouldAutoScroll) scrollToBottom();
      },
      [
        scrollToBottom,
        aiRequest,
        editorFunctionCallResults,
        lastSendError,
        shouldAutoScroll,
      ]
    );

    // Always scroll to the bottom when an edit approval prompt appears
    // ("Apply this change?"), even if the user scrolled up: the request is
    // paused on it, so they must see it to answer.
    React.useEffect(
      () => {
        if (pendingEditApproval) scrollToBottom();
      },
      [pendingEditApproval, scrollToBottom]
    );

    const retryAfterErrorAndScroll = React.useCallback(
      async () => {
        if (!onRetryAfterError) return;
        scrollToBottom();
        await onRetryAfterError();
      },
      [onRetryAfterError, scrollToBottom]
    );

    const onScroll = React.useCallback(
      ({ remainingScreensToBottom }: { remainingScreensToBottom: number }) => {
        // Consider the user is at the bottom when they are less than 0.1 screen away from the bottom.
        const isAtBottom = remainingScreensToBottom < 0.1;
        setShouldAutoScroll(isAtBottom);
      },
      []
    );

    const newChatPlaceholder = React.useMemo(
      () => {
        const newChatPlaceholders: Array<MessageDescriptor> =
          !hasOpenedProject || standAloneForm
            ? actionsToCreateAProject
            : actionsOnExistingProject;

        return newChatPlaceholders[
          Math.floor(Math.random() * newChatPlaceholders.length)
        ];
      },
      [hasOpenedProject, standAloneForm]
    );

    const onUserRequestTextChange = React.useCallback(
      (userRequestText: string, aiRequestIdToChange: string) => {
        setUserRequestTextPerRequestId(userRequestTextPerAiRequestId => ({
          ...userRequestTextPerAiRequestId,
          [aiRequestIdToChange]: userRequestText,
        }));
        // Reset history navigation when field is cleared,
        // so that pressing up goes to the last message again.
        if (!userRequestText) {
          resetNavigation();
        }
      },
      [resetNavigation]
    );

    // Reset history navigation when aiRequest changes,
    // ensuring pressing up and down doesn't depend on the previous aiRequest.
    React.useEffect(
      () => {
        resetNavigation();
      },
      [resetNavigation, aiRequestId]
    );

    // Bridge the local "Auto edit" toggle up to the container so it can gate
    // project-modifying tool calls behind a confirmation when it is off. Auto
    // edit is a frontend-only concern (not persisted on the AI request).
    React.useEffect(
      () => {
        if (onIsAutoEditEnabledChange) {
          onIsAutoEditEnabledChange(isAutoEditEnabled);
        }
      },
      [isAutoEditEnabled, onIsAutoEditEnabledChange]
    );

    React.useImperativeHandle(ref, () => ({
      resetUserInput: (aiRequestId: string | null) => {
        const aiRequestIdToReset: string = aiRequestId || '';
        onUserRequestTextChange('', aiRequestIdToReset);
        clearAttachmentDrafts(aiRequestIdToReset);

        scrollToBottom();
      },
      setUserInput: (aiRequestId: string | null, userRequestText: string) => {
        onUserRequestTextChange(userRequestText, aiRequestId || '');

        scrollToBottom();

        // Focus the field so the user can complete the text right away
        // (after a render, as the field might just be shown).
        const textFieldRef = aiRequestId
          ? existingChatTextFieldRef
          : newChatTextFieldRef;
        setTimeout(() => {
          if (textFieldRef.current) textFieldRef.current.focus();
        }, 50);
      },
    }));

    const errorText = lastSendError ? (
      <Text size="body-small" color="error">
        <Trans>
          An error happened when sending your request, please try again.
        </Trans>
      </Text>
    ) : null;

    // Show "Calculating..." for at least 2s so it doesn't flash on fast calls.
    const isRefreshingLimitsStable = useStableValue({
      minimumDuration: 2000,
      value: !!isRefreshingLimits,
    });

    const priceAndRequestsText = (
      <AiUsageIndicator
        quota={quota}
        price={price}
        availableCredits={availableCredits}
        automaticallyUseCreditsForAiRequests={
          automaticallyUseCreditsForAiRequests
        }
        isRefreshingLimits={isRefreshingLimitsStable}
        hideLabel={isMobile}
        contextUsedRatio={
          aiRequest && aiRequest.contextStats
            ? aiRequest.contextStats.usedPercentage
            : null
        }
        onCompactChat={
          onCompactAiRequest &&
          aiRequest &&
          aiRequest.status === 'ready' &&
          (aiRequest.output || []).length > 1
            ? onCompactAiRequest
            : null
        }
        onOpenSubscriptionDialog={() =>
          openSubscriptionDialog({
            analyticsMetadata: {
              reason: 'AI requests (subscribe)',
              recommendedPlanId: 'gdevelop_gold',
              placementId: 'ai-requests',
            },
          })
        }
      />
    );

    // Use the level chosen for this chat, else the one the user last picked,
    // else the default - skipping those not available to the user.
    const defaultAiConfigurationPresetId = getDefaultAiConfigurationPresetId(
      selectedMode,
      aiConfigurationPresetsWithAvailability
    );
    const enabledPresets = aiConfigurationPresetsWithAvailability.filter(
      preset => preset.mode === selectedMode && !preset.disabled
    );
    const chosenOrDefaultAiConfigurationPresetId =
      [
        aiConfigurationPresetId,
        preferredAiConfigurationPresetId,
        defaultAiConfigurationPresetId,
      ].find(
        presetId =>
          !!presetId && enabledPresets.some(preset => preset.id === presetId)
      ) ||
      (enabledPresets[0] && enabledPresets[0].id) ||
      defaultAiConfigurationPresetId;
    const hasFunctionsCallsToProcess =
      aiRequest &&
      getFunctionCallsToProcess({
        aiRequest: aiRequest,
        editorFunctionCallResults,
      }).length > 0;
    const hasWorkingFunctionCalls =
      editorFunctionCallResults &&
      editorFunctionCallResults.some(
        functionCallOutput => functionCallOutput.status === 'working'
      );
    const hasUnfinishedResult =
      aiRequest &&
      getFunctionCallOutputsFromEditorFunctionCallResults(
        editorFunctionCallResults
      ).hasUnfinishedResult;
    const hasActiveSubAgents =
      !!aiRequest &&
      Object.values(activeSubAgents).some(
        subAgent => subAgent.parentAiRequestId === aiRequest.id
      );
    const hasWorkToProcess =
      hasUnfinishedResult ||
      !!hasWorkingFunctionCalls ||
      !!hasFunctionsCallsToProcess ||
      hasActiveSubAgents ||
      // Fetching suggestions also flips the request to "working" on the backend,
      // but that is best-effort background work and must not block the input.
      (!!aiRequest && aiRequest.status === 'working' && !isFetchingSuggestions);
    const isWorking = isSending || hasWorkToProcess;
    const canRequestBeStopped = isWorking && !!aiRequest;

    // When the AI finishes working, the input field gets re-enabled but has
    // lost the focus (it was disabled while working). Focus it again, unless
    // the user moved the focus to another element in the meantime.
    const previousIsWorkingRef = React.useRef<boolean>(isWorking);
    React.useEffect(
      () => {
        if (previousIsWorkingRef.current && !isWorking) {
          const activeElement = document.activeElement;
          if (
            (!activeElement || activeElement === document.body) &&
            existingChatTextFieldRef.current
          ) {
            existingChatTextFieldRef.current.focus();
          }
        }
        previousIsWorkingRef.current = isWorking;
      },
      [isWorking]
    );

    const cannotContinue = !canPayForAiRequest({
      quota,
      price,
      availableCredits,
      automaticallyUseCreditsForAiRequests,
    });
    // Derived, never stored: buying credits, subscribing, switching to GDevelop
    // credits or the allowance resetting all unblock the chat as soon as the
    // limits say so - the user doesn't have to close and reopen it.
    const hasStartedRequestButCannotContinue =
      hasTriedToSendWhileBlocked && cannotContinue;

    const isForAnotherProject =
      !!requiredGameId &&
      (!project || requiredGameId !== project.getProjectUuid());
    const isForking =
      forkingState && aiRequest && forkingState.aiRequestId === aiRequest.id;
    const shouldDisableButton =
      hasStartedRequestButCannotContinue ||
      isWorking ||
      isForking ||
      isUploadingAttachments ||
      (!userRequestTextPerAiRequestId[aiRequestId] &&
        uploadedAttachmentIds.length === 0);
    const shouldReplaceFormWithCreditsOrSubscriptionPrompt =
      hasStartedRequestButCannotContinue &&
      // We only replace the form if no Ai Request exists yet (Editor or StandAlone form),
      // If a request is ongoing, the ChatMessages.js will show the prompt instead.
      !aiRequest;

    const sendButtonIcon = getSendButtonIcon();

    const onSubmitForNewChat = React.useCallback(
      async () => {
        scrollToBottom();

        setHasTriedToSendWhileBlocked(cannotContinue);
        if (cannotContinue) return;
        // The keyboard shortcut can send while the button is disabled.
        if (shouldDisableButton) return;

        if (hasOpenedProject && standAloneForm) {
          const response = await showConfirmation({
            title: t`Start a new game?`,
            message: t`This will close your current project. Unsaved changes will be lost.`,
            confirmButtonLabel: t`Continue`,
          });

          if (!response) {
            return;
          }
        }

        onStartNewAiRequest({
          userRequest: userRequestTextPerAiRequestId[''] || '',
          attachmentIds: uploadedAttachmentIds,
          aiConfigurationPresetId: chosenOrDefaultAiConfigurationPresetId,
          mode: selectedMode,
        });
      },
      [
        onStartNewAiRequest,
        userRequestTextPerAiRequestId,
        uploadedAttachmentIds,
        chosenOrDefaultAiConfigurationPresetId,
        scrollToBottom,
        cannotContinue,
        shouldDisableButton,
        hasOpenedProject,
        showConfirmation,
        standAloneForm,
      ]
    );

    const onSubmitForExistingChat = React.useCallback(
      () => {
        scrollToBottom();

        setHasTriedToSendWhileBlocked(cannotContinue);
        if (cannotContinue) return;
        // The keyboard shortcut can send while the button is disabled.
        if (shouldDisableButton) return;

        return onSendUserMessage({
          userMessage: userRequestTextPerAiRequestId[aiRequestId] || '',
          attachmentIds: uploadedAttachmentIds,
        });
      },
      [
        aiRequestId,
        onSendUserMessage,
        userRequestTextPerAiRequestId,
        uploadedAttachmentIds,
        scrollToBottom,
        cannotContinue,
        shouldDisableButton,
      ]
    );

    const onClickExistingChatButton = React.useCallback(
      () => {
        setIsButtonLoading(true);
        if (canRequestBeStopped) {
          onStop()
            .catch(err => console.error('Failed to stop AI request:', err))
            .finally(() => setIsButtonLoading(false));
        } else {
          const promise = onSubmitForExistingChat();
          (promise || Promise.resolve())
            .catch(err => console.error('Failed to send message:', err))
            .finally(() => setIsButtonLoading(false));
        }
      },
      [canRequestBeStopped, onStop, onSubmitForExistingChat]
    );

    const onClickNewChatButton = React.useCallback(
      () => {
        setIsButtonLoading(true);
        onSubmitForNewChat()
          .catch(err => console.error('Failed to start chat:', err))
          .finally(() => setIsButtonLoading(false));
      },
      [onSubmitForNewChat]
    );

    // Calculate feedback banner visibility for sticky behavior
    // (must be before conditional returns to follow React hooks rules)
    const shouldDisplayFeedbackBannerNow =
      !!aiRequest &&
      (aiRequest.mode === 'agent' || aiRequest.mode === 'orchestrator') &&
      (aiRequest.status === 'suspended' ||
        (!hasWorkingFunctionCalls &&
          !isSending &&
          aiRequest.status === 'ready'));
    const shouldDisplayFeedbackBanner = useStickyVisibility({
      shouldShow: shouldDisplayFeedbackBannerNow,
      showDelayMs: 1000,
      hideDelayMs: 300,
    });

    if (!aiRequest && aiRequestLoadingState) {
      return (
        <div
          className={classNames({
            [classes.aiRequestChatContainer]: true,
          })}
        >
          {aiRequestLoadingState.error ? (
            <PlaceholderError onRetry={onRetryLoadingAiRequest}>
              <Trans>
                This chat could not be loaded. Verify your internet connection
                or try again later.
              </Trans>
            </PlaceholderError>
          ) : (
            <DelayedPlaceholderLoader />
          )}
        </div>
      );
    }

    if (!aiRequest || standAloneForm) {
      return (
        <div
          className={classNames({
            [classes.newChatContainer]: true,
            // Move the entire screen up when the soft keyboard is open:
            'avoid-soft-keyboard': true,
          })}
        >
          <ColumnStackLayout justifyContent="center" expand noMargin>
            {!standAloneForm && (
              <Line noMargin justifyContent="center">
                <RobotIcon rotating size={40} />
              </Line>
            )}
            {!standAloneForm && (
              <Column noMargin alignItems="center">
                <Text size="bold-title" align="center">
                  <Trans>What do you want to make?</Trans>
                </Text>
              </Column>
            )}
            <form
              onSubmit={onClickNewChatButton}
              {...attachmentsDropZoneProps}
              className={classNames(attachmentsClasses.dropZone, {
                [attachmentsClasses.isDraggingFiles]: isDraggingFilesOver,
              })}
            >
              <ColumnStackLayout
                noMargin
                alignItems="stretch"
                justifyContent="stretch"
              >
                {!shouldReplaceFormWithCreditsOrSubscriptionPrompt ? (
                  <CompactTextAreaFieldWithControls
                    ref={newChatTextFieldRef}
                    maxLength={6000}
                    value={userRequestTextPerAiRequestId[''] || ''}
                    disabled={isWorking}
                    neonCorner
                    hasAnimatedNeonCorner={isWorking}
                    errored={!!lastSendError}
                    onChange={userRequestText => {
                      onUserRequestTextChange(userRequestText, '');
                    }}
                    onNavigateHistory={handleNavigateHistory}
                    onSubmit={onClickNewChatButton}
                    header={
                      <AiAttachmentDrafts
                        drafts={attachmentDrafts}
                        onRemove={localId =>
                          removeAttachmentDraft(attachmentsKey, localId)
                        }
                      />
                    }
                    onPasteFiles={addAttachmentFilesToMessage}
                    placeholder={
                      isWorking
                        ? t`Thinking about your request...`
                        : newChatPlaceholder
                    }
                    rows={getRowsAndHeight({ standAloneForm }).rows}
                    maxRows={standAloneForm ? 10 : undefined}
                    controls={
                      <Column>
                        <LineStackLayout
                          alignItems="center"
                          justifyContent="space-between"
                        >
                          <AttachFilesButton
                            disabled={isWorking}
                            onFilesChosen={addAttachmentFilesToMessage}
                          />
                          <RaisedButton
                            color="primary"
                            icon={sendButtonIcon}
                            style={{ flexShrink: 0 }}
                            disabled={isButtonLoading || shouldDisableButton}
                            onClick={onClickNewChatButton}
                          />
                        </LineStackLayout>
                      </Column>
                    }
                  />
                ) : (
                  <div
                    className={classNames({
                      [classes.creditOrSubscriptionPromptContainer]: true,
                    })}
                  >
                    <Paper
                      background="light"
                      style={{
                        ...styles.creditOrSubscriptionPaper,
                        minHeight: getRowsAndHeight({ standAloneForm }).height,
                      }}
                    >
                      <Column expand>
                        <LineStackLayout
                          alignItems="center"
                          justifyContent="space-between"
                        >
                          <LineStackLayout alignItems="center" noMargin>
                            <RobotIcon size={24} sad />
                            <Column noMargin>
                              <Text>
                                {!automaticallyUseCreditsForAiRequests ? (
                                  <Trans>
                                    You've ran out of free AI requests.
                                  </Trans>
                                ) : (
                                  <Trans>
                                    You've ran out of GDevelop Credits.
                                  </Trans>
                                )}
                              </Text>
                              <Text>
                                {!automaticallyUseCreditsForAiRequests ? (
                                  <Trans>
                                    Switch to GDevelop credits or keep building
                                    with AI.
                                  </Trans>
                                ) : increaseQuotaOffering === 'subscribe' ? (
                                  <Trans>
                                    Get a subscription to keep building with AI.
                                  </Trans>
                                ) : increaseQuotaOffering === 'upgrade' ? (
                                  <Trans>
                                    Upgrade your subscription to keep building
                                    with AI.
                                  </Trans>
                                ) : (
                                  <Trans>
                                    Get more GDevelop credits to keep building
                                    with AI.
                                  </Trans>
                                )}
                              </Text>
                            </Column>
                          </LineStackLayout>
                          {!automaticallyUseCreditsForAiRequests ? (
                            <FlatButton
                              leftIcon={<Coin fontSize="small" />}
                              primary
                              onClick={() =>
                                setAutomaticallyUseCreditsForAiRequests(true)
                              }
                              label={<Trans>Use GDevelop Credits</Trans>}
                              noBackground
                            />
                          ) : increaseQuotaOffering !== 'none' ? (
                            <RaisedButton
                              icon={<GoldCompact fontSize="small" />}
                              primary
                              onClick={() => {
                                openSubscriptionDialog({
                                  analyticsMetadata: {
                                    reason: 'AI requests (subscribe)',
                                    recommendedPlanId: 'gdevelop_gold',
                                    placementId: 'ai-requests',
                                  },
                                });
                              }}
                              label={
                                increaseQuotaOffering === 'subscribe' ? (
                                  <Trans>Get subscription</Trans>
                                ) : (
                                  <Trans>Upgrade subscription</Trans>
                                )
                              }
                            />
                          ) : (
                            <RaisedButton
                              icon={<Coin fontSize="small" />}
                              primary
                              onClick={() =>
                                openCreditsPackageDialog({
                                  placementId: 'ai-requests',
                                })
                              }
                              label={<Trans>Get more credits</Trans>}
                            />
                          )}
                        </LineStackLayout>
                      </Column>
                    </Paper>
                  </div>
                )}
                <LineStackLayout
                  noMargin
                  expand
                  alignItems="center"
                  justifyContent={
                    // In the standalone form the left-side controls (auto-edit,
                    // reasoning selector) are never rendered, so keep the usage
                    // text on the right whether or not a project is open.
                    standAloneForm ? 'flex-end' : 'space-between'
                  }
                >
                  {!standAloneForm && (
                    <LineStackLayout noMargin alignItems="center" neverShrink>
                      {hasOpenedProject && (
                        <AutoEditButton
                          isAutoEditEnabled={isAutoEditEnabled}
                          onToggle={toggleAutoEdit}
                        />
                      )}
                      <ReasoningLevelSelector
                        chosenOrDefaultAiConfigurationPresetId={
                          chosenOrDefaultAiConfigurationPresetId
                        }
                        onChooseAiConfigurationPresetId={
                          chooseAiConfigurationPresetId
                        }
                        aiConfigurationPresetsWithAvailability={
                          aiConfigurationPresetsWithAvailability
                        }
                        disabled={isWorking}
                        showSelectedLabel={!hasOpenedProject}
                      />
                    </LineStackLayout>
                  )}
                  <Column noMargin noOverflowParent>
                    {errorText || priceAndRequestsText}
                  </Column>
                </LineStackLayout>
              </ColumnStackLayout>
            </form>
          </ColumnStackLayout>
          {!standAloneForm && (
            <Column justifyContent="center">
              <Text size="body-small" color="secondary" align="center" noMargin>
                <Trans>
                  AI can help you create a new game or work on an existing one.
                  It may make mistakes: experiment and{' '}
                  <Link
                    href={getHelpLink('/interface/ai')}
                    color="secondary"
                    onClick={() =>
                      Window.openExternalURL(getHelpLink('/interface/ai'))
                    }
                  >
                    use it for learning
                  </Link>
                  .
                </Trans>{' '}
                {liveMcpServer.isSupported && (
                  <Trans>
                    You can also connect a{' '}
                    <Link
                      href="#"
                      color="secondary"
                      onClick={liveMcpServer.openSetupDialog}
                    >
                      local AI agent
                    </Link>
                    .
                  </Trans>
                )}
              </Text>
            </Column>
          )}
        </div>
      );
    }

    const userMessagesCount = (aiRequest.output || []).filter(
      message => message.type === 'message' && message.role === 'user'
    ).length;

    const isForAnotherProjectText = isForAnotherProject ? (
      <Text size="body-small" color="secondary" align="center">
        <Trans>
          This request is for another project.{' '}
          <Link
            href="#"
            onClick={() =>
              onStartOrOpenChat({
                aiRequestId: null,
              })
            }
          >
            Start a new chat
          </Link>{' '}
          to build on a new project.
        </Trans>
      </Text>
    ) : null;

    return (
      <div
        className={classNames({
          [classes.aiRequestChatContainer]: true,
        })}
      >
        <ScrollView
          ref={scrollViewRef}
          style={styles.chatScrollView}
          onScroll={onScroll}
        >
          <ChatMessages
            aiRequest={aiRequest}
            onSendFeedback={onSendFeedback}
            editorFunctionCallResults={editorFunctionCallResults}
            editorCallbacks={editorCallbacks}
            project={project}
            fileMetadata={fileMetadata}
            onProcessFunctionCalls={onProcessFunctionCalls}
            onUserRequestTextChange={onUserRequestTextChange}
            shouldBeWorkingIfNotPaused={hasWorkToProcess || isWorking}
            isForAnotherProject={isForAnotherProject}
            shouldDisplayFeedbackBanner={shouldDisplayFeedbackBanner}
            onScrollToBottom={scrollToBottom}
            hasStartedRequestButCannotContinue={
              hasStartedRequestButCannotContinue
            }
            onStartOrOpenChat={onStartOrOpenChat}
            onRetryAfterError={
              onRetryAfterError ? retryAfterErrorAndScroll : null
            }
            isSending={isSendingUserMessage}
            isWaitingForEditApproval={!!pendingEditApproval}
            savingProjectForMessageId={savingProjectForMessageId}
            forkingState={forkingState}
            onRestore={onRestore}
          />
          <Spacer />
          <ColumnStackLayout noMargin>
            {pendingEditApproval && onResolveEditApproval ? (
              <EditApprovalRow
                pendingEditApproval={pendingEditApproval}
                onResolveEditApproval={onResolveEditApproval}
                onAcceptAndEnableAutoEdit={acceptEditAndEnableAutoEdit}
              />
            ) : null}
            {userMessagesCount >= TOO_MANY_USER_MESSAGES_WARNING_COUNT ? (
              <AlertMessage
                kind={
                  userMessagesCount >= TOO_MANY_USER_MESSAGES_ERROR_COUNT
                    ? 'error'
                    : 'warning'
                }
              >
                <Trans>
                  The chat is becoming long - consider creating a new chat to
                  ask other questions. The AI will better analyze your game and
                  request in a new chat.
                </Trans>
              </AlertMessage>
            ) : null}
          </ColumnStackLayout>
        </ScrollView>
        <form
          onSubmit={onSubmitForExistingChat}
          {...attachmentsDropZoneProps}
          className={classNames(
            attachmentsClasses.dropZone,
            // Move the form up when the soft keyboard is open:
            'avoid-soft-keyboard',
            { [attachmentsClasses.isDraggingFiles]: isDraggingFilesOver }
          )}
        >
          <ColumnStackLayout
            justifyContent="stretch"
            alignItems="stretch"
            noMargin
          >
            {/* $FlowFixMe[constant-condition] */}
            {!standAloneForm && (
              <CompactTextAreaFieldWithControls
                ref={existingChatTextFieldRef}
                maxLength={6000}
                value={userRequestTextPerAiRequestId[aiRequestId] || ''}
                disabled={isWorking || isForAnotherProject}
                errored={!!lastSendError}
                neonCorner
                hasAnimatedNeonCorner={isWorking}
                onChange={userRequestText =>
                  onUserRequestTextChange(userRequestText, aiRequestId)
                }
                onNavigateHistory={handleNavigateHistory}
                placeholder={
                  aiRequest.mode === 'agent' ||
                  aiRequest.mode === 'orchestrator'
                    ? isForAnotherProject
                      ? t`You must re-open the project to continue this chat.`
                      : isWorking
                      ? t`Thinking about your request...`
                      : t`Specify something more to the AI to build`
                    : t`Ask a follow up question`
                }
                rows={2}
                maxRows={6}
                onSubmit={onClickExistingChatButton}
                header={
                  <AiAttachmentDrafts
                    drafts={attachmentDrafts}
                    onRemove={localId =>
                      removeAttachmentDraft(attachmentsKey, localId)
                    }
                  />
                }
                onPasteFiles={addAttachmentFilesToMessage}
                controls={
                  <Column>
                    <LineStackLayout
                      alignItems="center"
                      justifyContent="space-between"
                    >
                      <AttachFilesButton
                        disabled={isWorking || isForAnotherProject}
                        onFilesChosen={addAttachmentFilesToMessage}
                      />
                      <RaisedButton
                        primary={!canRequestBeStopped}
                        disabled={
                          isButtonLoading ||
                          (canRequestBeStopped ? false : shouldDisableButton)
                        }
                        icon={
                          canRequestBeStopped ? (
                            <Stop fontSize="small" />
                          ) : (
                            sendButtonIcon
                          )
                        }
                        label={null}
                        onClick={onClickExistingChatButton}
                      />
                    </LineStackLayout>
                  </Column>
                }
              />
            )}
            <LineStackLayout
              noMargin
              expand
              alignItems="center"
              justifyContent="space-between"
            >
              <LineStackLayout noMargin alignItems="center" neverShrink>
                {hasOpenedProject && (
                  <AutoEditButton
                    isAutoEditEnabled={isAutoEditEnabled}
                    onToggle={toggleAutoEdit}
                  />
                )}
                <ReasoningLevelSelector
                  chosenOrDefaultAiConfigurationPresetId={
                    chosenOrDefaultAiConfigurationPresetId
                  }
                  onChooseAiConfigurationPresetId={
                    chooseAiConfigurationPresetId
                  }
                  aiConfigurationPresetsWithAvailability={
                    aiConfigurationPresetsWithAvailability
                  }
                  disabled={isWorking}
                  showSelectedLabel={!hasOpenedProject}
                />
              </LineStackLayout>
              <Column noMargin noOverflowParent>
                {isForAnotherProjectText || errorText || priceAndRequestsText}
              </Column>
            </LineStackLayout>
          </ColumnStackLayout>
        </form>
      </div>
    );
  }
);
