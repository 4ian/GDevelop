// @flow
import Authentication from './Authentication';

jest.mock('firebase/app', () => ({ initializeApp: () => ({}) }));
const fakeFirebaseUser = {
  uid: 'firebase-user',
  reload: async () => {},
  getIdToken: async () => 'fake-firebase-token',
};
const mockFirebaseAuth: {| currentUser: ?typeof fakeFirebaseUser |} = {
  currentUser: null,
};
jest.mock('firebase/auth', () => ({
  getAuth: () => mockFirebaseAuth,
  onAuthStateChanged: () => {},
  signOut: async () => {},
}));

describe('Authentication', () => {
  beforeEach(() => {
    mockFirebaseAuth.currentUser = null;
  });

  it('is not authenticated without a Firebase user nor a token', async () => {
    const authentication = new Authentication();

    expect(authentication.isAuthenticated()).toBe(false);
    expect(authentication.isUsingPersonalAccessToken()).toBe(false);
    await expect(authentication.getAuthorizationHeader()).rejects.toThrow();
  });

  it('authenticates the user of the personal access token it is given', async () => {
    const authentication = new Authentication({
      personalAccessToken: 'gdpat_user_1_tokenId_secret',
    });

    expect(authentication.isAuthenticated()).toBe(true);
    expect(authentication.isUsingPersonalAccessToken()).toBe(true);
    expect(await authentication.getAuthorizationHeader()).toBe(
      'Bearer gdpat_user_1_tokenId_secret'
    );
    const firebaseUser = await authentication.getFirebaseUser();
    expect(firebaseUser && firebaseUser.uid).toBe('user_1');
  });

  it('uses the Firebase user when it is not given a token', async () => {
    mockFirebaseAuth.currentUser = fakeFirebaseUser;
    const authentication = new Authentication();

    expect(authentication.getFirebaseUserSync()).toBe(fakeFirebaseUser);
    expect(await authentication.getAuthorizationHeader()).toBe(
      'Bearer fake-firebase-token'
    );
  });

  it('logs nobody in with a malformed or refused token, even with a Firebase user', async () => {
    mockFirebaseAuth.currentUser = fakeFirebaseUser;
    const authenticationWithMalformedToken = new Authentication({
      personalAccessToken: 'not-a-token',
    });
    const authentication = new Authentication({
      personalAccessToken: 'gdpat_user_1_tokenId_secret',
    });
    authentication.refusePersonalAccessToken();

    expect(authenticationWithMalformedToken.isAuthenticated()).toBe(false);
    expect(authentication.isAuthenticated()).toBe(false);
    expect(authentication.isUsingPersonalAccessToken()).toBe(false);
    expect(await authentication.getFirebaseUser()).toBe(null);
    await expect(authentication.getAuthorizationHeader()).rejects.toThrow();
  });

  it('does not use the token anymore once logged out', async () => {
    const authentication = new Authentication({
      personalAccessToken: 'gdpat_user_1_tokenId_secret',
    });

    await authentication.logout();

    expect(authentication.isAuthenticated()).toBe(false);
    await expect(authentication.getAuthorizationHeader()).rejects.toThrow();
  });
});
