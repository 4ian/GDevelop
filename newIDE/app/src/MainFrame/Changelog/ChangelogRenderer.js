// @flow
import { Trans } from '@lingui/macro';

import * as React from 'react';
import {
  type Release,
  findRelease,
} from '../../Utils/GDevelopServices/Release';
import EmptyMessage from '../../UI/EmptyMessage';
import PlaceholderLoader from '../../UI/PlaceholderLoader';
import { MarkdownText } from '../../UI/MarkdownText';
import { Column, Line } from '../../UI/Grid';
import Text from '../../UI/Text';
import Window from '../../Utils/Window';
import { hasBreakingChange } from '../../Utils/GDevelopServices/Release';
import AlertMessage from '../../UI/AlertMessage';
import FlatButton from '../../UI/FlatButton';
import RaisedButton from '../../UI/RaisedButton';
import { Accordion, AccordionBody, AccordionHeader } from '../../UI/Accordion';

type Props = {|
  releases: ?Array<Release>,
  error: ?Error,
  currentReleaseName: string,
|};

/**
 * Display information about latest releases.
 */
const ChangelogRenderer = ({
  releases,
  error,
  currentReleaseName,
}: Props): React.Node => {
  const openReleaseNote = () =>
    Window.openExternalURL('https://github.com/4ian/GDevelop/releases');

  if (error) {
    return (
      <Column>
        <Line>
          <AlertMessage kind="warning">
            <Trans>
              Please double check online the changes to make sure that you are
              aware of anything new in this version that would require you to
              adapt your project.
            </Trans>
          </AlertMessage>
        </Line>
        <Line>
          <EmptyMessage>
            <Trans>
              Unable to load the information about the latest GDevelop releases.
              Verify your internet connection or retry later.
            </Trans>
          </EmptyMessage>
        </Line>
        <Line justifyContent="center">
          <RaisedButton
            label={<Trans>See the releases notes online</Trans>}
            onClick={openReleaseNote}
          />
        </Line>
      </Column>
    );
  }

  if (!releases) {
    return <PlaceholderLoader />;
  }

  const currentRelease = findRelease(releases, currentReleaseName);
  const currentVersionHasBreakingChange =
    !!currentRelease && hasBreakingChange(currentRelease);

  // Releases are sorted from the newest to the oldest, so the changes of the
  // version the user is running are the only ones that are always relevant.
  // Newer ones are not released yet (they are "in testing") and older ones
  // were already seen, so both are collapsed to avoid burying the changes of
  // the version that was just installed.
  const currentReleaseIndex = releases.findIndex(
    release => release.name === currentReleaseName
  );
  // If the installed version is not part of the list (it can be older than
  // the latest releases returned by the service), the most recent changes
  // are the most useful ones to show.
  const expandedReleaseIndex =
    currentReleaseIndex === -1 ? 0 : currentReleaseIndex;

  return (
    <Column noMargin>
      {currentVersionHasBreakingChange && (
        <AlertMessage kind="warning">
          This version of GDevelop has a breaking change. Please make sure to
          read the changes below to understand if any change or adaptation must
          be made to your project.
        </AlertMessage>
      )}
      {releases.map((release, index) => {
        if (!release.name) {
          return null;
        }

        const isNewerThanCurrentRelease =
          currentReleaseIndex !== -1 && index < currentReleaseIndex;

        return (
          <Accordion
            key={release.name}
            id={`release-${release.name}`}
            defaultExpanded={index === expandedReleaseIndex}
            costlyBody
            noMargin
          >
            <AccordionHeader>
              <Text noMargin displayInlineAsSpan>
                <Trans>Version {release.name}</Trans>
                {isNewerThanCurrentRelease ? (
                  <Trans> (in testing)</Trans>
                ) : null}
              </Text>
            </AccordionHeader>
            <AccordionBody disableGutters>
              <MarkdownText
                source={
                  release.description ||
                  'Changes and new features description will be available soon.'
                }
                isStandaloneText
              />
            </AccordionBody>
          </Accordion>
        );
      })}
      <Line justifyContent="center">
        <FlatButton
          label={<Trans>See all the release notes</Trans>}
          onClick={openReleaseNote}
        />
      </Line>
    </Column>
  );
};

export default ChangelogRenderer;
