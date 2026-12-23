import { Component, type ReactNode } from 'react';
import { Button } from './Button';
import { Notice } from './Notice';

/** Contains a failing screen so timers, tabs and saved history stay usable. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
    state = { failed: false };
    static getDerivedStateFromError = () => ({ failed: true });
    render() {
        if (!this.state.failed) return this.props.children;
        return (
            <Notice tone="urgent" alert className="m-3 flex flex-col gap-3">
                <strong>This screen failed.</strong>
                <span>
                    Continue treatment and use the paper reference. Entries already recorded are
                    still saved.
                </span>
                <Button onClick={() => this.setState({ failed: false })}>Try again</Button>
                <Button onClick={() => window.location.reload()}>Reload the app</Button>
            </Notice>
        );
    }
}
