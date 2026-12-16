import { Link } from 'react-router-dom';

export function NotFoundScreen() {
  return (
    <div>
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-ink-700">That page doesn’t exist.</p>
      <Link to="/" className="mt-4 inline-flex min-h-11 items-center font-medium text-brand-700 underline">
        Back to home
      </Link>
    </div>
  );
}
