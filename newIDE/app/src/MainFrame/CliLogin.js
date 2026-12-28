// @flow
import optionalRequire from '../Utils/OptionalRequire';
import Window, { type AppArguments } from '../Utils/Window';
import { type LoginForm } from '../Utils/GDevelopServices/Authentication';

const remote = optionalRequire('@electron/remote');

// The account a command of the CLI logs in with when nobody is logged in:
// made for the machines where nobody can log in by hand (CI).
export const CLI_LOGIN_EMAIL_ENVIRONMENT_VARIABLE = 'GDEVELOP_CLI_EMAIL';
export const CLI_LOGIN_PASSWORD_ENVIRONMENT_VARIABLE = 'GDEVELOP_CLI_PASSWORD';

export const getCliLoginForm = (environment: {
  [string]: ?string,
}): LoginForm | null => {
  const email = (
    environment[CLI_LOGIN_EMAIL_ENVIRONMENT_VARIABLE] || ''
  ).trim();
  const password = environment[CLI_LOGIN_PASSWORD_ENVIRONMENT_VARIABLE] || '';
  if (!email || !password) return null;
  return { email, password };
};

/**
 * The account to log in with, given in the environment of the editor: only
 * when it runs a command of the CLI or serves the stdio MCP server.
 */
export const readCliLoginForm = (): LoginForm | null => {
  if (!remote) return null;
  const appArguments = Window.getArguments();
  if (!appArguments['run-command'] && !appArguments['mcp']) return null;
  try {
    return getCliLoginForm(remote.process.env);
  } catch (error) {
    console.error('[CLI] Unable to read the environment variables:', error);
    return null;
  }
};

export const PERSONAL_ACCESS_TOKEN_ENVIRONMENT_VARIABLE =
  'GDEVELOP_ACCESS_TOKEN';
export const PERSONAL_ACCESS_TOKEN_ARGUMENT = 'access-token';

export const getStartupPersonalAccessToken = ({
  appArguments,
  environment,
}: {|
  appArguments: AppArguments,
  environment: { [string]: ?string },
|}): string | null => {
  const argumentValue = appArguments[PERSONAL_ACCESS_TOKEN_ARGUMENT];
  if (typeof argumentValue === 'string' && argumentValue.trim())
    return argumentValue.trim();

  // A variable set in a terminal must not change the account of an editor
  // opened by hand from it: it is only read by a command or the MCP server.
  if (!appArguments['run-command'] && !appArguments['mcp']) return null;
  return (
    (environment[PERSONAL_ACCESS_TOKEN_ENVIRONMENT_VARIABLE] || '').trim() ||
    null
  );
};

/**
 * The personal access token the editor was started with, to use the account
 * of its user without anyone logging in. Never read on the web app: its
 * arguments are in the URL, which is kept in the history and in logs.
 */
export const readStartupPersonalAccessToken = (): string | null => {
  if (!remote) return null;
  try {
    return getStartupPersonalAccessToken({
      appArguments: Window.getArguments(),
      environment: remote.process.env,
    });
  } catch (error) {
    console.error('[CLI] Unable to read the personal access token:', error);
    return null;
  }
};
