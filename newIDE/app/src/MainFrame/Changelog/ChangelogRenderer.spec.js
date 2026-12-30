/**
 * @flow
 * @jest-environment jsdom
 */
import * as React from 'react';
import renderer from 'react-test-renderer';
import { I18nProvider } from '@lingui/react';
import { ThemeProvider, createMuiTheme } from '@material-ui/core/styles';
import ChangelogRenderer from './ChangelogRenderer';

import type { Release } from '../../Utils/GDevelopServices/Release';

const renderChangelog = (
  releases: Array<Release>,
  currentReleaseName: string
) =>
  renderer.create(
    <ThemeProvider theme={createMuiTheme()}>
      <I18nProvider language="en" catalogs={{ en: { messages: {} } }}>
        <ChangelogRenderer
          releases={releases}
          error={null}
          currentReleaseName={currentReleaseName}
        />
      </I18nProvider>
    </ThemeProvider>
  );

const getRenderedText = (component: any) =>
  JSON.stringify(component.toJSON() || {});

const makeReleases = (): Array<Release> => [
  { name: '5.0.136', description: 'newest changes', publishedAt: '2024-01-01' },
  { name: '5.0.135', description: 'newer changes', publishedAt: '2024-01-01' },
  {
    name: '5.0.134',
    description: 'installed version changes',
    publishedAt: '2024-01-01',
  },
  { name: '5.0.133', description: 'older changes', publishedAt: '2024-01-01' },
];

describe('ChangelogRenderer', () => {
  it('only shows the changes of the installed version', () => {
    const component = renderChangelog(makeReleases(), '5.0.134');
    const text = getRenderedText(component);

    expect(text).toContain('installed version changes');
    // versions newer than the installed one are not expanded
    expect(text).not.toContain('newest changes');
    expect(text).not.toContain('newer changes');
    // versions older than the installed one were already seen
    expect(text).not.toContain('older changes');
  });

  it('lists the versions but keeps their changes collapsed', () => {
    const component = renderChangelog(makeReleases(), '5.0.134');
    const text = getRenderedText(component);

    expect(text).toContain('Version 5.0.136');
    expect(text).toContain('Version 5.0.135');
    expect(text).toContain('Version 5.0.134');
    expect(text).toContain('Version 5.0.133');
  });

  it('marks the versions that are not released yet as in testing', () => {
    const component = renderChangelog(makeReleases(), '5.0.134');
    const text = getRenderedText(component);

    // 5.0.136 and 5.0.135 are newer than the installed version.
    expect((text.match(/in testing/g) || []).length).toBe(2);
  });

  it('does not mark the installed or older versions as in testing', () => {
    const component = renderChangelog(
      [
        {
          name: '5.0.134',
          description: 'installed version changes',
          publishedAt: '2024-01-01',
        },
      ],
      '5.0.134'
    );

    expect(getRenderedText(component)).not.toContain('in testing');
  });

  it('shows the breaking change warning of the installed version', () => {
    const component = renderChangelog(
      [
        {
          name: '5.0.134',
          description: 'This is a breaking change.',
          publishedAt: '2024-01-01',
        },
        {
          name: '5.0.133',
          description: 'older changes',
          publishedAt: '2024-01-01',
        },
      ],
      '5.0.134'
    );

    expect(getRenderedText(component)).toContain(
      'This version of GDevelop has a breaking change'
    );
  });

  it('expands the latest release when the installed version is unknown', () => {
    const component = renderChangelog(makeReleases(), '1.0.0');
    const text = getRenderedText(component);

    // no version can be identified as the installed one: nothing is marked
    // as in testing, and the latest changes are still shown.
    expect(text).not.toContain('in testing');
    expect(text).toContain('newest changes');
  });
});
