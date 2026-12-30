// @flow
import * as React from 'react';
import { t, Trans } from '@lingui/macro';
import { I18n } from '@lingui/react';
import { type I18n as I18nType } from '@lingui/core';

import Dialog, { DialogPrimaryButton } from '../../UI/Dialog';
import FlatButton from '../../UI/FlatButton';
import { ColumnStackLayout, ResponsiveLineStackLayout } from '../../UI/Layout';
import SelectField from '../../UI/SelectField';
import SelectOption from '../../UI/SelectOption';
import SemiControlledTextField from '../../UI/SemiControlledTextField';
import Text from '../../UI/Text';
import {
  type Leaderboard,
  type LeaderboardResetSchedule,
} from '../../Utils/GDevelopServices/Play';

const weekDayNames = [
  t`Monday`,
  t`Tuesday`,
  t`Wednesday`,
  t`Thursday`,
  t`Friday`,
  t`Saturday`,
  t`Sunday`,
];
const maxDaysCount = 90;
// Not after the 28th: every month has it.
const daysOfMonth = Array.from({ length: 28 }, (_, index) => index + 1);
const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const getResetScheduleText = (
  i18n: I18nType,
  {
    every,
    daysCount,
    dayOfWeek,
    dayOfMonth,
    time,
    timeZone,
  }: LeaderboardResetSchedule
): string => {
  if (every === 'week') {
    const weekDayName = i18n._(weekDayNames[(dayOfWeek || 1) - 1]);
    return i18n._(t`Every ${weekDayName} at ${time} (${timeZone})`);
  }
  if (every === 'month')
    return i18n._(
      t`Every month on day ${dayOfMonth || 1} at ${time} (${timeZone})`
    );
  return !daysCount || daysCount === 1
    ? i18n._(t`Every day at ${time} (${timeZone})`)
    : i18n._(t`Every ${daysCount} days at ${time} (${timeZone})`);
};

const getTimeZones = (selectedTimeZone: string): Array<string> => [
  ...new Set([
    selectedTimeZone,
    'UTC',
    // Not available in old browsers.
    ...(Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : []),
  ]),
];

type Props = {|
  leaderboard: Leaderboard,
  onSave: (resetSchedule: LeaderboardResetSchedule | null) => Promise<void>,
  onClose: () => void,
|};

const LeaderboardResetScheduleDialog = ({
  leaderboard,
  onSave,
  onClose,
}: Props): React.Node => {
  const { resetSchedule } = leaderboard;
  const [isLoading, setIsLoading] = React.useState<boolean>(false);
  const [shouldDisplayErrors, setShouldDisplayErrors] = React.useState<boolean>(
    false
  );
  const [every, setEvery] = React.useState<'none' | 'days' | 'week' | 'month'>(
    resetSchedule ? resetSchedule.every : 'none'
  );
  const [daysCount, setDaysCount] = React.useState<string>(
    String((resetSchedule && resetSchedule.daysCount) || 1)
  );
  const [dayOfWeek, setDayOfWeek] = React.useState<number>(
    (resetSchedule && resetSchedule.dayOfWeek) || 1
  );
  const [dayOfMonth, setDayOfMonth] = React.useState<number>(
    (resetSchedule && resetSchedule.dayOfMonth) || 1
  );
  const [time, setTime] = React.useState<string>(
    resetSchedule ? resetSchedule.time : '00:00'
  );
  const [timeZone, setTimeZone] = React.useState<string>(
    resetSchedule
      ? resetSchedule.timeZone
      : Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  );
  const timeZones = React.useMemo(() => getTimeZones(timeZone), [timeZone]);

  const isDaysCountValid =
    every !== 'days' ||
    (/^\d+$/.test(daysCount) &&
      Number(daysCount) >= 1 &&
      Number(daysCount) <= maxDaysCount);
  const isTimeValid = timeRegex.test(time);

  const save = async () => {
    if (every !== 'none' && (!isDaysCountValid || !isTimeValid)) {
      setShouldDisplayErrors(true);
      return;
    }
    setIsLoading(true);
    await onSave(
      every === 'none'
        ? null
        : {
            every,
            ...(every === 'days'
              ? { daysCount: Number(daysCount) }
              : every === 'week'
              ? { dayOfWeek }
              : { dayOfMonth }),
            time,
            timeZone,
          }
    );
  };

  return (
    <I18n>
      {({ i18n }) => (
        <Dialog
          title={<Trans>Automatic reset</Trans>}
          open
          maxWidth="sm"
          actions={[
            <FlatButton
              label={<Trans>Cancel</Trans>}
              disabled={isLoading}
              onClick={onClose}
              key="cancel"
            />,
            <DialogPrimaryButton
              primary
              label={<Trans>Save</Trans>}
              disabled={isLoading}
              onClick={save}
              key="save"
            />,
          ]}
          cannotBeDismissed={isLoading}
          onRequestClose={onClose}
          onApply={save}
        >
          <ColumnStackLayout noMargin>
            <Text noMargin>
              <Trans>
                At each reset, the leaderboard starts empty again. The entries
                of the period that ended are kept and can still be seen in this
                dashboard.
              </Trans>
            </Text>
            <SelectField
              fullWidth
              value={every}
              floatingLabelText={<Trans>Reset the leaderboard</Trans>}
              onChange={(e, i, newValue) => {
                // $FlowFixMe[incompatible-type] - new value is one of the options.
                setEvery(newValue);
              }}
            >
              <SelectOption value="none" label={t`Never`} />
              <SelectOption value="days" label={t`Every few days`} />
              <SelectOption value="week" label={t`Every week`} />
              <SelectOption value="month" label={t`Every month`} />
            </SelectField>
            {every === 'days' && (
              <SemiControlledTextField
                fullWidth
                type="number"
                min={1}
                max={maxDaysCount}
                floatingLabelText={<Trans>Number of days between resets</Trans>}
                value={daysCount}
                errorText={
                  isDaysCountValid || !shouldDisplayErrors ? null : (
                    <Trans>
                      Enter a whole number from 1 to {maxDaysCount}.
                    </Trans>
                  )
                }
                onChange={setDaysCount}
              />
            )}
            {every === 'week' && (
              <SelectField
                fullWidth
                value={dayOfWeek}
                floatingLabelText={<Trans>Day of the week</Trans>}
                onChange={(e, i, newValue) => setDayOfWeek(Number(newValue))}
              >
                {weekDayNames.map((weekDayName, index) => (
                  <SelectOption
                    key={index}
                    value={index + 1}
                    label={weekDayName}
                  />
                ))}
              </SelectField>
            )}
            {every === 'month' && (
              <SelectField
                fullWidth
                value={dayOfMonth}
                floatingLabelText={<Trans>Day of the month</Trans>}
                onChange={(e, i, newValue) => setDayOfMonth(Number(newValue))}
              >
                {daysOfMonth.map(day => (
                  <SelectOption
                    key={day}
                    value={day}
                    label={String(day)}
                    shouldNotTranslate
                  />
                ))}
              </SelectField>
            )}
            {every !== 'none' && (
              <ResponsiveLineStackLayout noMargin>
                <SemiControlledTextField
                  fullWidth
                  floatingLabelText={<Trans>Time (24 hours)</Trans>}
                  value={time}
                  errorText={
                    isTimeValid || !shouldDisplayErrors ? null : (
                      <Trans>Enter a time written HH:mm, like 09:00.</Trans>
                    )
                  }
                  onChange={setTime}
                />
                <SelectField
                  fullWidth
                  value={timeZone}
                  floatingLabelText={<Trans>Time zone</Trans>}
                  onChange={(e, i, newValue) => setTimeZone(newValue)}
                >
                  {timeZones.map(timeZone => (
                    <SelectOption
                      key={timeZone}
                      value={timeZone}
                      label={timeZone}
                      shouldNotTranslate
                    />
                  ))}
                </SelectField>
              </ResponsiveLineStackLayout>
            )}
          </ColumnStackLayout>
        </Dialog>
      )}
    </I18n>
  );
};

export default LeaderboardResetScheduleDialog;
