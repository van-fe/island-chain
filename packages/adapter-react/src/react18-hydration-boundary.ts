import { Component, type ErrorInfo, type ReactNode } from "react";

interface HydrationBoundaryProps {
  children: ReactNode;
  failed(error: unknown, info: ErrorInfo): void;
}

/** React 18 has no hydrateRoot onUncaughtError callback. */
export class React18HydrationBoundary extends Component<HydrationBoundaryProps, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    this.props.failed(error, info);
  }

  override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}
