import { ContactLine, LegalPage, Who } from './LegalPage';

export function PrivacyScreen() {
  return (
    <LegalPage title="Privacy notice">
      <p>
        <Who /> runs WhatIf Studio. This page says what the app stores, who can see it, and what you can
        control. Your decisions are private to your account.
      </p>

      <h2>What we store</h2>
      <ul>
        <li>
          Your account: email, a one-way hash of your password (never the password), display name, language,
          time zone and preferred currency.
        </li>
        <li>
          What you create: decisions, options, factors, assumptions, scenarios, saved results, the choice you
          record, your reasons, next steps and reviews.
        </li>
        <li>Sign-in sessions, and a log of security-relevant actions (names and ids, not your text).</li>
        <li>
          Export files you generate, for 24 hours and then they are deleted. A count of AI requests per day if
          you use AI (not what you asked or what came back).
        </li>
      </ul>

      <h2>What we do not do</h2>
      <ul>
        <li>
          No advertising, no tracking scripts, no third-party fonts, and no selling or sharing of your data.
        </li>
        <li>The only browser storage is one sign-in cookie that scripts on the page cannot read.</li>
        <li>
          Anonymous usage counts are off unless the operator turns them on. If on, they use an unrecognisable
          identifier, a day (not a time), and generic labels, never your content.
        </li>
      </ul>

      <h2>AI assistance (optional)</h2>
      <p>
        AI is off unless the operator enables it and you switch it on in Settings. Only when you click an AI
        action does the text you typed, or the names and numbers needed for that action, go to the AI provider
        the operator configured. Your email, notes, sources and your recorded reasons are never sent. All
        calculations are done by the app itself, not by AI. You can switch AI off at any time.
      </p>

      <h2>Email</h2>
      <p>
        We email you only to confirm your address, reset your password, or tell you someone tried to sign up
        with your address. Those messages pass through the email service the operator uses.
      </p>

      <h2>Your choices</h2>
      <ul>
        <li>Edit your profile and AI choice in Settings.</li>
        <li>Download your decision data as CSV or PDF from a decision’s Results tab.</li>
        <li>
          Delete a decision (kept 30 days in case you restore it, then permanently removed) or delete your
          account in Settings (same 30-day grace, then permanently removed).
        </li>
        <li>
          Backups kept by the operator may hold copies for a limited time after deletion. Ask us if you want
          to know more.
        </li>
      </ul>

      <h2>Security</h2>
      <p>
        Passwords are hashed, connections should be encrypted by the operator’s hosting, and every request is
        checked so you can only reach your own data. No system is perfectly secure; if something goes wrong
        that affects you, the operator should tell you.
      </p>

      <h2>Contact</h2>
      <p>
        Questions or requests about your data: <ContactLine subject="WhatIf Studio privacy request" />.
      </p>
    </LegalPage>
  );
}
