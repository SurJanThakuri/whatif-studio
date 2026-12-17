import { ContactLine, LegalPage } from './LegalPage';
import { mailto } from './operator';

export function SupportScreen() {
  const bug = mailto('WhatIf Studio: problem report');
  const idea = mailto('WhatIf Studio: feedback');
  return (
    <LegalPage title="Help and feedback">
      <p>
        Email is the support channel: free, private and no account elsewhere needed. Contact:{' '}
        <ContactLine subject="WhatIf Studio support" />.
      </p>

      <h2>Report a problem</h2>
      <p>Please include:</p>
      <ul>
        <li>what you were doing and what you expected;</li>
        <li>what happened instead, and any message shown;</li>
        <li>the “Request ID” if an error message shows one;</li>
        <li>your browser and device.</li>
      </ul>
      <p>
        Do not send passwords. You do not need to send your decision details; describe the problem and we will
        ask if we need more.
      </p>
      {bug && (
        <p>
          <a href={bug} className="font-medium text-brand-700 underline">
            Write a problem report
          </a>
        </p>
      )}

      <h2>Share feedback</h2>
      <p>
        Ideas, confusing wording and things that felt wrong are all useful, especially while the app is in
        beta.
      </p>
      {idea && (
        <p>
          <a href={idea} className="font-medium text-brand-700 underline">
            Send feedback
          </a>
        </p>
      )}

      <h2>Account and data requests</h2>
      <p>
        You can export data and delete your account yourself in Settings. For anything else about your data,
        see the privacy notice and write to the address above.
      </p>

      <h2>Can’t sign in?</h2>
      <p>
        Use “Forgot password” on the sign-in page. If the confirmation email does not arrive, check spam, then
        try signing in again to get a new link.
      </p>
    </LegalPage>
  );
}
