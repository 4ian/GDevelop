// @flow
import type { SearchFilterParams } from '../../../Utils/Search';

import * as React from 'react';

type SearchFiltersState = Required<SearchFilterParams>;

type FreezedSearchState = {|
  searchText: string,
  searchFilterParams: SearchFiltersState,
|};

type SelectedEventTypesState = Array<string>;

type UseSearchFormReturn = {|
  search: string,
  setSearch: string => void,
  searchFiltersState: SearchFiltersState,
  setSearchFiltersState: (
    SearchFiltersState | (SearchFiltersState => SearchFiltersState)
  ) => void,
  freezedSearchState: FreezedSearchState,
  setFreezedSearchState: (
    FreezedSearchState | (FreezedSearchState => FreezedSearchState)
  ) => void,
  hasSearched: boolean,
  setHasSearched: boolean => void,
  selectedEventTypes: SelectedEventTypesState,
  setSelectedEventTypes: SelectedEventTypesState => void,
|};

export const useSearchForm = (): UseSearchFormReturn => {
  const [search, setSearch] = React.useState<string>('');
  const [
    searchFiltersState,
    setSearchFiltersState,
  ] = React.useState<SearchFiltersState>({
    matchCase: false,
    searchInConditions: true,
    searchInActions: true,
    searchInEventStrings: true,
    searchInEventSentences: true,
    searchInInstructionNames: false,
    includeStoreExtensions: false,
  });

  const [
    freezedSearchState,
    setFreezedSearchState,
  ] = React.useState<FreezedSearchState>({
    searchFilterParams: searchFiltersState,
    searchText: search,
  });
  const [hasSearched, setHasSearched] = React.useState(false);
  const [
    selectedEventTypes,
    setSelectedEventTypes,
  ] = React.useState<SelectedEventTypesState>([]);

  return {
    search,
    setSearch,
    searchFiltersState,
    setSearchFiltersState,
    freezedSearchState,
    setFreezedSearchState,
    hasSearched,
    setHasSearched,
    selectedEventTypes,
    setSelectedEventTypes,
  };
};
