// @flow
import { getCliLoginForm, getStartupPersonalAccessToken } from './CliLogin';

describe('CliLogin', () => {
  it('gives the account set in the environment', () => {
    expect(
      getCliLoginForm({
        GDEVELOP_CLI_EMAIL: ' test@example.com ',
        GDEVELOP_CLI_PASSWORD: ' pass word ',
      })
    ).toEqual({ email: 'test@example.com', password: ' pass word ' });
  });

  it('gives nothing without both the email and the password', () => {
    expect(getCliLoginForm({})).toBe(null);
    expect(getCliLoginForm({ GDEVELOP_CLI_EMAIL: 'test@example.com' })).toBe(
      null
    );
    expect(
      getCliLoginForm({ GDEVELOP_CLI_EMAIL: '', GDEVELOP_CLI_PASSWORD: 'p' })
    ).toBe(null);
  });

  describe('getStartupPersonalAccessToken', () => {
    const environment: { [string]: ?string } = {
      GDEVELOP_ACCESS_TOKEN: ' gdpat_user_id_secret ',
    };

    it('gives the token of the environment to a command or the MCP server', () => {
      expect(
        getStartupPersonalAccessToken({
          appArguments: { 'run-command': 'SERVE_MCP' },
          environment,
        })
      ).toBe('gdpat_user_id_secret');
      expect(
        getStartupPersonalAccessToken({
          appArguments: { mcp: true },
          environment,
        })
      ).toBe('gdpat_user_id_secret');
    });

    it('ignores the token of the environment in an editor opened by hand', () => {
      expect(
        getStartupPersonalAccessToken({ appArguments: {}, environment })
      ).toBe(null);
    });

    it('prefers the token given as an argument, in any editor', () => {
      expect(
        getStartupPersonalAccessToken({
          appArguments: { 'access-token': 'gdpat_other_id_secret' },
          environment,
        })
      ).toBe('gdpat_other_id_secret');
    });

    it('gives nothing without a token', () => {
      expect(
        getStartupPersonalAccessToken({
          appArguments: { mcp: true, 'access-token': true },
          environment: {},
        })
      ).toBe(null);
    });
  });
});
