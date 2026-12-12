// @flow
import axios from 'axios';
import { makeTimestampedId } from '../../Utils/TimestampedId';
import { GDevelopBuildApi, GDevelopGamesPlatform } from './ApiConfigs';
import { getSignedUrl } from './Usage';
import { getIDEVersion } from '../../Version';
import {
  ensureIsArray,
  ensureObjectHasProperty,
  ensureIsObject,
} from '../DataValidator';

export type TargetName =
  | 'winExe'
  | 'winZip'
  | 'macZip'
  | 'linuxAppImage'
  | 'androidApk'
  | 'androidAppBundle'
  | 'iosAppStore'
  | 'iosDevelopment'
  | 's3';

export type BuildType =
  | 'cordova-build'
  | 'cordova-ios-build'
  | 'electron-build'
  | 'web-build';

export type BuildDetectedError = {|
  // A machine-readable code identifying the error. The human-readable message
  // is resolved on the frontend from this code (see BuildDetectedErrors.js).
  code: string,
  // An optional page url giving more information about the error.
  helpUrl?: string,
|};

export type Build = {
  id: string,
  gameId?: string, // not defined for old builds.
  userId: string,
  name?: string,
  description?: string,
  bucket?: string,
  logsKey?: string,
  apkKey?: string,
  aabKey?: string,
  windowsExeKey?: string,
  windowsZipKey?: string,
  macosZipKey?: string,
  linuxAppImageKey?: string,
  s3Key?: string,
  iosAppStoreIpaKey?: string,
  iosDevelopmentIpaKey?: string,
  status: 'pending' | 'complete' | 'error',
  type: BuildType,
  targets?: Array<TargetName>,
  createdAt?: number, // Not defined for old builds.
  updatedAt: number,
  // Common errors detected by analyzing the build log (e.g. a wrong app icon
  // size). Empty or undefined when nothing known was detected.
  detectedErrors?: Array<BuildDetectedError>,
};

export type BuildArtifactKeyName =
  | 'apkKey'
  | 'aabKey'
  | 'windowsExeKey'
  | 'windowsZipKey'
  | 'macosZipKey'
  | 'linuxAppImageKey'
  | 's3Key'
  | 'iosAppStoreIpaKey'
  | 'iosDevelopmentIpaKey'
  | 'logsKey';

export type BuildSigningOptions = {|
  keystore?: string,
  certificateSerial?: string,
  mobileProvisionUuid?: string,
  authKeyApiKey?: string,
  androidKeystoreId?: string,
  verificationTokenAsBase64?: string,
|};

export type AppleCertificateSigningCredential = {
  type: 'apple-certificate',
  name: string,
  certificateSerial: string,
  hasCertificateReady: boolean,
  kind: 'development' | 'distribution' | 'unknown',
  provisioningProfiles: Array<{
    uuid: string,
    name: string,
  }>,
};

export type AppleAuthKeySigningCredential = {
  type: 'apple-auth-key',
  name: string,
  apiKey: string,
  apiIssuer: string,
  hasAuthKeyReady: boolean,
};

export type AndroidKeystoreSigningCredential = {
  type: 'android-keystore',
  name: string,
  keystoreId: string,
  hasKeystoreReady: boolean,
};

export type SigningCredential =
  | AppleCertificateSigningCredential
  | AppleAuthKeySigningCredential
  | AndroidKeystoreSigningCredential;

// $FlowFixMe[cannot-resolve-name]
export const client: Axios = axios.create({
  baseURL: GDevelopBuildApi.baseUrl,
});

export const filterAppleCertificateSigningCredentials = (
  signingCredentials: Array<SigningCredential> | null
): Array<AppleCertificateSigningCredential> | null => {
  return signingCredentials
    ? // $FlowFixMe[incompatible-type] - we're sure this should refine the type.
      signingCredentials.filter(
        signingCredential => signingCredential.type === 'apple-certificate'
      )
    : null;
};

export const filterAppleAuthKeySigningCredentials = (
  signingCredentials: Array<SigningCredential> | null
): Array<AppleAuthKeySigningCredential> | null => {
  return signingCredentials
    ? // $FlowFixMe[incompatible-type] - we're sure this should refine the type.
      signingCredentials.filter(
        signingCredential => signingCredential.type === 'apple-auth-key'
      )
    : null;
};

export const filterAndroidKeystoreSigningCredentials = (
  signingCredentials: Array<SigningCredential> | null
): Array<AndroidKeystoreSigningCredential> | null => {
  return signingCredentials
    ? // $FlowFixMe[incompatible-type] - we're sure this should refine the type.
      signingCredentials.filter(
        signingCredential => signingCredential.type === 'android-keystore'
      )
    : null;
};

export const getBuildExtensionlessFilename = ({
  gameName,
  gameVersion,
}: {|
  gameName: string,
  gameVersion: string,
|}): string => {
  try {
    const specialCharactersRemovalRegex = /[./\\[\]<>&$@=;:+,?^{}%#~|'"*]/g;
    return `${gameName
      .slice(0, 50)
      .replace(specialCharactersRemovalRegex, '_')}-${gameVersion
      .slice(0, 15)
      .replace(specialCharactersRemovalRegex, '_')}`;
  } catch (error) {
    // If an error occurs, we don't want to prevent the build.
    console.warn(
      'An error happened when computing game extensionless filename:',
      error
    );
    return 'game';
  }
};

export const getBuildArtifactUrl = (
  build: ?Build,
  keyName: BuildArtifactKeyName
): ?string => {
  if (!build || !build[keyName]) {
    return null;
  }

  if (keyName === 's3Key') {
    return GDevelopGamesPlatform.getInstantBuildUrl(build.id);
  }

  // Keys can contain spaces or non-ASCII characters (coming from the game name),
  // so encode them to always have a valid URL.
  return `https://builds.gdevelop-app.com/${encodeURI(build[keyName])}`;
};

type UploadOptions = {|
  signedUrl: string,
  contentType: string,
  key: string,
|};

export const getBuildFileUploadOptions = (): Promise<UploadOptions> => {
  const prefix = 'game-archive-' + makeTimestampedId();
  const filename = 'game-archive.zip';
  const contentType = 'application/zip';
  const key = prefix + '/' + filename;

  return getSignedUrl({ uploadType: 'build', key, contentType }).then(
    ({ signedUrl }) => {
      return {
        signedUrl,
        contentType,
        key,
      };
    }
  );
};

export const buildElectron = (
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  key: string,
  targets: Array<TargetName>,
  gameId: string,
  options: {|
    gameName: string,
    gameVersion: string,
  |},
  payWithCredits: boolean
): Promise<Build> => {
  return getAuthorizationHeader()
    .then(authorizationHeader =>
      client.post(`/build`, null, {
        params: {
          userId,
          key,
          type: 'electron-build',
          gdevelopVersion: getIDEVersion(),
          targets: targets.join(','),
          gameId,
          filename: getBuildExtensionlessFilename(options),
          payWithCredits,
        },
        headers: {
          Authorization: authorizationHeader,
        },
      })
    )
    .then(response =>
      ensureObjectHasProperty({
        data: response.data,
        propertyName: 'id',
        endpointName: '/build of Build API',
      })
    );
};

export const buildWeb = (
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  key: string,
  gameId: string,
  options: {|
    gameName: string,
    gameVersion: string,
  |},
  payWithCredits: boolean
): Promise<Build> => {
  return getAuthorizationHeader()
    .then(authorizationHeader =>
      client.post(`/build`, null, {
        params: {
          userId,
          key,
          type: 'web-build',
          gdevelopVersion: getIDEVersion(),
          targets: 's3',
          gameId,
          payWithCredits,
        },
        headers: {
          Authorization: authorizationHeader,
        },
      })
    )
    .then(response =>
      ensureObjectHasProperty({
        data: response.data,
        propertyName: 'id',
        endpointName: '/build of Build API',
      })
    );
};

export const buildCordovaAndroid = (
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  key: string,
  targets: Array<TargetName>,
  signing: BuildSigningOptions,
  gameId: string,
  options: {|
    gameName: string,
    gameVersion: string,
  |},
  payWithCredits: boolean
): Promise<Build> => {
  return getAuthorizationHeader()
    .then(authorizationHeader =>
      client.post(
        `/build`,
        JSON.stringify({
          signing,
        }),
        {
          params: {
            userId,
            key,
            type: 'cordova-build',
            gdevelopVersion: getIDEVersion(),
            targets: targets.join(','),
            gameId,
            filename: getBuildExtensionlessFilename(options),
            payWithCredits,
          },
          headers: {
            Authorization: authorizationHeader,
          },
        }
      )
    )
    .then(response =>
      ensureObjectHasProperty({
        data: response.data,
        propertyName: 'id',
        endpointName: '/build of Build API',
      })
    );
};

export const buildCordovaIos = (
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  key: string,
  targets: Array<TargetName>,
  signing: BuildSigningOptions,
  gameId: string,
  options: {|
    gameName: string,
    gameVersion: string,
  |},
  payWithCredits: boolean
): Promise<Build> => {
  return getAuthorizationHeader()
    .then(authorizationHeader =>
      client.post(
        `/build`,
        {
          signing,
        },
        {
          params: {
            userId,
            key,
            type: 'cordova-ios-build',
            gdevelopVersion: getIDEVersion(),
            targets: targets.join(','),
            gameId,
            filename: getBuildExtensionlessFilename(options),
            payWithCredits,
          },
          headers: {
            Authorization: authorizationHeader,
          },
        }
      )
    )
    .then(response =>
      ensureObjectHasProperty({
        data: response.data,
        propertyName: 'id',
        endpointName: '/build of Build API',
      })
    );
};

export const getBuild = (
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  buildId: string
): Promise<Build> => {
  return getAuthorizationHeader()
    .then(authorizationHeader =>
      client.get(`/build/${buildId}`, {
        params: {
          userId,
        },
        headers: {
          Authorization: authorizationHeader,
        },
      })
    )
    .then(response =>
      ensureObjectHasProperty({
        data: response.data,
        propertyName: 'id',
        endpointName: '/build/{id} of Build API',
      })
    );
};

export const getBuilds = (
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  gameId?: string
): Promise<Array<Build>> => {
  return getAuthorizationHeader()
    .then(authorizationHeader =>
      client.get(`/build`, {
        params: {
          userId,
          gameId,
        },
        headers: {
          Authorization: authorizationHeader,
        },
      })
    )
    .then(response =>
      ensureIsArray({
        data: response.data,
        endpointName: '/build of Build API',
      })
    );
};

export const updateBuild = (
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  buildId: string,
  { name, description }: {| name?: string, description?: string |}
): Promise<Build> => {
  return getAuthorizationHeader()
    .then(authorizationHeader =>
      client.patch(
        `/build/${buildId}`,
        { name, description },
        {
          params: {
            userId,
          },
          headers: {
            Authorization: authorizationHeader,
          },
        }
      )
    )
    .then(response =>
      ensureObjectHasProperty({
        data: response.data,
        propertyName: 'id',
        endpointName: '/build/{id} of Build API',
      })
    );
};

export const deleteBuild = async (
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  buildId: string
): Promise<void> => {
  const authorizationHeader = await getAuthorizationHeader();

  await client.delete(`/build/${buildId}`, {
    params: {
      userId,
    },
    headers: {
      Authorization: authorizationHeader,
    },
  });
};

export const getUserSigningCredentials = async (
  getAuthorizationHeader: () => Promise<string>,
  userId: string
): Promise<Array<SigningCredential>> => {
  const authorizationHeader = await getAuthorizationHeader();

  const response = await client.get(`/signing-credential`, {
    params: {
      userId,
    },
    headers: {
      Authorization: authorizationHeader,
    },
  });

  return ensureIsArray({
    data: response.data,
    endpointName: '/signing-credential of Build API',
  });
};

export const signingCredentialApi = {
  createCertificateSigningRequest: async (
    getAuthorizationHeader: () => Promise<string>,
    userId: string,
    options: {|
      commonName: string,
      countryName: string,
    |}
  ): Promise<{ certificateRequestUuid: string, csrPem: string }> => {
    const authorizationHeader = await getAuthorizationHeader();

    const response = await client.post(
      `/signing-credential/action/create-csr`,
      {
        ...options,
      },
      {
        params: {
          userId,
        },
        headers: {
          Authorization: authorizationHeader,
        },
      }
    );

    return ensureIsObject({
      data: response.data,
      endpointName: '/signing-credential/action/create-csr of Build API',
    });
  },
  uploadCertificate: async (
    getAuthorizationHeader: () => Promise<string>,
    userId: string,
    options: {|
      certificateAsBase64: string,
    |}
  ): Promise<{ certificateSerial: string, certificateKind: string }> => {
    const authorizationHeader = await getAuthorizationHeader();

    const response = await client.post(
      `${
        GDevelopBuildApi.baseUrl
      }/signing-credential/action/upload-certificate`,
      {
        ...options,
      },
      {
        params: {
          userId,
        },
        headers: {
          Authorization: authorizationHeader,
        },
      }
    );

    return ensureIsObject({
      data: response.data,
      endpointName: '/signing-credential/action/create-csr of Build API',
    });
  },
  createCertificateP12: async (
    getAuthorizationHeader: () => Promise<string>,
    userId: string,
    options: {|
      certificateKind: string,
      certificateSerial: string,
      certificateRequestUuid: string,
    |}
  ): Promise<{ certificateSerial: string }> => {
    const authorizationHeader = await getAuthorizationHeader();

    const response = await client.post(
      `${
        GDevelopBuildApi.baseUrl
      }/signing-credential/action/create-certificate-p12`,
      {
        ...options,
      },
      {
        params: {
          userId,
        },
        headers: {
          Authorization: authorizationHeader,
        },
      }
    );

    return response.data;
  },
  uploadMobileProvision: async (
    getAuthorizationHeader: () => Promise<string>,
    userId: string,
    options: {|
      mobileProvisionAsBase64: string,
    |}
  ): Promise<{ uuid: string, name: string, certificatesCount: number }> => {
    const authorizationHeader = await getAuthorizationHeader();

    const response = await client.post(
      `${
        GDevelopBuildApi.baseUrl
      }/signing-credential/action/upload-mobile-provision`,
      {
        ...options,
      },
      {
        params: {
          userId,
        },
        headers: {
          Authorization: authorizationHeader,
        },
      }
    );

    return ensureIsObject({
      data: response.data,
      endpointName: '/signing-credential/action/create-csr of Build API',
    });
  },
  uploadAuthKey: async (
    getAuthorizationHeader: () => Promise<string>,
    userId: string,
    options: {|
      name: string,
      appleApiKey: string,
      appleApiIssuer: string,
      appleAuthKeyP8AsBase64: string,
    |}
  ): Promise<{}> => {
    const authorizationHeader = await getAuthorizationHeader();

    const response = await client.post(
      `/signing-credential/action/upload-auth-key`,
      {
        ...options,
      },
      {
        params: {
          userId,
        },
        headers: {
          Authorization: authorizationHeader,
        },
      }
    );

    return ensureIsObject({
      data: response.data,
      endpointName: '/signing-credential/action/create-csr of Build API',
    });
  },
  deleteSigningCredential: async (
    getAuthorizationHeader: () => Promise<string>,
    userId: string,
    options: {|
      type: string,
      appleApiKey?: string,
      certificateSerial?: string,
      mobileProvisionUuid?: string,
      keystoreId?: string,
    |}
  ): Promise<void> => {
    const authorizationHeader = await getAuthorizationHeader();

    await client.delete(`/signing-credential`, {
      params: {
        userId,
        ...options,
      },
      headers: {
        Authorization: authorizationHeader,
      },
    });
  },
  uploadAndroidKeystore: async (
    getAuthorizationHeader: () => Promise<string>,
    userId: string,
    options: {|
      name: string,
      keystoreAsBase64: string,
      keystoreAlias: string,
      keystoreStorePassword: string,
      keystoreKeyPassword: string,
    |}
  ): Promise<{| keystoreId: string, name: string |}> => {
    const authorizationHeader = await getAuthorizationHeader();

    const response = await client.post(
      `/signing-credential/action/upload-android-keystore`,
      { ...options },
      {
        params: { userId },
        headers: { Authorization: authorizationHeader },
      }
    );

    return ensureIsObject({
      data: response.data,
      endpointName:
        '/signing-credential/action/upload-android-keystore of Build API',
    });
  },
  createAndroidKeystore: async (
    getAuthorizationHeader: () => Promise<string>,
    userId: string,
    options: {|
      name: string,
      keystoreAlias: string,
      commonName?: string,
      organizationName?: string,
      countryName?: string,
    |}
  ): Promise<{|
    keystoreId: string,
    name: string,
    keystoreAsBase64: string,
    keystorePassword: string,
  |}> => {
    const authorizationHeader = await getAuthorizationHeader();

    const response = await client.post(
      `/signing-credential/action/create-android-keystore`,
      { ...options },
      {
        params: { userId },
        headers: { Authorization: authorizationHeader },
      }
    );

    return ensureIsObject({
      data: response.data,
      endpointName:
        '/signing-credential/action/create-android-keystore of Build API',
    });
  },
};
