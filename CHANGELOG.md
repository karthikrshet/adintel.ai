# Changelog

## 1.0.0

Written anew. Version 0.1 showed numbers that were not true, and gave advice that would have cost money. What we found when we ran it:

**The advice was wrong.**

- On its own demo account, the budget agent wanted to pause 11 of 16 campaigns, some of them with ten times the return. Each had a "confidence" of 0.75, which was a constant in the code.
- It promised 55 million a month for that, in an account that earns 10 million. It took the numbers of 30 days for one day, and multiplied them by 30 again.
- "Root cause analysis" was a list of fixed sentences. Every low ROAS was "creative fatigue", with a frequency that was made up from the click rate.
- The fatigue score of an ad was a random number. The same text got 49, then 45, then 55.

**Imports did not work.**

- A real export from Meta came in with a spend of 0. From Google, nothing was read. From two days, the second one replaced the first.
- For days that were not in the file, it invented a history with random numbers.

**Connections were not safe.**

- Every start wrote the address of the database, with its password, into the log. **If you ever ran version 0.1, change the password of its database.**
- Tokens were encrypted with a key that stands in the public code, if none was set.
- Without keys from Meta, "Connect" put invented campaigns into the real workspace. For TikTok and Taboola, a sync always said that it worked, and read nothing.
- It asked Meta for the right to change campaigns, although it only read. The login had no protection against a forged connection.
- The image proxy fetched any address for anybody.

**It could not be set up.** The settings example that the README named did not exist, there were no migrations, no tests, and `npm audit` found 27 holes, 4 of them critical.

### New

- Why the result changed, split into price, ad, page and basket without a rest, tested against chance, with the day of the break
- An alarm when conversions stop
- Advice with a probability that is measured, and what it is worth as a range
- A budget plan with a slider, which ads win, which are worn out, and a check of ad texts against the rules of the platforms
- "Did it work?" one week after each decision
- A demo that needs no server and no account, also for your own files
- A tool for the terminal: `npm run analyze`
- A lab that measures all of it in simulations, also against the rules of 0.1
- Accounts with a password or Google, invitations, roles, workspaces for each client, export of everything, deleting of everything
- Meta and Google Ads with the current versions of their interfaces, only for reading
- A brief every day, also in Slack
- Docker, migrations, tests on Linux, macOS and Windows, and with PostgreSQL
- A phone layout, and dark mode

### Gone

- Databases of version 0.1 cannot be used. Load your exports again.
- Invented numbers of any kind: demo data in real accounts, and "confidence" without a calculation
- Weekly and custom reports. They had a name in the code, and nothing behind it.
