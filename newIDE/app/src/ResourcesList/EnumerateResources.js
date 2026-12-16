// @flow
import { type ResourceKind } from './ResourceSource';
import { isURL } from './ResourceUtils';

export const countResourcesByKind = (
  list: Array<gdResource>
): Map<string, number> => {
  const counts: Map<string, number> = new Map();
  for (let i = 0; i < list.length; i++) {
    const kind = list[i].getKind();
    counts.set(kind, (counts.get(kind) || 0) + 1);
  }
  return counts;
};

export const toggleResourceKindFilter = (
  selectedKinds: Array<ResourceKind>,
  kind: ResourceKind
): Array<ResourceKind> =>
  selectedKinds.includes(kind)
    ? selectedKinds.filter(selectedKind => selectedKind !== kind)
    : [...selectedKinds, kind];

export const filterResourcesList = (
  list: Array<gdResource>,
  searchText: string,
  resourceKinds?: ?Array<ResourceKind>
): Array<gdResource> => {
  const hasKindFilter = !!resourceKinds && resourceKinds.length > 0;
  if (!searchText && !hasKindFilter) return list;

  const resourceKindSet: ?Set<string> =
    hasKindFilter && resourceKinds ? new Set(resourceKinds) : null;
  const lowercaseSearchText = searchText ? searchText.toLowerCase() : '';

  return list.filter((resource: gdResource) => {
    if (resourceKindSet && !resourceKindSet.has(resource.getKind())) {
      return false;
    }

    if (!lowercaseSearchText) {
      return true;
    }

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
