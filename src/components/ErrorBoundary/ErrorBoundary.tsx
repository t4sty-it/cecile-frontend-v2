import { Component, ReactNode } from 'react'
import './ErrorBoundary.scss'

type Props = {
  children: ReactNode,
  // what's broken, e.g. "The canvas"
  what: string,
}

type State = { error: unknown }

// Catches render errors below it, so they don't take down the whole page
// (and the patch held in its state) with them.
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: unknown): State {
    return { error }
  }

  componentDidCatch(error: unknown) {
    console.error(`${this.props.what} crashed`, error)
  }

  render() {
    if (this.state.error == null) return this.props.children
    const message = this.state.error instanceof Error ? this.state.error.message : String(this.state.error)
    return (
      <div className="error-boundary" role="alert" onMouseDown={e => e.stopPropagation()}>
        <p>{this.props.what} crashed: {message}</p>
        <p>The patch is still there: save it, or try again.</p>
        <button onClick={() => this.setState({ error: null })}>Try again</button>
      </div>
    )
  }
}
