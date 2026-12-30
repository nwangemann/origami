import { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** Shown in place of the children once one of them has thrown. Never part of what failed. */
  fallback: ReactNode | ((error: unknown) => ReactNode);
  /** A change of this starts afresh: a boundary does not forget a failure by itself. */
  resetKey?: string;
  /** Called once per failure, for a page that says so somewhere else. */
  onFail?: (error: unknown) => void;
}

interface State {
  failed: boolean;
  error?: unknown;
  resetKey: string | undefined;
}

/** Keeps a failure inside it from emptying the page. */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { failed: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { failed: true, error };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey === state.resetKey ? null : { failed: false, resetKey: props.resetKey };
  }

  override componentDidCatch(error: unknown): void {
    this.props.onFail?.(error);
  }

  override render(): ReactNode {
    const { fallback } = this.props;
    if (!this.state.failed) return this.props.children;
    return typeof fallback === 'function' ? fallback(this.state.error) : fallback;
  }
}
