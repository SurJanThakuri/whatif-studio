import { Link } from 'react-router-dom';
import { LEGAL_VERSION, mailto, operator } from './operator';

export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <article className="mx-auto max-w-2xl space-y-4 text-ink-700 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-ink-900 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
      <h1 className="text-2xl font-semibold tracking-tight text-ink-900">{title}</h1>
      <p className="text-sm text-ink-500">Version {LEGAL_VERSION}</p>
      {children}
    </article>
  );
}

/** Contact line used by all three pages. */
export function ContactLine({ subject }: { subject: string }) {
  const href = mailto(subject);
  return href ? (
    <a href={href} className="font-medium text-brand-700 underline">
      {operator.supportEmail}
    </a>
  ) : (
    <span>
      the contact address of whoever runs this service (none has been configured for this deployment yet)
    </span>
  );
}

export function Who() {
  return <>{operator.name ?? 'the operator of this deployment'}</>;
}

export function LegalLinks() {
  return (
    <nav aria-label="Legal and help" className="flex flex-wrap justify-center gap-x-4 gap-y-1">
      <Link to="/privacy" className="underline">
        Privacy
      </Link>
      <Link to="/terms" className="underline">
        Terms
      </Link>
      <Link to="/support" className="underline">
        Support
      </Link>
    </nav>
  );
}
