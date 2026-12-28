// @flow

import * as React from 'react';
import {
  getUserUsages,
  getUserSubscription,
  getSubscriptionPlanPricingSystem,
  getUserLimits,
  getUserEarningsBalance,
} from '../Utils/GDevelopServices/Usage';
import {
  editUser,
  type EditUserChanges,
  getUserBadges,
  listDefaultRecommendations,
  listRecommendations,
  type CommunityLinks,
} from '../Utils/GDevelopServices/User';
import { getAchievements } from '../Utils/GDevelopServices/Badge';
import Authentication, {
  type LoginForm,
  type RegisterForm,
  type ChangeEmailForm,
  type AuthError,
  type ForgotPasswordForm,
  type IdentityProvider,
} from '../Utils/GDevelopServices/Authentication';
import { User as FirebaseUser } from 'firebase/auth';
import LoginDialog from './LoginDialog';
import {
  onUserLogoutForAnalytics,
  sendSignupDone,
  identifyUserForAnalytics,
  aliasUserForAnalyticsAfterSignUp,
} from '../Utils/Analytics/EventSender';
import AuthenticatedUserContext, {
  initialAuthenticatedUser,
  type AuthenticatedUser,
  authenticatedUserLoggedOutAttributes,
  authenticatedUserPropertiesLoadingState,
} from './AuthenticatedUserContext';
import CreateAccountDialog from './CreateAccountDialog';
import EditProfileDialog from './EditProfileDialog';
import ChangeEmailDialog from './ChangeEmailDialog';
import EmailVerificationDialog from './EmailVerificationDialog';
import { type PreferencesValues } from '../MainFrame/Preferences/PreferencesContext';
import {
  listUserCloudProjects,
  type CloudProjectWithUserAccessInfo,
} from '../Utils/GDevelopServices/Project';
import { clearCloudProjectCookies } from '../ProjectsStorage/CloudStorageProvider/CloudProjectCookies';
import {
  listReceivedAssetShortHeaders,
  listReceivedAssetPacks,
  listReceivedGameTemplates,
  listReceivedBundles,
} from '../Utils/GDevelopServices/Asset';
import { Trans } from '@lingui/macro';
import Snackbar from '@material-ui/core/Snackbar';
import RequestDeduplicator from '../Utils/RequestDeduplicator';
import { burstCloudProjectAutoSaveCache } from '../ProjectsStorage/CloudStorageProvider/CloudProjectOpener';
import { extractGDevelopApiErrorStatusAndCode } from '../Utils/GDevelopServices/Errors';
import { showErrorBox } from '../UI/Messages/MessageBox';
import { userCancellationErrorName } from '../LoginProvider/Utils';
import { listUserPurchases } from '../Utils/GDevelopServices/Shop';
import { listNotifications } from '../Utils/GDevelopServices/Notification';
import LoginWithPurchaseClaimDialog from './LoginWithPurchaseClaimDialog';
import CreateAccountWithPurchaseClaimDialog from './CreateAccountWithPurchaseClaimDialog';
import { type ClaimedProductOptions } from './PurchaseClaimDialog';
type Props = {|
  authentication: Authentication,
  preferencesValues: PreferencesValues,
  children: React.Node,
|};

type State = {|
  authenticatedUser: AuthenticatedUser,
  loginDialogOpen: boolean,
  loginWithPurchaseClaimDialogOpen: boolean,
  createAccountDialogOpen: boolean,
  createAccountWithPurchaseClaimDialogOpen: boolean,
  loginInProgress: boolean,
  createAccountInProgress: boolean,
  editProfileDialogOpen: boolean,
  editInProgress: boolean,
  deleteInProgress: boolean,
  apiCallError: ?AuthError,
  resetPasswordDialogOpen: boolean,
  emailVerificationDialogOpen: boolean,
  emailVerificationDialogProps: {|
    sendEmailAutomatically: boolean,
    showSendEmailButton: boolean,
  |},
  forgotPasswordInProgress: boolean,
  changeEmailDialogOpen: boolean,
  changeEmailInProgress: boolean,
  userSnackbarMessage: ?React.Node,
|};

const cleanUserTracesOnDevice = async () => {
  await Promise.all([
    clearCloudProjectCookies(),
    burstCloudProjectAutoSaveCache(),
  ]);
};

const TEN_SECONDS = 10 * 1000;
const ONE_MINUTE = 6 * TEN_SECONDS;

export default class AuthenticatedUserProvider extends React.Component<
  Props,
  State
> {
  // $FlowFixMe[missing-local-annot]
  state = {
    authenticatedUser: initialAuthenticatedUser,
    loginDialogOpen: false,
    loginWithPurchaseClaimDialogOpen: false,
    createAccountDialogOpen: false,
    createAccountWithPurchaseClaimDialogOpen: false,
    loginInProgress: false,
    createAccountInProgress: false,
    editProfileDialogOpen: false,
    editInProgress: false,
    deleteInProgress: false,
    apiCallError: null,
    resetPasswordDialogOpen: false,
    emailVerificationDialogOpen: false,
    emailVerificationDialogProps: {
      sendEmailAutomatically: false,
      showSendEmailButton: false,
    },
    forgotPasswordInProgress: false,
    changeEmailDialogOpen: false,
    changeEmailInProgress: false,
    userSnackbarMessage: null,
  };
  _automaticallyUpdateUserProfile = true;
  _hasNotifiedUserAboutEmailVerification = false;
  _abortController: ?AbortController = null;
  _notificationPollingIntervalId: ?IntervalID = null;

  // Cloud projects are requested in 2 different places at app opening.
  // - First one comes from user authenticating and automatically fetching
  //   their cloud projects;
  // - Second one comes from the homepage fetching the cloud projects regularly.
  // $FlowFixMe[missing-local-annot]
  _cloudProjectListingDeduplicator = (new RequestDeduplicator<
    Array<CloudProjectWithUserAccessInfo>
  >(listUserCloudProjects): RequestDeduplicator<
    Array<CloudProjectWithUserAccessInfo>
  >);

  async componentDidMount() {
    // Wait for Firebase to complete its initial auth check before doing anything.
    // This prevents a race condition where we check auth state before Firebase
    // has finished initializing, causing us to incorrectly think the user is logged out.
    await this.props.authentication.waitForInitialAuthCheck();

    this._initializeAuthenticatedUser();

    // Those callbacks are added a bit too late (after the authentication `hasAuthChanged` has already been triggered)
    // So this is not called at the startup, but only when the user logs in or log out.

    // Listen to when the user logs out.
    // 1. Send this information to analytics, to reset the user being identified.
    // 2. Fetch the user profile, which will reset the user to an unauthenticated state.
    this.props.authentication.addUserLogoutListener(onUserLogoutForAnalytics);
    this.props.authentication.addUserLogoutListener(
      this._fetchUserProfileWithoutThrowingErrors
    );

    // When the authenticated user changes, we need to react accordingly
    // This can happen:
    // - at the login, signup, profile edit. These methods are taking care of
    //   fetching the user profile by themselves, so they will disable the automatic
    //   refresh.
    // - at any other moment (Firebase user was updated), in which case it's probably
    //   not a problem to fetch again the user profile.
    this.props.authentication.addUserUpdateListener(() => {
      if (this._automaticallyUpdateUserProfile) {
        console.info(
          'Fetching user profile as the authenticated user changed...'
        );
        this._fetchUserProfileWithoutThrowingErrors();
      } else {
        console.info(
          'The authenticated user changed, but not fetching the user profile again (deactivated).'
        );
      }
    });

    // At startup, check if the user is already logged in with Firebase.
    // Note: We can now safely check this synchronously because we've waited for
    // Firebase's initial auth check to complete above.
    if (this.props.authentication.getFirebaseUserSync()) {
      // The user is logged already: fetch its user profile (because the "user update"
      // won't trigger, as registered too late).
      console.info(
        'Fetching user profile as authenticated user found at startup...'
      );
      this._automaticallyUpdateUserProfile = false;
      await this._fetchUserProfileWithoutThrowingErrors({ resetState: true });
      this._automaticallyUpdateUserProfile = true;
    } else {
      console.info('No authenticated user found at startup.');
      this._markAuthenticatedUserAsLoggedOut();
      // If the user is not logged, we still need to identify the user for analytics.
      // But don't do anything else, the user is already logged or being logged.
      identifyUserForAnalytics(this.state.authenticatedUser);
    }
  }

  // This should be called only on the first mount of the provider.
  _initializeAuthenticatedUser() {
    this._fetchAchievements();
    this.setState(({ authenticatedUser }) => ({
      authenticatedUser: {
        ...initialAuthenticatedUser,
        onLogin: this._doLogin,
        onLoginWithProvider: this._doLoginWithProvider,
        onCancelLoginOrSignUp: this._cancelLoginOrSignUp,
        onLogout: this._doLogout,
        onCreateAccount: this._doCreateAccount,
        onEditProfile: this._doEdit,
        onResetPassword: this._doForgotPassword,
        onBadgesChanged: this._fetchUserBadges,
        onCloudProjectsChanged: this._fetchUserCloudProjects,
        onOpenLoginDialog: () => this.openLoginDialog(true),
        onOpenLoginWithPurchaseClaimDialog: (
          claimedProductOptions: ClaimedProductOptions
        ) => this.openLoginWithPurchaseClaimDialog(true, claimedProductOptions),
        onOpenEditProfileDialog: () => this.openEditProfileDialog(true),
        onOpenChangeEmailDialog: () => this.openChangeEmailDialog(true),
        onOpenCreateAccountDialog: () => this.openCreateAccountDialog(true),
        onOpenCreateAccountWithPurchaseClaimDialog: (
          claimedProductOptions: ClaimedProductOptions
        ) =>
          this.openCreateAccountWithPurchaseClaimDialog(
            true,
            claimedProductOptions
          ),
        onOpenPurchaseClaimDialog: (
          claimedProductOptions: ClaimedProductOptions
        ) => this.openPurchaseClaimDialog(claimedProductOptions),
        onClosePurchaseClaimDialog: () => this.openPurchaseClaimDialog(null),
        onRefreshUserProfile: this._fetchUserProfile,
        onRefreshFirebaseProfile: async () => {
          await this._reloadFirebaseProfile();
        },
        onRefreshSubscription: this._fetchUserSubscriptionLimitsAndUsages,
        onRefreshLimits: this._fetchUserLimits,
        onRefreshGameTemplatePurchases: this._fetchUserGameTemplatePurchases,
        onRefreshAssetPackPurchases: this._fetchUserAssetPackPurchases,
        onRefreshCoursePurchases: this._fetchUserCoursePurchases,
        onRefreshBundlePurchases: this._fetchUserBundlePurchases,
        onRefreshEarningsBalance: this._fetchEarningsBalance,
        onRefreshNotifications: this._fetchUserNotifications,
        onPurchaseSuccessful: this._fetchUserProducts,
        onSendEmailVerification: this._doSendEmailVerification,
        onOpenEmailVerificationDialog: ({
          sendEmailAutomatically,
          showSendEmailButton,
        }: {|
          sendEmailAutomatically: boolean,
          showSendEmailButton: boolean,
        |}) =>
          this.openEmailVerificationDialog({
            open: true,
            sendEmailAutomatically,
            showSendEmailButton,
          }),
        onAcceptGameStatsEmail: this._doAcceptGameStatsEmail,
        getAuthorizationHeader: () =>
          this.props.authentication.getAuthorizationHeader(),
      },
    }));
    this._hasNotifiedUserAboutEmailVerification = false;
  }

  // This should be called every time the user is detected as logged out.
  // - At startup, if the user is not logged in.
  // - When the user logs out.
  // - When the user deletes their account.
  _markAuthenticatedUserAsLoggedOut() {
    if (this._notificationPollingIntervalId) {
      clearInterval(this._notificationPollingIntervalId);
      this._notificationPollingIntervalId = null;
    }
    // $FlowFixMe[incompatible-type]
    this.setState(({ authenticatedUser }) => ({
      authenticatedUser: {
        ...authenticatedUser,
        ...authenticatedUserLoggedOutAttributes,
      },
    }));
    this._hasNotifiedUserAboutEmailVerification = false;

    listDefaultRecommendations().then(
      recommendations =>
        this.setState(({ authenticatedUser }) => ({
          authenticatedUser: {
            ...authenticatedUser,
            recommendations,
          },
        })),
      error => {
        console.error('Error while loading default recommendations:', error);
      }
    );
  }

  // $FlowFixMe[value-as-type]
  _reloadFirebaseProfile = async (): Promise<?FirebaseUser> => {
    const { authentication } = this.props;

    try {
      const firebaseUser = await authentication.getFirebaseUser();
      if (!firebaseUser) {
        this._markAuthenticatedUserAsLoggedOut();
        return null;
      }

      this.setState(({ authenticatedUser }) => ({
        authenticatedUser: {
          ...authenticatedUser,
          firebaseUser,
        },
      }));
      return firebaseUser;
    } catch (error) {
      console.error('Unable to fetch the authenticated Firebase user:', error);
      this._markAuthenticatedUserAsLoggedOut();
      throw error;
    }
  };

  _fetchUserProfileWithoutThrowingErrors = async (
    options: ?{
      dontNotifyAboutEmailVerification?: boolean,
      resetState?: boolean,
    }
  ) => {
    try {
      await this._fetchUserProfile(options);
    } catch (error) {
      console.error(
        'Error while fetching the user profile - but ignoring it.',
        error
      );
    }
  };

  _fetchUserProfile = async (
    options: ?{
      dontNotifyAboutEmailVerification?: boolean,
      /**
       * By default, fetching the user does not reset their attributes to a null state
       * to avoid the UI displaying loaders everywhere. This boolean should be set
       * to true when such a result is expected (during login for instance).
       */
      resetState?: boolean,
    }
  ): Promise<void> => {
    const { authentication } = this.props;

    this.setState(({ authenticatedUser }) => {
      let newAuthenticatedUser: AuthenticatedUser = {
        ...authenticatedUser,
        loginState: 'loggingIn',
        cloudProjectsFetchingErrorLabel: null,
      };
      if (options && options.resetState) {
        newAuthenticatedUser = {
          ...newAuthenticatedUser,
          ...authenticatedUserPropertiesLoadingState,
        };
      }

      return {
        authenticatedUser: newAuthenticatedUser,
      };
    });

    // First ensure the Firebase authenticated user is up to date
    // (and let the error propagate if any).
    let firebaseUser;
    try {
      firebaseUser = await this._reloadFirebaseProfile();
      if (!firebaseUser) {
        console.info('User is not authenticated.');
        return;
      }
    } catch (error) {
      console.error('Unable to fetch the authenticated Firebase user:', error);
      throw error;
    }

    // Fetching user profile related information, but independently from
    // the user profile itself, to not block in case one of these calls
    // fails.
    getUserUsages(authentication.getAuthorizationHeader, firebaseUser.uid).then(
      usages =>
        this.setState(({ authenticatedUser }) => ({
          authenticatedUser: {
            ...authenticatedUser,
            usages,
          },
        })),
      error => {
        console.error('Error while loading user usages:', error);
      }
    );
    getUserSubscription(
      authentication.getAuthorizationHeader,
      firebaseUser.uid
    ).then(
      subscription => {
        this.setState(({ authenticatedUser }) => ({
          authenticatedUser: {
            ...authenticatedUser,
            subscription,
          },
        }));
        if (
          subscription &&
          !!subscription.pricingSystemId &&
          !['REDEMPTION_CODE', 'MANUALLY_ADDED', 'TEAM_MEMBER'].includes(
            subscription.pricingSystemId
          )
        ) {
          // $FlowFixMe[incompatible-type]
          getSubscriptionPlanPricingSystem(subscription.pricingSystemId).then(
            subscriptionPricingSystem => {
              this.setState(({ authenticatedUser }) => ({
                authenticatedUser: {
                  ...authenticatedUser,
                  subscriptionPricingSystem,
                },
              }));
            }
          );
        } else {
          this.setState(({ authenticatedUser }) => ({
            authenticatedUser: {
              ...authenticatedUser,
              subscriptionPricingSystem: null,
            },
          }));
        }
      },
      error => {
        console.error('Error while loading user subscriptions:', error);
      }
    );
    getUserLimits(authentication.getAuthorizationHeader, firebaseUser.uid).then(
      limits =>
        this.setState(({ authenticatedUser }) => ({
          authenticatedUser: {
            ...authenticatedUser,
            limits,
          },
        })),
      error => {
        console.error('Error while loading user limits:', error);
      }
    );
    getUserEarningsBalance(
      authentication.getAuthorizationHeader,
      firebaseUser.uid
    ).then(
      userEarningsBalance =>
        this.setState(({ authenticatedUser }) => ({
          authenticatedUser: {
            ...authenticatedUser,
            userEarningsBalance,
          },
        })),
      error => {
        console.error('Error while loading user earnings balance:', error);
      }
    );
    this._cloudProjectListingDeduplicator
      .launchRequestOrGetOngoingPromise([
        authentication.getAuthorizationHeader,
        firebaseUser.uid,
      ])
      .then(
        cloudProjects =>
          this.setState(({ authenticatedUser }) => ({
            authenticatedUser: {
              ...authenticatedUser,
              cloudProjects,
            },
          })),
        error => {
          console.error('Error while loading user cloud projects:', error);
          this.setState(({ authenticatedUser }) => ({
            authenticatedUser: {
              ...authenticatedUser,
              cloudProjectsFetchingErrorLabel: (
                <Trans>
                  We couldn't load your cloud projects. Verify your internet
                  connection or try again later.
                </Trans>
              ),
            },
          }));
        }
      );
    listReceivedAssetPacks(authentication.getAuthorizationHeader, {
      userId: firebaseUser.uid,
    }).then(
      receivedAssetPacks =>
        this.setState(({ authenticatedUser }) => ({
          authenticatedUser: {
            ...authenticatedUser,
            receivedAssetPacks,
          },
        })),
      error => {
        console.error('Error while loading received asset packs:', error);
      }
    );
    listReceivedAssetShortHeaders(authentication.getAuthorizationHeader, {
      userId: firebaseUser.uid,
    }).then(
      receivedAssetShortHeaders =>
        this.setState(({ authenticatedUser }) => ({
          authenticatedUser: {
            ...authenticatedUser,
            receivedAssetShortHeaders,
          },
        })),
      error => {
        console.error(
          'Error while loading received asset short headers:',
          error
        );
      }
    );
    listRecommendations(authentication.getAuthorizationHeader, {
      userId: firebaseUser.uid,
    }).then(
      recommendations =>
        this.setState(({ authenticatedUser }) => ({
          authenticatedUser: {
            ...authenticatedUser,
            recommendations,
          },
        })),
      error => {
        const extractedStatusAndCode = extractGDevelopApiErrorStatusAndCode(
          error
        );
        if (extractedStatusAndCode && extractedStatusAndCode.status === 404) {
          console.warn(
            'List recommendations endpoint returned 404, user might not have completed survey.'
          );
        } else {
          console.error('Error while loading recommendations:', error);
        }
      }
    );
    listReceivedGameTemplates(authentication.getAuthorizationHeader, {
      userId: firebaseUser.uid,
    }).then(
      receivedGameTemplates =>
        this.setState(({ authenticatedUser }) => ({
          authenticatedUser: {
            ...authenticatedUser,
            receivedGameTemplates,
          },
        })),
      error => {
        console.error('Error while loading received game templates:', error);
      }
    );
    listReceivedBundles(authentication.getAuthorizationHeader, {
      userId: firebaseUser.uid,
    }).then(
      receivedBundles =>
        this.setState(({ authenticatedUser }) => ({
          authenticatedUser: {
            ...authenticatedUser,
            receivedBundles,
          },
        })),
      error => {
        console.error('Error while loading received bundles:', error);
      }
    );
    listUserPurchases(authentication.getAuthorizationHeader, {
      userId: firebaseUser.uid,
      productType: 'game-template',
      role: 'receiver',
    }).then(
      gameTemplatePurchases =>
        this.setState(({ authenticatedUser }) => ({
          authenticatedUser: {
            ...authenticatedUser,
            gameTemplatePurchases,
          },
        })),
      error => {
        console.error('Error while loading game template purchases:', error);
      }
    );
    listUserPurchases(authentication.getAuthorizationHeader, {
      userId: firebaseUser.uid,
      productType: 'asset-pack',
      role: 'receiver',
    }).then(
      assetPackPurchases =>
        this.setState(({ authenticatedUser }) => ({
          authenticatedUser: {
            ...authenticatedUser,
            assetPackPurchases,
          },
        })),
      error => {
        console.error('Error while loading asset pack purchases:', error);
      }
    );
    listUserPurchases(authentication.getAuthorizationHeader, {
      userId: firebaseUser.uid,
      productType: 'course',
      role: 'receiver',
    }).then(
      coursePurchases =>
        this.setState(({ authenticatedUser }) => ({
          authenticatedUser: {
            ...authenticatedUser,
            coursePurchases,
          },
        })),
      error => {
        console.error('Error while loading course purchases:', error);
      }
    );
    listUserPurchases(authentication.getAuthorizationHeader, {
      userId: firebaseUser.uid,
      productType: 'bundle',
      role: 'receiver',
    }).then(
      bundlePurchases =>
        this.setState(({ authenticatedUser }) => ({
          authenticatedUser: {
            ...authenticatedUser,
            bundlePurchases,
          },
        })),
      error => {
        console.error('Error while loading bundle purchases:', error);
      }
    );
    getUserBadges(firebaseUser.uid).then(
      badges =>
        this.setState(({ authenticatedUser }) => ({
          authenticatedUser: {
            ...authenticatedUser,
            badges,
          },
        })),
      error => {
        console.error('Error while loading user badges:', error);
      }
    );
    listNotifications(authentication.getAuthorizationHeader, {
      userId: firebaseUser.uid,
    }).then(
      notifications =>
        this.setState(({ authenticatedUser }) => ({
          authenticatedUser: {
            ...authenticatedUser,
            notifications,
          },
        })),
      error => {
        console.error('Error while loading user notifications:', error);
      }
    );
    this._fetchAchievements();

    // Load and wait for the user profile to be fetched.
    // (and let the error propagate if any).
    let userProfile;
    try {
      userProfile = await authentication.getUserProfile(
        authentication.getAuthorizationHeader
      );
    } catch (error) {
      const extractedStatusAndCode = extractGDevelopApiErrorStatusAndCode(
        error
      );
      if (
        !authentication.isUsingPersonalAccessToken() ||
        !extractedStatusAndCode ||
        (extractedStatusAndCode.status !== 401 &&
          extractedStatusAndCode.status !== 403)
      )
        throw error;

      console.error(
        'The personal access token given to GDevelop was refused: it was revoked, has expired or is not valid. Nobody is logged in. Create a new token from your GDevelop profile.'
      );
      authentication.refusePersonalAccessToken();
      this.showUserSnackbar({
        message: (
          <Trans>
            The personal access token given to GDevelop was refused: it was
            revoked, has expired or is not valid.
          </Trans>
        ),
      });
      return this._fetchUserProfile(options);
    }

    if (!userProfile.isCreator) {
      // If the user is not a creator, then update the profile to say they now are.
      try {
        await editUser(authentication.getAuthorizationHeader, {
          editedUserId: userProfile.id,
          userId: userProfile.id,
          changes: { isCreator: true },
        });
      } catch (error) {
        // Catch the error so that the user profile is still fetched.
        console.error('Error while updating the user profile:', error);
      }
    }

    if (!this._notificationPollingIntervalId) {
      this._notificationPollingIntervalId = setInterval(() => {
        // This property is correctly updated by Electron, browsers and capacitor.
        if (document.visibilityState === 'visible') {
          this._fetchUserNotifications();
        }
      }, 10 * ONE_MINUTE);
    }

    this.setState(
      ({ authenticatedUser }) => ({
        authenticatedUser: {
          ...authenticatedUser,
          profile: userProfile,
          // Make sure we set loginState and authenticated at the same time,
          // in case we read both values from the state in the app.
          loginState: 'done',
          authenticated: true,
        },
      }),
      () => {
        // We call this function every time the user is fetched, as it will
        // automatically prevent the event to be sent if the user attributes haven't changed.
        identifyUserForAnalytics(this.state.authenticatedUser);
        if (!options || !options.dontNotifyAboutEmailVerification) {
          this._notifyUserAboutEmailVerification();
        }
      }
    );
  };

  _fetchUserSubscription = async () => {
    const { authentication } = this.props;
    const firebaseUser = this.state.authenticatedUser.firebaseUser;
    if (!firebaseUser) return;

    try {
      const subscription = await getUserSubscription(
        authentication.getAuthorizationHeader,
        firebaseUser.uid
      );
      this.setState(({ authenticatedUser }) => ({
        authenticatedUser: {
          ...authenticatedUser,
          subscription,
        },
      }));
      if (
        subscription &&
        !!subscription.pricingSystemId &&
        !['REDEMPTION_CODE', 'MANUALLY_ADDED', 'TEAM_MEMBER'].includes(
          subscription.pricingSystemId
        )
      ) {
        const subscriptionPricingSystem = await getSubscriptionPlanPricingSystem(
          // $FlowFixMe[incompatible-type]
          subscription.pricingSystemId
        );
        this.setState(({ authenticatedUser }) => ({
          authenticatedUser: {
            ...authenticatedUser,
            subscriptionPricingSystem,
          },
        }));
      } else {
        this.setState(({ authenticatedUser }) => ({
          authenticatedUser: {
            ...authenticatedUser,
            subscriptionPricingSystem: null,
          },
        }));
      }
    } catch (error) {
      console.error('Error while loading user subscriptions:', error);
    }
  };

  _fetchUserNotifications = async () => {
    const { authentication } = this.props;
    const firebaseUser = this.state.authenticatedUser.firebaseUser;
    if (!firebaseUser) return;

    try {
      const notifications = await listNotifications(
        authentication.getAuthorizationHeader,
        { userId: firebaseUser.uid }
      );

      this.setState(({ authenticatedUser }) => ({
        authenticatedUser: {
          ...authenticatedUser,
          notifications,
        },
      }));
    } catch (error) {
      console.error('Error while loading user notifications:', error);
    }
  };

  _fetchUserUsages = async () => {
    const { authentication } = this.props;
    const firebaseUser = this.state.authenticatedUser.firebaseUser;
    if (!firebaseUser) return;

    try {
      const usages = await getUserUsages(
        authentication.getAuthorizationHeader,
        firebaseUser.uid
      );
      this.setState(({ authenticatedUser }) => ({
        authenticatedUser: {
          ...authenticatedUser,
          usages,
        },
      }));
    } catch (error) {
      console.error('Error while loading user usages:', error);
    }
  };

  _fetchEarningsBalance = async () => {
    const { authentication } = this.props;
    const firebaseUser = this.state.authenticatedUser.firebaseUser;
    if (!firebaseUser) return;

    try {
      const userEarningsBalance = await getUserEarningsBalance(
        authentication.getAuthorizationHeader,
        firebaseUser.uid
      );
      this.setState(({ authenticatedUser }) => ({
        authenticatedUser: {
          ...authenticatedUser,
          userEarningsBalance,
        },
      }));
    } catch (error) {
      console.error('Error while loading user earnings balance:', error);
    }
  };

  _fetchUserLimits = async () => {
    const { authentication } = this.props;
    const firebaseUser = this.state.authenticatedUser.firebaseUser;
    if (!firebaseUser) return;

    try {
      const limits = await getUserLimits(
        authentication.getAuthorizationHeader,
        firebaseUser.uid
      );
      this.setState(({ authenticatedUser }) => ({
        authenticatedUser: {
          ...authenticatedUser,
          limits,
        },
      }));
    } catch (error) {
      console.error('Error while loading user limits:', error);
    }
  };

  _fetchUserSubscriptionLimitsAndUsages = async () => {
    await Promise.all([
      this._fetchUserSubscription(),
      this._fetchUserUsages(),
      this._fetchUserLimits(),
    ]);
  };

  _fetchUserAssetPacks = async () => {
    const { authentication } = this.props;
    const firebaseUser = this.state.authenticatedUser.firebaseUser;
    if (!firebaseUser) return;

    try {
      const receivedAssetPacks = await listReceivedAssetPacks(
        authentication.getAuthorizationHeader,
        {
          userId: firebaseUser.uid,
        }
      );

      this.setState(({ authenticatedUser }) => ({
        authenticatedUser: {
          ...authenticatedUser,
          receivedAssetPacks,
        },
      }));
    } catch (error) {
      console.error('Error while loading received asset packs:', error);
    }
  };

  _fetchUserAssetShortHeaders = async () => {
    const { authentication } = this.props;
    const firebaseUser = this.state.authenticatedUser.firebaseUser;
    if (!firebaseUser) return;

    try {
      const receivedAssetShortHeaders = await listReceivedAssetShortHeaders(
        authentication.getAuthorizationHeader,
        {
          userId: firebaseUser.uid,
        }
      );

      this.setState(({ authenticatedUser }) => ({
        authenticatedUser: {
          ...authenticatedUser,
          receivedAssetShortHeaders,
        },
      }));
    } catch (error) {
      console.error('Error while loading received asset short headers:', error);
    }
  };

  _fetchUserGameTemplates = async () => {
    const { authentication } = this.props;
    const firebaseUser = this.state.authenticatedUser.firebaseUser;
    if (!firebaseUser) return;

    try {
      const receivedGameTemplates = await listReceivedGameTemplates(
        authentication.getAuthorizationHeader,
        {
          userId: firebaseUser.uid,
        }
      );

      this.setState(({ authenticatedUser }) => ({
        authenticatedUser: {
          ...authenticatedUser,
          receivedGameTemplates,
        },
      }));
    } catch (error) {
      console.error('Error while loading received game templates:', error);
    }
  };

  _fetchUserBundles = async () => {
    const { authentication } = this.props;
    const firebaseUser = this.state.authenticatedUser.firebaseUser;
    if (!firebaseUser) return;

    try {
      const receivedBundles = await listReceivedBundles(
        authentication.getAuthorizationHeader,
        {
          userId: firebaseUser.uid,
        }
      );

      this.setState(({ authenticatedUser }) => ({
        authenticatedUser: {
          ...authenticatedUser,
          receivedBundles,
        },
      }));
    } catch (error) {
      console.error('Error while loading received bundles:', error);
    }
  };

  _fetchUserGameTemplatePurchases = async () => {
    const { authentication } = this.props;
    const firebaseUser = this.state.authenticatedUser.firebaseUser;
    if (!firebaseUser) return;

    try {
      const gameTemplatePurchases = await listUserPurchases(
        authentication.getAuthorizationHeader,
        {
          userId: firebaseUser.uid,
          productType: 'game-template',
          role: 'receiver',
        }
      );

      this.setState(({ authenticatedUser }) => ({
        authenticatedUser: {
          ...authenticatedUser,
          gameTemplatePurchases,
        },
      }));
    } catch (error) {
      console.error('Error while loading game template purchases:', error);
    }
  };

  _fetchUserAssetPackPurchases = async () => {
    const { authentication } = this.props;
    const firebaseUser = this.state.authenticatedUser.firebaseUser;
    if (!firebaseUser) return;

    try {
      const assetPackPurchases = await listUserPurchases(
        authentication.getAuthorizationHeader,
        {
          userId: firebaseUser.uid,
          productType: 'asset-pack',
          role: 'receiver',
        }
      );

      this.setState(({ authenticatedUser }) => ({
        authenticatedUser: {
          ...authenticatedUser,
          assetPackPurchases,
        },
      }));
    } catch (error) {
      console.error('Error while loading asset pack purchases:', error);
    }
  };

  _fetchUserCoursePurchases = async () => {
    const { authentication } = this.props;
    const firebaseUser = this.state.authenticatedUser.firebaseUser;
    if (!firebaseUser) return;

    try {
      const coursePurchases = await listUserPurchases(
        authentication.getAuthorizationHeader,
        {
          userId: firebaseUser.uid,
          productType: 'course',
          role: 'receiver',
        }
      );

      this.setState(({ authenticatedUser }) => ({
        authenticatedUser: {
          ...authenticatedUser,
          coursePurchases,
        },
      }));
    } catch (error) {
      console.error('Error while loading course purchases:', error);
    }
  };

  _fetchUserBundlePurchases = async () => {
    const { authentication } = this.props;
    const firebaseUser = this.state.authenticatedUser.firebaseUser;
    if (!firebaseUser) return;

    try {
      const bundlePurchases = await listUserPurchases(
        authentication.getAuthorizationHeader,
        {
          userId: firebaseUser.uid,
          productType: 'bundle',
          role: 'receiver',
        }
      );

      this.setState(({ authenticatedUser }) => ({
        authenticatedUser: {
          ...authenticatedUser,
          bundlePurchases,
        },
      }));
    } catch (error) {
      console.error('Error while loading bundle purchases:', error);
    }
  };

  _fetchUserProducts = async () => {
    await Promise.all([
      this._fetchUserAssetPacks(),
      this._fetchUserAssetShortHeaders(),
      this._fetchUserGameTemplates(),
      this._fetchUserBundles(),
    ]);
  };

  _fetchUserCloudProjects = async () => {
    const { authentication } = this.props;
    const { firebaseUser } = this.state.authenticatedUser;
    if (!firebaseUser) return;

    this.setState(({ authenticatedUser }) => ({
      authenticatedUser: {
        ...authenticatedUser,
        cloudProjectsFetchingErrorLabel: null,
      },
    }));

    this._cloudProjectListingDeduplicator
      .launchRequestOrGetOngoingPromise([
        authentication.getAuthorizationHeader,
        firebaseUser.uid,
      ])
      .then(
        cloudProjects =>
          this.setState(({ authenticatedUser }) => ({
            authenticatedUser: {
              ...authenticatedUser,
              cloudProjects,
            },
          })),
        error => {
          console.error('Error while loading user cloud projects:', error);
          this.setState(({ authenticatedUser }) => ({
            authenticatedUser: {
              ...authenticatedUser,
              cloudProjectsFetchingErrorLabel: (
                <Trans>
                  We couldn't load your cloud projects. Verify your internet
                  connection or try again later.
                </Trans>
              ),
            },
          }));
        }
      );
  };

  _fetchUserBadges = async () => {
    const { firebaseUser } = this.state.authenticatedUser;
    if (!firebaseUser) return;
    try {
      const badges = await getUserBadges(firebaseUser.uid);
      this.setState(({ authenticatedUser }) => ({
        authenticatedUser: {
          ...authenticatedUser,
          badges,
        },
      }));
    } catch (error) {
      console.error('Error while loading user badges:', error);
    }
  };

  _fetchAchievements = async () => {
    // Load achievements only once, as they are the same across all users.
    if (this.state.authenticatedUser.achievements) return;

    try {
      const achievements = await getAchievements();
      this.setState(({ authenticatedUser }) => ({
        authenticatedUser: {
          ...authenticatedUser,
          achievements,
        },
      }));
    } catch (error) {
      console.error('Error while loading achievements:', error);
    }
  };

  _notifyUserAboutEmailVerification = () => {
    const { profile, firebaseUser } = this.state.authenticatedUser;
    if (!profile) return;
    if (firebaseUser && firebaseUser.emailVerified) return;

    const now = Date.now();
    // If the user has not verified their email when logging in we show a dialog to do so.
    // - If they just registered, we don't send the email again as it will be sent automatically,
    // nor do we show a button to send again.
    // - If they are just logging in, we don't send the email but we show a button to send again.
    // Use a boolean to show the dialog only once.
    const accountAgeInMs = now - profile.createdAt;
    const hasJustCreatedAccount = accountAgeInMs < TEN_SECONDS;
    if (!this._hasNotifiedUserAboutEmailVerification) {
      setTimeout(() => {
        this.openEmailVerificationDialog({
          open: true,
          sendEmailAutomatically: false,
          showSendEmailButton: !hasJustCreatedAccount,
        });
      }, 1000);
    }
  };

  _doLogout = async () => {
    if (this.props.authentication) {
      await this.props.authentication.logout();
    }
    this._markAuthenticatedUserAsLoggedOut();
    cleanUserTracesOnDevice();
    this.showUserSnackbar({
      message: <Trans>You're now logged out</Trans>,
    });
  };

  _showLoginSnackbar = (authenticatedUser: AuthenticatedUser) => {
    const username = authenticatedUser.profile
      ? authenticatedUser.profile.username
      : null;
    this.showUserSnackbar({
      message: username ? (
        <Trans>👋 Good to see you {username}!</Trans>
      ) : (
        <Trans>👋 Good to see you!</Trans>
      ),
    });
  };

  _doLoginWithProvider = async (provider: IdentityProvider) => {
    const { authentication } = this.props;
    if (!authentication) return;

    this.setState(({ authenticatedUser }) => ({
      // This function is used for both account creation & login.
      createAccountInProgress: true,
      loginInProgress: true,
      apiCallError: null,
      authenticatedUser: {
        ...authenticatedUser,
        creatingOrLoggingInAccount: true,
        authenticationError: null,
      },
    }));
    this._automaticallyUpdateUserProfile = false;
    try {
      this._abortController = new AbortController();
      await authentication.loginWithProvider({
        provider,
        signal: this._abortController.signal,
      });
      await this._fetchUserProfileWithoutThrowingErrors({ resetState: true });
      this.openLoginDialog(false);
      this.openLoginWithPurchaseClaimDialog(
        false,
        this.state.authenticatedUser.claimedProductOptions
      );
      this.openCreateAccountDialog(false);
      this.openCreateAccountWithPurchaseClaimDialog(
        false,
        this.state.authenticatedUser.claimedProductOptions
      );
      this._showLoginSnackbar(this.state.authenticatedUser);
    } catch (apiCallError) {
      if (apiCallError.name !== userCancellationErrorName) {
        showErrorBox({
          rawError: apiCallError,
          errorId: 'login-with-provider',
          doNotReport: true,
          message: `An error occurred while logging in with provider ${provider}. Please check your internet connection or try again later.`,
        });
        this.setState(({ authenticatedUser }) => ({
          apiCallError,
          authenticatedUser: {
            ...authenticatedUser,
            authenticationError: apiCallError,
          },
        }));
      }
    }
    this.setState(({ authenticatedUser }) => ({
      createAccountInProgress: false,
      loginInProgress: false,
      authenticatedUser: {
        ...authenticatedUser,
        creatingOrLoggingInAccount: false,
      },
    }));
    this._automaticallyUpdateUserProfile = true;
  };

  _cancelLoginOrSignUp = () => {
    if (this._abortController) {
      this._abortController.abort();
      this._abortController = null;
    }
  };

  _doLogin = async (form: LoginForm) => {
    const { authentication } = this.props;
    if (!authentication) return;

    this.setState(({ authenticatedUser }) => ({
      loginInProgress: true,
      apiCallError: null,
      authenticatedUser: {
        ...authenticatedUser,
        creatingOrLoggingInAccount: true,
        authenticationError: null,
      },
    }));
    this._automaticallyUpdateUserProfile = false;
    try {
      await authentication.login(form);
      await this._fetchUserProfileWithoutThrowingErrors({ resetState: true });
      this.openLoginDialog(false);
      this.openLoginWithPurchaseClaimDialog(
        false,
        this.state.authenticatedUser.claimedProductOptions
      );
      this._showLoginSnackbar(this.state.authenticatedUser);
    } catch (apiCallError) {
      this.setState(({ authenticatedUser }) => ({
        apiCallError,
        authenticatedUser: {
          ...authenticatedUser,
          authenticationError: apiCallError,
        },
      }));
    }
    this.setState(({ authenticatedUser }) => ({
      loginInProgress: false,
      authenticatedUser: {
        ...authenticatedUser,
        creatingOrLoggingInAccount: false,
      },
    }));
    this._automaticallyUpdateUserProfile = true;
  };

  _doEdit = async (
    payload: EditUserChanges,
    preferences: PreferencesValues
    // $FlowFixMe[missing-local-annot]
  ) => {
    const { authentication } = this.props;
    if (!authentication) return;
    const { profile } = this.state.authenticatedUser;
    if (!profile) return;

    this.setState({
      editInProgress: true,
      apiCallError: null,
    });
    this._automaticallyUpdateUserProfile = false;
    try {
      await editUser(authentication.getAuthorizationHeader, {
        editedUserId: profile.id,
        userId: profile.id,
        changes: {
          username: payload.username,
          description: payload.description,
          getGameStatsEmail: payload.getGameStatsEmail,
          getNewsletterEmail: payload.getNewsletterEmail,
          appLanguage: preferences.language,
          donateLink: payload.donateLink,
          discordUsername: payload.discordUsername,
          githubUsername: payload.githubUsername,
          communityLinks: payload.communityLinks,
          survey: payload.survey,
        },
      });
      await this._fetchUserProfileWithoutThrowingErrors();
    } catch (apiCallError) {
      this.setState({ apiCallError });

      throw apiCallError;
    } finally {
      this.setState({
        editInProgress: false,
      });
      this._automaticallyUpdateUserProfile = true;
    }
  };

  _doCreateAccount = async (
    form: RegisterForm,
    preferences: PreferencesValues
  ) => {
    const { authentication } = this.props;
    if (!authentication) return;

    this.setState(({ authenticatedUser }) => ({
      createAccountInProgress: true,
      apiCallError: null,
      authenticatedUser: {
        ...authenticatedUser,
        creatingOrLoggingInAccount: true,
        authenticationError: null,
      },
    }));
    this._automaticallyUpdateUserProfile = false;
    try {
      await authentication.createFirebaseAccount(form);

      try {
        await authentication.createUser(
          authentication.getAuthorizationHeader,
          form,
          preferences.language
        );
      } catch (error) {
        // Ignore this error - this is a best effort call
        // and the user profile will be created on demand later
        // by the API when fetched.
      }

      await this._fetchUserProfileWithoutThrowingErrors({
        // When creating an account, avoid showing the email verification dialog right away.
        dontNotifyAboutEmailVerification: true,
        resetState: true,
      });
      this.openCreateAccountDialog(false);
      this.openCreateAccountWithPurchaseClaimDialog(
        false,
        this.state.authenticatedUser.claimedProductOptions
      );
      sendSignupDone(form.email);
      const firebaseUser = this.state.authenticatedUser.firebaseUser;
      aliasUserForAnalyticsAfterSignUp(firebaseUser);
      const profile = this.state.authenticatedUser.profile;
      const username = profile ? profile.username : null;
      this.showUserSnackbar({
        message: username ? (
          <Trans>👋 Welcome to GDevelop {username}!</Trans>
        ) : (
          <Trans>👋 Welcome to GDevelop!</Trans>
        ),
      });
    } catch (apiCallError) {
      this.setState(({ authenticatedUser }) => ({
        apiCallError,
        authenticatedUser: {
          ...authenticatedUser,
          authenticationError: apiCallError,
        },
      }));
    }
    this.setState(({ authenticatedUser }) => ({
      createAccountInProgress: false,
      authenticatedUser: {
        ...authenticatedUser,
        creatingOrLoggingInAccount: false,
      },
    }));
    this._automaticallyUpdateUserProfile = true;
  };

  _doDeleteAccount = async () => {
    const { authentication } = this.props;
    if (!authentication) return;

    this.setState({
      deleteInProgress: true,
      apiCallError: null,
    });
    this._automaticallyUpdateUserProfile = false;
    try {
      await authentication.deleteAccount(authentication.getAuthorizationHeader);
      this._markAuthenticatedUserAsLoggedOut();
      cleanUserTracesOnDevice();
      this.openEditProfileDialog(false);
      this.showUserSnackbar({
        message: <Trans>Your account has been deleted!</Trans>,
      });
    } catch (apiCallError) {
      this.setState({ apiCallError });
    }
    this.setState({
      deleteInProgress: false,
    });
    this._automaticallyUpdateUserProfile = true;
  };

  _doForgotPassword = async (form: ForgotPasswordForm) => {
    const { authentication } = this.props;
    if (!authentication) return;

    try {
      await authentication.forgotPassword(form);
    } catch (apiCallError) {
      // Do not throw error if the email is not found, as we don't want to
      // give information to the user about which email is registered.
    }
  };

  _doSendEmailVerification = async () => {
    const { authentication } = this.props;
    if (!authentication) return;

    await authentication.sendFirebaseEmailVerification();
  };

  _doAcceptGameStatsEmail = async (value: boolean) => {
    const { authentication } = this.props;
    if (!authentication) return;

    this.setState({
      editInProgress: true,
      apiCallError: null,
    });
    this._automaticallyUpdateUserProfile = false;
    try {
      await authentication.acceptGameStatsEmail(
        authentication.getAuthorizationHeader,
        value
      );
      await this._fetchUserProfileWithoutThrowingErrors();
    } catch (apiCallError) {
      this.setState({ apiCallError });
    }
    this.setState({
      editInProgress: false,
    });
    this._automaticallyUpdateUserProfile = true;
  };

  _doChangeEmail = async (form: ChangeEmailForm) => {
    const { authentication } = this.props;
    if (!authentication) return;

    this.setState({
      changeEmailInProgress: true,
      apiCallError: null,
    });
    this._automaticallyUpdateUserProfile = false;
    try {
      await authentication.changeEmail(
        authentication.getAuthorizationHeader,
        form
      );
      await this._fetchUserProfileWithoutThrowingErrors();
      this.openChangeEmailDialog(false);
    } catch (apiCallError) {
      this.setState({ apiCallError });
    }
    this.setState({
      changeEmailInProgress: false,
    });
    this._automaticallyUpdateUserProfile = true;
  };

  openEmailVerificationDialog = ({
    open = true,
    sendEmailAutomatically = false,
    showSendEmailButton = false,
  }: {|
    open?: boolean,
    sendEmailAutomatically?: boolean,
    showSendEmailButton?: boolean,
  |}) => {
    this.setState({
      emailVerificationDialogOpen: open,
      emailVerificationDialogProps: {
        sendEmailAutomatically: open ? sendEmailAutomatically : false, // reset to false when closing dialog.
        showSendEmailButton: open ? showSendEmailButton : false, // reset to false when closing dialog.
      },
    });
    // We save the fact that the user has seen the dialog when they close it.
    // And we show them the additional info dialog if they haven't seen it yet.
    if (!open) {
      this._hasNotifiedUserAboutEmailVerification = true;
    }
  };

  openResetPassword = (open: boolean = true) => {
    this.setState({
      resetPasswordDialogOpen: open,
      apiCallError: null,
    });
  };

  openLoginDialog = (open: boolean = true) => {
    this.setState({
      loginDialogOpen: open,
      createAccountDialogOpen: false,
      apiCallError: null,
    });
  };

  openLoginWithPurchaseClaimDialog = (
    open: boolean = true,
    claimedProductOptions: ?ClaimedProductOptions = null
  ) => {
    this.setState(({ authenticatedUser }) => ({
      loginWithPurchaseClaimDialogOpen: open,
      createAccountWithPurchaseClaimDialogOpen: false,
      apiCallError: null,
      authenticatedUser: {
        ...authenticatedUser,
        claimedProductOptions,
      },
    }));
  };

  showUserSnackbar = ({ message }: {| message: ?React.Node |}) => {
    this.setState({
      // The message is wrapped here to prevent crashes when Google Translate
      // translates the website. See https://github.com/4ian/GDevelop/issues/3453.
      userSnackbarMessage: message ? <span>{message}</span> : null,
    });
  };

  openEditProfileDialog = (open: boolean = true) => {
    this.setState({
      editProfileDialogOpen: open,
      apiCallError: null,
    });
  };

  openCreateAccountDialog = (open: boolean = true) => {
    this.setState({
      loginDialogOpen: false,
      createAccountDialogOpen: open,
      apiCallError: null,
    });
  };

  openCreateAccountWithPurchaseClaimDialog = (
    open: boolean = true,
    claimedProductOptions: ?ClaimedProductOptions = null
  ) => {
    this.setState(({ authenticatedUser }) => ({
      loginWithPurchaseClaimDialogOpen: false,
      createAccountWithPurchaseClaimDialogOpen: open,
      apiCallError: null,
      authenticatedUser: {
        ...authenticatedUser,
        claimedProductOptions,
      },
    }));
  };

  openPurchaseClaimDialog = (
    claimedProductOptions: ?ClaimedProductOptions = null
  ) => {
    this.setState(({ authenticatedUser }) => ({
      authenticatedUser: {
        ...authenticatedUser,
        claimedProductOptions,
      },
    }));
  };

  openChangeEmailDialog = (open: boolean = true) => {
    this.setState({
      changeEmailDialogOpen: open,
      apiCallError: null,
    });
  };

  _onUpdateGithubStar = async (
    githubUsername: string,
    preferences: PreferencesValues
  ): any => {
    const { authentication } = this.props;

    await this._doEdit(
      {
        githubUsername,
      },
      preferences
    );

    this.setState({
      editInProgress: true,
    });
    try {
      const response = await authentication.updateGitHubStar(
        authentication.getAuthorizationHeader
      );
      this._fetchUserBadges();

      return response;
    } finally {
      this.setState({
        editInProgress: false,
      });
    }
  };

  _onUpdateTiktokFollow = async (
    communityLinks: CommunityLinks,
    preferences: PreferencesValues
  ): any => {
    const { authentication } = this.props;

    await this._doEdit(
      {
        communityLinks,
      },
      preferences
    );

    this.setState({
      editInProgress: true,
    });
    try {
      const response = await authentication.updateTiktokFollow(
        authentication.getAuthorizationHeader
      );
      this._fetchUserBadges();

      return response;
    } finally {
      this.setState({
        editInProgress: false,
      });
    }
  };

  _onUpdateTwitterFollow = async (
    communityLinks: CommunityLinks,
    preferences: PreferencesValues
  ): any => {
    const { authentication } = this.props;

    await this._doEdit(
      {
        communityLinks,
      },
      preferences
    );

    this.setState({
      editInProgress: true,
    });
    try {
      const response = await authentication.updateTwitterFollow(
        authentication.getAuthorizationHeader
      );
      this._fetchUserBadges();

      return response;
    } finally {
      this.setState({
        editInProgress: false,
      });
    }
  };

  _onUpdateYoutubeSubscription = async (
    communityLinks: CommunityLinks,
    preferences: PreferencesValues
  ): any => {
    const { authentication } = this.props;

    await this._doEdit(
      {
        communityLinks,
      },
      preferences
    );

    this.setState({
      editInProgress: true,
    });
    try {
      const response = await authentication.updateYoutubeSubscription(
        authentication.getAuthorizationHeader
      );
      this._fetchUserBadges();

      return response;
    } finally {
      this.setState({
        editInProgress: false,
      });
    }
  };

  render(): any {
    return (
      <AuthenticatedUserContext.Provider value={this.state.authenticatedUser}>
        {this.props.children}
        {this.state.loginDialogOpen && (
          <LoginDialog
            onClose={() => {
              this._cancelLoginOrSignUp();
              this.openLoginDialog(false);
            }}
            onGoToCreateAccount={() => this.openCreateAccountDialog(true)}
            onLogin={this._doLogin}
            onLoginWithProvider={this._doLoginWithProvider}
            loginInProgress={this.state.loginInProgress}
            error={this.state.apiCallError}
            onForgotPassword={this._doForgotPassword}
          />
        )}
        {this.state.loginWithPurchaseClaimDialogOpen &&
          this.state.authenticatedUser.claimedProductOptions && (
            <LoginWithPurchaseClaimDialog
              onClose={() => {
                this._cancelLoginOrSignUp();
                this.openLoginWithPurchaseClaimDialog(false);
              }}
              onGoToCreateAccount={() =>
                this.openCreateAccountWithPurchaseClaimDialog(
                  true,
                  this.state.authenticatedUser.claimedProductOptions
                )
              }
              onLogin={this._doLogin}
              onLoginWithProvider={this._doLoginWithProvider}
              loginInProgress={this.state.loginInProgress}
              error={this.state.apiCallError}
              onForgotPassword={this._doForgotPassword}
              claimedProductOptions={
                this.state.authenticatedUser.claimedProductOptions
              }
            />
          )}
        {this.state.authenticatedUser.profile &&
          this.state.editProfileDialogOpen && (
            <EditProfileDialog
              profile={this.state.authenticatedUser.profile}
              achievements={this.state.authenticatedUser.achievements}
              limits={this.state.authenticatedUser.limits}
              badges={this.state.authenticatedUser.badges}
              subscription={this.state.authenticatedUser.subscription}
              onClose={() => this.openEditProfileDialog(false)}
              onEdit={async changes => {
                try {
                  await this._doEdit(changes, this.props.preferencesValues);
                  this.openEditProfileDialog(false);
                } catch (error) {
                  // Ignore errors, we will let the user retry in their profile.
                }
              }}
              onUpdateGitHubStar={githubUsername =>
                this._onUpdateGithubStar(
                  githubUsername,
                  this.props.preferencesValues
                )
              }
              onUpdateTiktokFollow={communityLinks =>
                this._onUpdateTiktokFollow(
                  communityLinks,
                  this.props.preferencesValues
                )
              }
              onUpdateTwitterFollow={communityLinks =>
                this._onUpdateTwitterFollow(
                  communityLinks,
                  this.props.preferencesValues
                )
              }
              onUpdateYoutubeSubscription={communityLinks =>
                this._onUpdateYoutubeSubscription(
                  communityLinks,
                  this.props.preferencesValues
                )
              }
              onDelete={this._doDeleteAccount}
              actionInProgress={
                this.state.editInProgress || this.state.deleteInProgress
              }
              error={this.state.apiCallError}
            />
          )}
        {this.state.authenticatedUser.firebaseUser &&
          this.state.changeEmailDialogOpen && (
            <ChangeEmailDialog
              firebaseUser={this.state.authenticatedUser.firebaseUser}
              onClose={() => this.openChangeEmailDialog(false)}
              onChangeEmail={this._doChangeEmail}
              changeEmailInProgress={this.state.changeEmailInProgress}
              error={this.state.apiCallError}
            />
          )}
        {this.state.createAccountDialogOpen && (
          <CreateAccountDialog
            onClose={() => {
              this._cancelLoginOrSignUp();
              this.openCreateAccountDialog(false);
            }}
            onGoToLogin={() => this.openLoginDialog(true)}
            onCreateAccount={form =>
              this._doCreateAccount(form, this.props.preferencesValues)
            }
            onLoginWithProvider={this._doLoginWithProvider}
            createAccountInProgress={this.state.createAccountInProgress}
            error={this.state.apiCallError}
          />
        )}
        {this.state.createAccountWithPurchaseClaimDialogOpen &&
          this.state.authenticatedUser.claimedProductOptions && (
            <CreateAccountWithPurchaseClaimDialog
              onClose={() => {
                this._cancelLoginOrSignUp();
                this.openCreateAccountWithPurchaseClaimDialog(false);
              }}
              onGoToLogin={() =>
                this.openLoginWithPurchaseClaimDialog(
                  true,
                  this.state.authenticatedUser.claimedProductOptions
                )
              }
              onCreateAccount={form =>
                this._doCreateAccount(form, this.props.preferencesValues)
              }
              onLoginWithProvider={this._doLoginWithProvider}
              createAccountInProgress={this.state.createAccountInProgress}
              error={this.state.apiCallError}
              claimedProductOptions={
                this.state.authenticatedUser.claimedProductOptions
              }
            />
          )}
        {this.state.emailVerificationDialogOpen && (
          <EmailVerificationDialog
            authenticatedUser={this.state.authenticatedUser}
            onClose={() => {
              this.openEmailVerificationDialog({
                open: false,
              });
              this.state.authenticatedUser
                .onRefreshFirebaseProfile()
                .catch(() => {
                  // Ignore any error, we can't do much.
                });
            }}
            {...this.state.emailVerificationDialogProps}
            onSendEmail={this._doSendEmailVerification}
          />
        )}
        <Snackbar
          open={!!this.state.userSnackbarMessage}
          autoHideDuration={3000}
          onClose={() => this.showUserSnackbar({ message: null })}
          ContentProps={{
            'aria-describedby': 'snackbar-message',
          }}
          message={
            <span id="snackbar-message">{this.state.userSnackbarMessage}</span>
          }
        />
      </AuthenticatedUserContext.Provider>
    );
  }
}
