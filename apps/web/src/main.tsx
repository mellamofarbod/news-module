import React from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRootRoute, createRoute, createRouter, Navigate, RouterProvider } from '@tanstack/react-router';
import type { FeedFilters, NewsTab } from '@newsroom/shared';
import 'vazirmatn/Vazirmatn-Variable-font-face.css';
import '@xyflow/react/dist/style.css';
import './styles.css';
import './news.css';
import { Newsroom } from './shell';

export interface WorkspaceSearch extends FeedFilters {
  view?: NewsTab;
  report?: string;
  event?: string;
  draft?: string;
}

const root = createRootRoute();
const index = createRoute({ getParentRoute: () => root, path: '/', component: () => <Navigate to="/$module" params={{ module: 'news' }} replace /> });
const keys = ['view', 'report', 'event', 'draft', 'source', 'kind', 'section', 'q', 'region', 'language', 'period', 'group', 'flag'] as const;
export const workspaceRoute = createRoute({
  getParentRoute: () => root, path: '/$module',
  validateSearch: (input: Record<string, unknown>): WorkspaceSearch =>
    Object.fromEntries(keys.flatMap(key => typeof input[key] === 'string' && input[key] ? [[key, input[key]]] : [])),
  component: function Workspace() {
    const { module } = workspaceRoute.useParams();
    const search = workspaceRoute.useSearch();
    const navigate = workspaceRoute.useNavigate();
    return <Newsroom module={module} search={search} go={(target, next, replace = false) => {
      void navigate({ to: '/$module', params: { module: target }, search: next, replace });
    }} />;
  },
});

const router = createRouter({ routeTree: root.addChildren([index, workspaceRoute]), defaultPreload: 'intent' });
declare module '@tanstack/react-router' { interface Register { router: typeof router } }

const client = new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: false } } });
createRoot(document.getElementById('root')!).render(<React.StrictMode><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></React.StrictMode>);
