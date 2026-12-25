# How AdIntel thinks

Everything here is in [`src/engine`](../src/engine). It has no dependency and calls nobody.

## Four links

For any period:

```text
ROAS = 1000 / price of 1,000 views  ×  clicks per view  ×  orders per click  ×  money per order
                 price                      ad                  page                 basket
```

A product turns into a sum if you take logarithms. So the change of ROAS can be split without a rest: each link gets its logarithm times one common factor, the logarithmic mean of ROAS before and after. For an account with many campaigns there is a fifth part, "money that moved": the account can get worse although no campaign did, because the money went to weaker ones. A test takes random accounts and checks that the parts add up.

## Is it chance?

100 clicks and 4 orders today, 100 clicks and 2 orders tomorrow: that is chance. AdIntel looks at how much the days of this campaign usually scatter, and only names a link if chance alone would do that in fewer than 1 of 100 cases, and if the link moved by a tenth or more. It is stricter if there are few days, because then the scatter itself is only guessed.

It does not only compare this week with last week. A page that broke on Tuesday is half hidden in a week. So it tries every day of the last two weeks as the day of the change, each time against up to 21 days before it. Many looks find something by chance more often than one look. The lab measures how often: about 3 of 100 healthy campaigns get a false alarm.

## A step or a slide

An ad that wears out loses a bit every day. An audience that somebody changed on Thursday is different from Thursday on. AdIntel fits both shapes to the days and takes the better one. For a step it names the day.

## Conversions that stop

If clicks go on and conversions do not, it does not wait for a week. As soon as the missing conversions cannot be chance (1 in 1,000), it raises the alarm, and puts it above all other advice. As long as the tracking may be broken, no other number can be trusted.

## What to do with the money

For each campaign AdIntel holds a belief about how many conversions one unit of money buys. It starts at what the other campaigns of the account do, with the weight of one and a half conversions. Then the days of the last four weeks move it, and recent days count more: after ten days, half as much. If something broke or was repaired from one day to the next, the days before no longer count.

| Advice | When |
| --- | --- |
| Repair | A link broke, or conversions stopped |
| Stop | At least 95% sure that it loses money |
| Less | At least 90% sure that it misses the target |
| More | At least 90% sure that it beats the target, at least 80% sure that the next bit of budget pays off, and it spends the budget that it has |
| Wait | Not clear yet. It says about how many days it will take |
| Keep | Everything else |

The money next to an advice is the difference to doing nothing for one week, as a range that is right in four of five cases.

More budget never brings the average return, because the platform shows the ad to the best people first. AdIntel assumes 70% of the usual return for the next bit. That is a careful guess and not a law. Change it in the settings if you know better.

Without a target in the settings, the target is the point at which one more unit of money still brings back more than it costs. Without any revenue in the data, campaigns are judged by the cost of a conversion, compared with your target or with the rest of the account.

## Ads against each other

Within one ad set, over 14 days. "Wins" means at least 95% probable to be the best one. "Loses" means at least 95% sure that it is a fifth or more behind the leader, or less than 2% probable to be the best. "Worn out" compares the click rate of the first seven days with that of the last seven.

## The lab

[`src/lab`](../src/lab) makes campaigns out of random numbers that are the same on every run. Weekdays differ, days scatter more than chance, and small campaigns have few conversions. Then one thing breaks, and only the lab knows which.

The simulation of money has a rule that AdIntel does not know: the return falls as the budget grows. It is our own simulation, though. It shows that the engine does what it promises. It does not show how much you will earn.

## Reading exports

[`csv.ts`](../src/engine/csv.ts) reads what platforms really write: title lines above the header, totals below, semicolons, UTF-16 from Excel, `1.234,56` and `1,20,000.50`, and dates that could be read two ways. If a file has campaign rows and ad rows, nothing is counted twice. What it cannot read, it lists with the line number. It never fills a gap with an invented number.

## The language model

It is optional, and only does two things: it writes variants of an ad text, and it answers questions that the built-in answers do not cover. It gets the finished analysis and not the raw data. If its answer has a number in it that is not in the analysis, the answer is thrown away. Its ad texts go through the same check of the rules as yours.
