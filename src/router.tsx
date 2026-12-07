
import { createBrowserRouter } from 'react-router-dom';
import App from './App.tsx'
import SplashPage from './screens/splash/index.tsx';
import GraphPage from './screens/graph/index.tsx';
import { SelectionProvider } from './contexts/SelectionContext.tsx';
import DocsOverlay from './components/DocsOverlay/DocsOverlay.tsx';
import LibrariesOverlay from './components/LibrariesOverlay/LibrariesOverlay.tsx';
import ShowcaseOverlay from './components/ShowcaseOverlay/ShowcaseOverlay.tsx';
import ErrorPage from './screens/error/index.tsx';
import OAuthCallbackPage from './screens/oauth/index.tsx';

export const router = createBrowserRouter([
  {
    path: "/",
    element: <App />,
    errorElement: <ErrorPage/>,
    children: [
      {
        index: true,
        path: '/',
        element: <SplashPage/>
      },

      {
        path: 'graph',
        element: 
          <SelectionProvider>
            <GraphPage/>
          </SelectionProvider>,
        children: [
          {
            path: 'docs/:page?',
            element: <DocsOverlay/>
          },
          {
            path: 'libraries',
            element: <LibrariesOverlay/>
          },
          {
            path: 'showcase',
            element: <ShowcaseOverlay/>
          }
        ]
      },

      {
        path: 'oauth/github',
        element: <OAuthCallbackPage/>
      }
    ]
  },
])