import { ContactLine, LegalPage, Who } from './LegalPage';

export function TermsScreen() {
  return (
    <LegalPage title="Terms of use">
      <p>
        By creating an account or using WhatIf Studio you agree to these terms. <Who /> provides the service.
      </p>

      <h2>What the service is</h2>
      <p>
        WhatIf Studio helps you compare choices by projecting what could happen under assumptions you enter.
        It is a thinking tool. It does not predict the future, and its results are only as good as your
        assumptions.
      </p>

      <h2>Not advice</h2>
      <p>
        Nothing here is financial, investment, tax, legal, medical or other professional advice. Check
        important decisions with a qualified professional. You are responsible for the decisions you make.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>Give a real email address you control, and keep your password to yourself.</li>
        <li>You are responsible for activity under your account. Tell us if you think it was misused.</li>
        <li>You may delete your account at any time in Settings.</li>
      </ul>

      <h2>Your content</h2>
      <p>
        What you enter belongs to you. You let the service store and process it only to run the app for you
        (including producing your results and exports). Do not store anything you have no right to store.
      </p>

      <h2>Acceptable use</h2>
      <ul>
        <li>Do not attack, overload or probe the service for weaknesses without permission.</li>
        <li>Do not access other people’s data or try to bypass limits.</li>
        <li>Do not use it for anything unlawful.</li>
      </ul>
      <p>We may limit or suspend accounts that break these rules.</p>

      <h2>Availability and changes</h2>
      <p>
        The service is provided “as is” and may change, have limits, or be unavailable at times. Where it is
        offered free or as a beta, features and limits can change. We will try to give notice before removing
        something you rely on, and you can export your data first.
      </p>

      <h2>Liability</h2>
      <p>
        To the extent the law allows, <Who /> is not liable for losses that come from decisions made using the
        service, or for indirect or consequential loss. Nothing in these terms limits rights you have under
        law that cannot be limited.
      </p>

      <h2>Changes to these terms</h2>
      <p>
        If these terms change in a way that matters, we will say so in the app. Continuing to use the service
        after that means you accept the new version.
      </p>

      <h2>Contact</h2>
      <p>
        <ContactLine subject="WhatIf Studio terms question" />.
      </p>
    </LegalPage>
  );
}
