import { retainSearchParams } from '@tanstack/react-router';

export const BOARD_MENU_SEARCH = { menu: 'pengurus' } as const;

type SharedMenuSearch = { menu?: typeof BOARD_MENU_SEARCH.menu };

export const sharedMenuRouteOptions = {
  validateSearch: (search: Record<string, unknown>): SharedMenuSearch =>
    search.menu === BOARD_MENU_SEARCH.menu ? BOARD_MENU_SEARCH : {},
  search: { middlewares: [retainSearchParams<SharedMenuSearch>(['menu'])] },
};
