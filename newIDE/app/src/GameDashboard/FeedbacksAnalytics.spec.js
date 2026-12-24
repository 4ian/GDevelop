/**
 * @flow
 * @jest-environment jsdom
 */
import * as React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { I18nProvider } from '@lingui/react';
import FeedbackWidget from './Widgets/FeedbackWidget';
import GameFeedback from './Feedbacks/GameFeedback';
import {
  sendGameFeedbacksOpened,
  sendGameFeedbacksPreviewShown,
} from '../Utils/Analytics/EventSender';
import { listComments, type Comment } from '../Utils/GDevelopServices/Play';
import { getBuilds } from '../Utils/GDevelopServices/Build';
import {
  fakeGame,
  fakeSilverAuthenticatedUser,
} from '../fixtures/GDevelopServicesTestData';

jest.mock('../Utils/Analytics/EventSender', () => ({
  sendGameFeedbacksOpened: jest.fn(),
  sendGameFeedbacksPreviewShown: jest.fn(),
}));
jest.mock('./Feedbacks/FeedbackCard', () => () => null);
jest.mock('./Feedbacks/FeedbackAverageCard', () => () => null);
jest.mock('../Utils/GDevelopServices/Play', () => ({
  ...jest.requireActual<any>('../Utils/GDevelopServices/Play'),
  listComments: jest.fn(),
}));
jest.mock('../Utils/GDevelopServices/Build', () => ({
  ...jest.requireActual<any>('../Utils/GDevelopServices/Build'),
  getBuilds: jest.fn(),
}));

const mockFn = (fn: any): JestMockFn<any, any> => fn;

const makeFakeFeedback = (id: string, processedAt?: number): Comment => ({
  id,
  type: 'FEEDBACK',
  gameId: fakeGame.id,
  text: 'Nice game',
  createdAt: 1600000000000,
  updatedAt: 1600000000000,
  processedAt,
});

let intersectionCallbacks: Array<(entries: Array<any>) => void> = [];
class FakeIntersectionObserver {
  callback: (entries: Array<any>) => void;
  constructor(callback: (entries: Array<any>) => void) {
    this.callback = callback;
  }
  observe() {
    intersectionCallbacks.push(this.callback);
  }
  disconnect() {
    intersectionCallbacks = intersectionCallbacks.filter(
      callback => callback !== this.callback
    );
  }
}
const setPreviewVisibility = (isIntersecting: boolean) =>
  act(() => {
    [...intersectionCallbacks].forEach(callback =>
      callback([{ isIntersecting }])
    );
  });

describe('Feedbacks analytics', () => {
  let container: HTMLElement;

  const render = async (children: React.Node) => {
    await act(async () => {
      ReactDOM.render(
        <I18nProvider language="en" catalogs={{ en: { messages: {} } }}>
          {children}
        </I18nProvider>,
        container
      );
    });
  };

  const renderWidget = (feedbacks: ?Array<Comment>) =>
    render(
      <FeedbackWidget
        feedbacks={feedbacks}
        onSeeAll={() => {}}
        game={fakeGame}
        onUpdateGame={async () => {}}
        gameUrl={null}
      />
    );

  beforeEach(() => {
    jest.clearAllMocks();
    intersectionCallbacks = [];
    // $FlowFixMe[cannot-write] - not implemented by jsdom.
    window.IntersectionObserver = FakeIntersectionObserver;
    container = document.createElement('div');
  });

  afterEach(() => {
    ReactDOM.unmountComponentAtNode(container);
  });

  it('sends the preview event once, when the unread feedbacks are visible on screen', async () => {
    await renderWidget(null);
    await renderWidget([
      makeFakeFeedback('1'),
      makeFakeFeedback('2'),
      makeFakeFeedback('3', 1600000000001),
    ]);
    setPreviewVisibility(false);
    expect(sendGameFeedbacksPreviewShown).not.toHaveBeenCalled();

    setPreviewVisibility(true);
    expect(sendGameFeedbacksPreviewShown).toHaveBeenCalledWith({
      gameId: fakeGame.id,
      unreadFeedbacksCount: 2,
    });

    await renderWidget([makeFakeFeedback('1')]);
    setPreviewVisibility(true);
    expect(sendGameFeedbacksPreviewShown).toHaveBeenCalledTimes(1);
  });

  it('does not send the preview event without unread feedbacks', async () => {
    await renderWidget([makeFakeFeedback('1', 1600000000001)]);
    setPreviewVisibility(true);
    expect(sendGameFeedbacksPreviewShown).not.toHaveBeenCalled();
  });

  it('sends the opening event once, even if the feedbacks are reloaded', async () => {
    mockFn(getBuilds).mockResolvedValue([]);
    mockFn(listComments).mockResolvedValue([
      makeFakeFeedback('1'),
      makeFakeFeedback('2', 1600000000001),
    ]);
    const renderPage = () =>
      render(
        <GameFeedback
          i18n={({ _: message => message.id || message, date: () => '' }: any)}
          authenticatedUser={{ ...fakeSilverAuthenticatedUser }}
          game={fakeGame}
        />
      );

    await renderPage();
    await renderPage();

    expect(listComments).toHaveBeenCalledTimes(2);
    expect(sendGameFeedbacksOpened).toHaveBeenCalledTimes(1);
    expect(sendGameFeedbacksOpened).toHaveBeenCalledWith({
      gameId: fakeGame.id,
      feedbacksCount: 2,
      unreadFeedbacksCount: 1,
    });
  });
});
