import { createRoot } from 'react-dom/client';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import '../../ui/tokens.css';
import '../options/options.css';
import { ErrorBoundary } from '../../ui/components/ErrorBoundary';
import { FeedbackView } from '../../ui/views/FeedbackView';
import { FEEDBACK_ENDPOINT } from '../../ui/config';
import { FROMS, type From } from '../../feedback/payload';

const asked = new URLSearchParams(location.search).get('from');
const from: From = FROMS.includes(asked as From) ? (asked as From) : 'dashboard';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary fallback="Something went wrong — please reopen this page.">
    <FeedbackView from={from} endpoint={FEEDBACK_ENDPOINT} />
  </ErrorBoundary>,
);
