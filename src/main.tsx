import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { CaseClock, browserTime } from '@/application/clock';
import { ControllerContext } from '@/application/context';
import { SessionController } from '@/application/session';
import { createIndexedDbRepository } from '@/data/indexedDbRepository';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { newId } from '@/shared/id';

const continuityStore = () => {
    try {
        return window.sessionStorage;
    } catch {
        return null;
    }
};

const controller = new SessionController(
    () => createIndexedDbRepository(),
    new CaseClock(newId(), browserTime, continuityStore()),
    newId
);
void controller.init();

if ('BroadcastChannel' in window) {
    const channel = new BroadcastChannel('acls-code-leader');
    controller.onSaved = () => channel.postMessage('saved');
    channel.onmessage = () => void controller.refresh();
}

if (import.meta.env.PROD && 'serviceWorker' in navigator)
    window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js'));

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <ControllerContext value={controller}>
            <ErrorBoundary>
                <App />
            </ErrorBoundary>
        </ControllerContext>
    </StrictMode>
);
