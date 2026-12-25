# Security

## Report a problem

Please report it in private, through GitHub:

1. Open the **Security** tab of this repository.
2. Choose **Report a vulnerability**. [Direct link](https://github.com/karthikrshet/adintel.ai/security/advisories/new)
3. Say what an attacker can do, and how to see it.

Only the maintainer can read the report. Please do not open a public issue for it. Only the newest version gets fixes.

## What AdIntel protects against

| Somebody who | Is stopped by |
| --- | --- |
| has an account on the same server | Every request goes through one door that checks the membership and the role. For the workspace of somebody else, the answer is "not found". A test tries every address |
| steals the database | Passwords are stored with scrypt, sessions and invitations only as hashes, and the access to ad accounts with AES-256-GCM. The key is not in the database, and each secret only opens in its own workspace |
| guesses passwords | Limits for each address and each account. An unknown account takes as long as a wrong password |
| lures you to another website | Changes are only accepted from the own site, cookies are `SameSite=Lax` and `HttpOnly`, and no other page can embed AdIntel |
| starts a login or connection for you | OAuth with a state that works once, for one browser and one person, and PKCE where Google supports it |
| puts something into the name of a campaign | Names are shown as text. In CSV they cannot become formulas, and in Slack they cannot call a channel |
| makes the server call an address | The only address that people can set is a Slack webhook, and only on `hooks.slack.com` |
| wants to spend your money | AdIntel has no code that changes a campaign, and asks Meta only for the right to read |

## What it does not protect against

- **Whoever has the server** has `SECRET_KEY`, and with it the access to the ad accounts.
- **Google Ads access.** Google has no right that only reads. The stored access could do more than AdIntel does.
- **A second factor.** There is none for people with a password. Logging in with Google brings the one of Google.
- **Forgotten passwords.** AdIntel sends no email. Only whoever runs the server can [give somebody a new one](docs/server.md#the-first-person).
- **The language model**, if you set one up, gets the names of campaigns and the results. Without it, nothing leaves the server except to Meta, Google and Slack.
