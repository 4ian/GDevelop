// @flow
import { shouldSuggestCloudSaves } from './ProjectBuildWarnings';

// The editor of icons loads the storage of projects, which does not load in
// tests.
jest.mock('../PlatformSpecificAssetsEditor/PlatformSpecificAssets', () => ({
  androidIconSizes: [],
  desktopIconSizes: [],
}));

const gd: libGDevelop = global.gd;

describe('shouldSuggestCloudSaves', () => {
  let project: gdProject;
  beforeEach(() => {
    project = gd.ProjectHelper.createNewGDJSProject();
  });
  afterEach(() => {
    project.delete();
  });

  const addActionSavingInStorage = () => {
    const event = gd.asStandardEvent(
      project
        .insertNewLayout('Scene', 0)
        .getEvents()
        .insertNewEvent(project, 'BuiltinCommonInstructions::Standard', 0)
    );
    const action = new gd.Instruction();
    action.setType('EcrireFichierExp');
    action.setParametersCount(3);
    event.getActions().insert(action, 0);
    action.delete();
  };

  it('is true for a game using the storage without cloud saves', () => {
    addActionSavingInStorage();
    expect(shouldSuggestCloudSaves(project)).toBe(true);
  });

  it('is false for a game saving nothing', () => {
    expect(shouldSuggestCloudSaves(project)).toBe(false);
  });

  it('is false when cloud saves are enabled or can not be', () => {
    addActionSavingInStorage();
    project.setCloudSavesEnabled(true);
    expect(shouldSuggestCloudSaves(project)).toBe(false);

    project.setCloudSavesEnabled(false);
    project.setStorageSharedWithOtherGames(true);
    expect(shouldSuggestCloudSaves(project)).toBe(false);
  });
});
