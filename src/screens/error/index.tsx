import { isRouteErrorResponse, useRouteError } from 'react-router-dom'
import '@/components/ErrorBoundary/ErrorBoundary.scss'

// Last resort, when an error escapes the editor's own boundaries
export default function ErrorPage() {
  const error = useRouteError()
  const message = isRouteErrorResponse(error) ? `${error.status} ${error.statusText}`
    : error instanceof Error ? error.message
    : String(error)

  return (
    <div className="page">
      <div className="error-boundary" role="alert">
        <p>Something went wrong: {message}</p>
        <button onClick={() => window.location.reload()}>Reload</button>
      </div>
    </div>
  )
}
