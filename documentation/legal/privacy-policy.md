# Codever Privacy Policy

**Version:** 2.0 (draft)
**Effective date:** [[EFFECTIVE DATE]]

> DRAFT for legal review. Text in `[[DOUBLE BRACKETS]]` must be filled in
> or confirmed. See the legal review notes for open questions and for the
> places where the code does not yet do what this policy says.

## 1. Who is responsible

The controller of the personal data processed through Codever
(https://www.codever.dev), its API, its MCP server and its browser
extensions is:

Adrian Matei\
Schaufelweg 72\
3098 Schliern bei Köniz\
Switzerland

Email: contact@codever.dev (the fastest way to reach us).

We process personal data in line with the Swiss Federal Act on Data
Protection (FADP) and, for users in the European Union or European
Economic Area (EU/EEA), the EU General Data Protection Regulation (GDPR).

### Our representative in the EU

Because we are based outside the EU, we have appointed a representative in
the EU under Art. 27 GDPR. EU/EEA users and data protection authorities can
contact our representative, instead of or in addition to us, about any
question concerning the processing of personal data by Codever:

Maria Matei\
Ion Barbu nr. 9\
115100 Câmpulung, Argeș County\
Romania

Email: eu-representative@codever.dev

## 2. What we collect

### Account data

When you register, our identity service (Keycloak, run by us) stores your
username, email address, first and last name if you give them, a hashed
password, and two-factor authentication settings if you set them up. We
verify your email address.

### Profile data

Optional profile information you add: display name, summary, website,
Twitter, GitHub and LinkedIn links, and a profile picture.

### Your content

Bookmarks, notes (including uploaded notebook and Markdown files),
collections, tags and copyable fields, whether private or public, and share
links you create.

### Activity and settings

To provide features you use, we store with your account: saved and recent
searches, read-later, liked, pinned and favourite entries, the history of
entries you opened, users and tags you follow or ignore, your followers,
home tab and feed settings, and which notices you have dismissed.

### Terms acceptance

Which version of the Terms of Service you accepted and when.

### Feedback

If you answer a feedback question, your answer, your user ID and your
browser's user agent.

### Technical data

When you use Codever, our servers record your IP address, the date and
time, the requested address, the referring page and your browser's user
agent in access logs. Keycloak may record login events (time, IP address,
type of event, errors).

### Moderation records

If an administrator removes or restores public content, we record what was
done, by which administrator, and when, and keep a copy of removed content
for 90 days so the removal can be reversed.

## 3. Why we use it and our legal basis

| Purpose | Data | Legal basis (GDPR) |
| --- | --- | --- |
| Create and run your account, store and show your content, provide features you use | Account, profile, content, activity | Contract (Art. 6(1)(b)) |
| Show public content and public profiles to others, link previews, public dataset on GitHub | Public content, public profile | Contract (Art. 6(1)(b)) |
| Keep Codever secure, investigate errors and abuse, moderate public content | Technical data, moderation records | Legitimate interests (Art. 6(1)(f)) |
| Prove that you accepted the Terms | Terms acceptance | Legitimate interests (Art. 6(1)(f)) |
| Improve Codever from feedback | Feedback | Legitimate interests (Art. 6(1)(f)) |
| Occasional emails about important changes to Codever | Email address | Legitimate interests (Art. 6(1)(f)); you can opt out at any time |
| Answer your emails and requests | Name, email address, message | Legitimate interests (Art. 6(1)(f)); legal obligation for data protection requests (Art. 6(1)(c)) |
| Meet legal obligations and answer lawful requests | Any, as required | Legal obligation (Art. 6(1)(c)) |

We do not sell your data, show ads, or use your data for profiling.

## 4. Who receives your data

- **Hosting:** our servers, databases and identity service (Keycloak),
  which hold your account data, content and logs, run on Akamai Cloud
  (Akamai Technologies) in a data centre in Frankfurt, Germany.
- **Amazon Web Services (S3):** stores profile pictures, in [[AWS REGION]].
- **Gravatar** (Automattic): until you upload your own profile picture,
  your picture is loaded from Gravatar using a hash of your email address.
  When your profile picture is shown, the viewer's browser requests it from
  Gravatar, which receives the viewer's IP address and that hash.
- **Email:** messages you send to us or to our EU representative, and
  our replies, are handled by Proton AG in Switzerland. Proton also sends
  our account emails, such as email verification and password reset.
- **Other users and the public:** content and profile information you make
  public, and entries you share through a share link.
- **GitHub:** public bookmarks are regularly published in the public
  Codever bookmarks dataset at https://github.com/CodeverDotDev/bookmarks.
- **Apps you connect:** if you connect an app or AI client to your account
  (for example through the Codever MCP server), it receives the data you
  let it access. That app's provider is responsible for how it handles
  the data.
- **Authorities:** where the law requires it.

## 5. Transfers abroad

We are based in Switzerland, which the EU recognises as providing an
adequate level of data protection. Some recipients in section 4 are in
other countries. Where a country does not provide adequate protection
under Swiss and EU law, we use recognised safeguards such as the European
Commission's Standard Contractual Clauses (adapted for Switzerland), or we
ask for your explicit consent.

Your data is stored in Germany, in the EU, which Switzerland recognises
as providing adequate protection. Akamai is a US company; [[confirm: Akamai
data processing agreement and Swiss-US / EU-US Data Privacy Framework
certification or Standard Contractual Clauses]].

[[Confirm per recipient: AWS (region; Swiss-US / EU-US Data Privacy
Framework or Standard Contractual Clauses); Gravatar (USA, same
options).]]

## 6. How long we keep it

| Data | Kept for |
| --- | --- |
| Account, profile, content, activity | Until you delete it or your account is deleted |
| Removed public content (moderation) | 90 days after removal |
| Access logs | 30 days |
| Keycloak login events | 30 days |
| Terms acceptance records | Life of the account plus 3 years |
| Feedback | 2 years |
| Emails with us | 2 years after the matter is closed |
| Backups | [[X days]], then overwritten |

Content already published in the public GitHub dataset, or copied by others
while it was public, may remain there after you delete it.

## 7. Your rights

Under the FADP and the GDPR you can ask us to give you a copy of your
data, correct it, delete it, restrict or object to its use, or give it to
you in a portable format. You can export your bookmarks and notes
yourself in Codever. To exercise any right, including deleting your
account, email contact@codever.dev from your account's email
address. We will reply within 30 days.

You can also complain to a data protection authority. In Switzerland
this is the Federal Data Protection and Information Commissioner (FDPIC,
https://www.edoeb.admin.ch). If you live or work in the EU/EEA, you can
complain to the data protection authority of that country.

## 8. Cookies and browser storage

Codever uses cookies set by Keycloak, our identity service, to manage your
login session and single sign-on. They are strictly necessary for signed-in
features. We do not use advertising or third-party analytics cookies.

The web app also uses your browser's localStorage to remember preferences,
tags, recent bookmarks, user information and update state, and to keep
unsaved drafts. Caching of personal data can be switched off in your
settings.

You can delete cookies and localStorage in your browser settings. Removing
login cookies signs you out.

## 9. Security

We protect your data with access controls, encrypted connections (HTTPS)
and authentication through Keycloak. No system is completely secure, and we
cannot guarantee that your data will never be accessed, lost or damaged.
If a breach is likely to put your rights at high risk, we will tell you.

## 10. Children

Codever is not intended for anyone under 16, and they must not create
an account.

## 11. Changes to this policy

We will publish any change here with a new version number and effective
date, and tell you about material changes when you next sign in or by
email.

## 12. Contact

Questions about this policy or your data: contact@codever.dev.
