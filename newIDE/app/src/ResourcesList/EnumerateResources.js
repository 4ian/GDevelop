// @flow
import { isURL } from './ResourceUtils';

export const filterResourcesList = (
  list: Array<gdResource>,
  searchText: string
): Array<gdResource> => {
  if (!searchText) return list;

  const lowercaseSearchText = searchText.toLowerCase();

  return list.filter((resource: gdResource) => {
    if (
      resource
        .getName()
        .toLowerCase()
        .indexOf(lowercaseSearchText) !== -1
    ) {
      return true;
    }

    const resourceFile = resource.getFile();
    if (resourceFile && !isURL(resourceFile)) {
      return (
        resourceFile
          .replace(/\\/g, '/')
          .toLowerCase()
          .indexOf(lowercaseSearchText) !== -1
      );
    }

    return false;
  });
};
